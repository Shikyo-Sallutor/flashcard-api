from datetime import datetime
from sqlalchemy import Boolean, DateTime, ForeignKey, Integer, String, UniqueConstraint
from sqlalchemy.orm import Mapped, mapped_column, relationship
from app.database import Base

# 题目表
class Question(Base):
    __tablename__ = "questions"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    # 题目归属用户；历史数据允许为空
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), index=True, nullable=True)
    content: Mapped[str] = mapped_column(String(500)) # 同一用户内题目不能重复
    answer: Mapped[str] = mapped_column(String(1000), default="")
    # 卡片类型：preview 预习卡片 / review 复习卡片
    type: Mapped[str] = mapped_column(String(20), default="review", server_default="review")
    source_file: Mapped[str] = mapped_column(String(255), default="", server_default="")
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    
    records = relationship("AnswerRecord", back_populates="question")
    __table_args__ = (
        UniqueConstraint("user_id", "content", name="uq_questions_user_content"),
    )

# 学生表
class Student(Base):
    __tablename__ = "students"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), index=True, nullable=True)
    name: Mapped[str] = mapped_column(String(50), index=True)
    class_name: Mapped[str] = mapped_column(String(100), default="默认班级", server_default="默认班级")
    __table_args__ = (UniqueConstraint("user_id", "class_name", "name", name="uq_students_user_class_name"),)

    records = relationship("AnswerRecord", back_populates="student")

# 答题记录表（把学生和题目连起来）
class AnswerRecord(Base):
    __tablename__ = "answer_records"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    # 答题记录归属用户；旧数据允许为空
    user_id: Mapped[int | None] = mapped_column(ForeignKey("users.id"), index=True, nullable=True)
    student_id: Mapped[int] = mapped_column(ForeignKey("students.id"))
    question_id: Mapped[int] = mapped_column(ForeignKey("questions.id"))
    is_correct: Mapped[bool] = mapped_column(Boolean, default=False)
    created_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)
    
    student = relationship("Student", back_populates="records")
    question = relationship("Question", back_populates="records")

# 抽题历史表（记录哪些题目已经被抽过，保证一轮内不重复）
class DrawnQuestion(Base):
    __tablename__ = "drawn_questions"
    question_id: Mapped[int] = mapped_column(ForeignKey("questions.id"), primary_key=True)
    drawn_at: Mapped[datetime] = mapped_column(DateTime, default=datetime.utcnow)

# 用户表（密码以 PBKDF2 哈希存储，不存明文）
class User(Base):
    __tablename__ = "users"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    username: Mapped[str] = mapped_column(String(50), unique=True, index=True)
    password: Mapped[str] = mapped_column(String(255))
    role: Mapped[str] = mapped_column(String(20), default="teacher", server_default="teacher")
    # 教师专属的 6 位邀请码，学生凭此绑定老师
    invite_code: Mapped[str | None] = mapped_column(
        String(6), unique=True, index=True, nullable=True
    )

# 师生绑定表：记录学生主动绑定到哪位老师
class TeacherStudent(Base):
    __tablename__ = "teacher_students"
    id: Mapped[int] = mapped_column(Integer, primary_key=True)
    teacher_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    student_id: Mapped[int] = mapped_column(ForeignKey("users.id"), index=True)
    __table_args__ = (
        UniqueConstraint("teacher_id", "student_id", name="uq_teacher_students_pair"),
    )