import os
from fastapi import FastAPI
from contextlib import asynccontextmanager
from app.database import Base, engine
from app import models
from app.routers import questions, records, upload, auth, teacher_student  # 导入业务路由

@asynccontextmanager
async def lifespan(app: FastAPI):
    Base.metadata.create_all(bind=engine)
    print("\n✅ 数据库已连接，数据表已就绪！\n")
    yield

app = FastAPI(lifespan=lifespan)

from fastapi.middleware.cors import CORSMiddleware

app.add_middleware(
    CORSMiddleware,
    allow_origins=[
        origin.strip()
        for origin in os.getenv(
            "ALLOWED_ORIGINS",
            "http://localhost:5173,http://127.0.0.1:5173,"
            "https://jade-dodol-eaa40c.netlify.app,"
            "https://glittering-melomakarona-2f1d61.netlify.app",
        ).split(",")
        if origin.strip()
    ],
    allow_origin_regex=r"https://.*\.vercel\.app|http://(localhost|127\.0\.0\.1)(:\d+)?",
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# 挂载路由（把接口插到主程序上）
app.include_router(questions.router)
app.include_router(records.router)
app.include_router(upload.router)
app.include_router(auth.router)
app.include_router(teacher_student.router)

@app.get("/")
def root():
    return {"message": "抽认卡 API 已启动，数据库已就绪"}