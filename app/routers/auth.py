import hashlib
import hmac
import os
from datetime import datetime, timedelta, timezone

from dotenv import load_dotenv
from fastapi import APIRouter, Depends, HTTPException, status
from fastapi.security import HTTPAuthorizationCredentials, HTTPBearer
from jose import JWTError, jwt
from passlib.context import CryptContext
from passlib.exc import UnknownHashError
from sqlalchemy.orm import Session

from app.database import get_db
from app import models, schemas

load_dotenv()

router = APIRouter(prefix="/api/auth", tags=["账号"])

# JWT 配置
JWT_SECRET_KEY = os.getenv("JWT_SECRET_KEY", "dev-secret-change-me")
JWT_ALGORITHM = os.getenv("JWT_ALGORITHM", "HS256")
JWT_EXPIRE_MINUTES = int(os.getenv("JWT_EXPIRE_MINUTES", "1440"))

AUTH_HEADERS = {"WWW-Authenticate": "Bearer"}

# 密码哈希：新密码统一使用 bcrypt
pwd_context = CryptContext(schemes=["bcrypt"], deprecated="auto")

# 旧版本自定义 PBKDF2 哈希前缀，用于平滑迁移已有账号
LEGACY_PREFIX = "pbkdf2_sha256$"

bearer_scheme = HTTPBearer(auto_error=False)


def hash_password(password: str) -> str:
    """使用 passlib + bcrypt 生成密码哈希"""
    return pwd_context.hash(password)


def _verify_legacy(password: str, stored: str) -> bool:
    """校验旧版自定义 PBKDF2 哈希"""
    try:
        algorithm, iterations, salt, digest = stored.split("$")
        if algorithm != "pbkdf2_sha256":
            return False
        calculated = hashlib.pbkdf2_hmac(
            "sha256",
            password.encode("utf-8"),
            bytes.fromhex(salt),
            int(iterations),
        ).hex()
    except (ValueError, TypeError):
        return False
    return hmac.compare_digest(calculated, digest)


def verify_password(password: str, stored: str) -> bool:
    """校验密码，兼容旧版 PBKDF2 与新版 bcrypt"""
    if stored.startswith(LEGACY_PREFIX):
        return _verify_legacy(password, stored)
    try:
        return pwd_context.verify(password, stored)
    except (ValueError, UnknownHashError):
        return False


def needs_rehash(stored: str) -> bool:
    """旧哈希或 bcrypt 参数过期时需要重新哈希"""
    if stored.startswith(LEGACY_PREFIX):
        return True
    try:
        return pwd_context.needs_update(stored)
    except (ValueError, UnknownHashError):
        return True


def create_access_token(user_id: int) -> str:
    """生成包含 user_id 的 JWT"""
    expire = datetime.now(timezone.utc) + timedelta(minutes=JWT_EXPIRE_MINUTES)
    payload = {"sub": str(user_id), "exp": expire}
    return jwt.encode(payload, JWT_SECRET_KEY, algorithm=JWT_ALGORITHM)


def get_current_user(
    credentials: HTTPAuthorizationCredentials | None = Depends(bearer_scheme),
    db: Session = Depends(get_db),
) -> models.User:
    """从 Authorization: Bearer <token> 中解析并校验当前用户"""
    if credentials is None:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="未提供登录凭证",
            headers=AUTH_HEADERS,
        )

    try:
        payload = jwt.decode(
            credentials.credentials,
            JWT_SECRET_KEY,
            algorithms=[JWT_ALGORITHM],
        )
        user_id = int(payload.get("sub"))
    except (JWTError, TypeError, ValueError):
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="登录状态无效或已过期",
            headers=AUTH_HEADERS,
        ) from None

    user = db.query(models.User).filter_by(id=user_id).first()
    if not user:
        raise HTTPException(
            status_code=status.HTTP_401_UNAUTHORIZED,
            detail="用户不存在",
            headers=AUTH_HEADERS,
        )
    return user


@router.post("/register", response_model=schemas.TokenResponse)
def register(req: schemas.RegisterRequest, db: Session = Depends(get_db)):
    username = req.username.strip()
    if len(username) < 3:
        raise HTTPException(status_code=400, detail="用户名至少需要 3 个字符")

    if db.query(models.User).filter_by(username=username).first():
        raise HTTPException(status_code=400, detail="用户名已存在")

    user = models.User(username=username, password=hash_password(req.password), role=req.role)
    db.add(user)
    db.commit()
    db.refresh(user)

    # 注册成功后直接签发 Token，前端可以自动登录
    return schemas.TokenResponse(
        access_token=create_access_token(user.id),
        token_type="bearer",
        user=schemas.UserInfo(id=user.id, username=user.username, role=user.role),
    )


@router.post("/login", response_model=schemas.TokenResponse)
def login(req: schemas.LoginRequest, db: Session = Depends(get_db)):
    user = db.query(models.User).filter_by(username=req.username.strip()).first()
    if not user or not verify_password(req.password, user.password):
        raise HTTPException(status_code=401, detail="用户名或密码错误")

    # 旧哈希在登录成功后自动升级为 bcrypt
    if needs_rehash(user.password):
        user.password = hash_password(req.password)
        db.commit()

    return schemas.TokenResponse(
        access_token=create_access_token(user.id),
        token_type="bearer",
        user=schemas.UserInfo(id=user.id, username=user.username, role=user.role),
    )


@router.get("/me", response_model=schemas.UserInfo)
def read_current_user(current_user: models.User = Depends(get_current_user)):
    """示例受保护接口：返回当前登录用户"""
    return schemas.UserInfo(id=current_user.id, username=current_user.username, role=current_user.role)
