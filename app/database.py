import os
from dotenv import load_dotenv
from sqlalchemy import create_engine
from sqlalchemy.orm import DeclarativeBase, sessionmaker

# 加载 .env 中的环境变量（如 DATABASE_URL）
load_dotenv()

# 1. 数据库连接字符串：只从环境变量读取，不再回退到本地 MySQL
DATABASE_URL = os.getenv("DATABASE_URL", "").strip()

if not DATABASE_URL:
    raise RuntimeError(
        "未配置 DATABASE_URL。请在环境变量或 .env 中提供数据库连接串："
        "本地 MySQL 使用 mysql+pymysql://用户名:密码@localhost:3306/数据库名，"
        "云端 PostgreSQL 使用 postgresql://用户名:密码@主机:5432/数据库名"
    )

# Render / Railway 的 PostgreSQL 连接串可能以 postgres:// 开头，SQLAlchemy 需要 postgresql://
if DATABASE_URL.startswith("postgres://"):
    DATABASE_URL = DATABASE_URL.replace("postgres://", "postgresql://", 1)
# SQLAlchemy 2.1 默认使用 psycopg 3，这里明确指定已安装的 psycopg2
if DATABASE_URL.startswith("postgresql://"):
    DATABASE_URL = DATABASE_URL.replace("postgresql://", "postgresql+psycopg2://", 1)

# 2. 建立引擎
#    - check_same_thread 是 SQLite 专用参数，MySQL 不需要，所以按方言区分
#    - pool_pre_ping=True：每次取连接前先探活，避免 MySQL 8 小时空闲断开后报错
connect_args = {}
if DATABASE_URL.startswith("sqlite"):
    connect_args = {"check_same_thread": False}

engine = create_engine(DATABASE_URL, connect_args=connect_args, pool_pre_ping=True)

# 3. 创建会话（每次请求拿一个连接，用完自动关闭）
SessionLocal = sessionmaker(bind=engine, autocommit=False, autoflush=False)

# 4. 所有数据模型（表）都要继承这个 Base 类
class Base(DeclarativeBase):
    pass

# 5. 依赖注入：每个请求自动获取并归还数据库会话
def get_db():
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()
