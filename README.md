# 课堂抽认卡 API (Flashcard API)

基于 FastAPI 和 SQLAlchemy 构建的课堂互动后端服务。

## 核心功能
- 🎲 随机抽题与随机点名接口
- 📝 答题记录持久化（幂等设计，防止重复记录）
- 📊 学生学情统计（自动计算正确率）

## 技术栈
- **框架**：FastAPI (异步、自动生成 Swagger 文档)
- **数据库**：SQLite + SQLAlchemy ORM
- **数据校验**：Pydantic
- **环境隔离**：venv 虚拟环境

## 快速启动
1. 创建并激活虚拟环境
2. 安装依赖：`pip install -r requirements.txt`
3. 启动服务：`uvicorn app.main:app --reload`
4. 访问接口文档：`http://127.0.0.1:8000/docs`