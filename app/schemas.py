from datetime import datetime
from pydantic import BaseModel, Field
from typing import List, Literal

# ===== 请求格式（前端发给我们的） =====
# （抽题改为直接从数据库读取，不再需要前端传题目和名单）

# ===== 响应格式（我们返回给前端的） =====
class GenerateResponse(BaseModel):
    question: str
    answer: str
    student: str

class QuestionManageItem(BaseModel):
    id: int
    question: str
    answer: str
    type: str
    source_file: str
    created_at: datetime

class QuestionListResponse(BaseModel):
    items: List[QuestionManageItem]
    total: int
    page: int
    page_size: int

class QuestionUpdateRequest(BaseModel):
    question: str = Field(..., min_length=1, max_length=500)
    answer: str = Field("", max_length=1000)

# ===== 记录答题请求 =====
class RecordRequest(BaseModel):
    student: str = Field(..., description="学生姓名")
    question: str = Field(..., description="题目内容")
    is_correct: bool = Field(..., description="回答是否正确")

# ===== 记录答题响应 =====
class RecordResponse(BaseModel):
    message: str
    student: str
    question: str
    is_correct: bool

# ===== 统计响应 =====
class StatsResponse(BaseModel):
    name: str
    total: int
    correct: int
    accuracy: float

# ===== 学情记录列表 =====
class RecordItem(BaseModel):
    id: int
    student: str
    question: str
    is_correct: bool
    created_at: datetime

# ===== 文件解析响应 =====
class GeneratedQuestion(BaseModel):
    question: str
    answer: str

class UploadResponse(BaseModel):
    filename: str
    source_file: str = ""
    text: str
    chars: int
    questions: List[GeneratedQuestion]

class UploadTaskCreated(BaseModel):
    task_id: str

class UploadTaskStatus(BaseModel):
    task_id: str
    status: str
    progress: int
    stage: str
    result: UploadResponse | None = None
    error: str | None = None

# ===== 批量导入题库 =====
class WrongRecordItem(BaseModel):
    question_id: int
    question: str
    answer: str
    wrong_count: int

class ImportRequest(BaseModel):
    questions: List[GeneratedQuestion] = Field(..., description="要导入的题目列表")
    card_type: Literal["preview", "review"] = Field("review", description="卡片类型：预习 / 复习")
    source_file: str = Field("", description="来源课件或资料名称")

class ImportResponse(BaseModel):
    message: str
    imported: int
    skipped: int
    total: int

class StudentCreateRequest(BaseModel):
    name: str = Field(..., min_length=1, max_length=50, description="学生姓名")
    class_name: str = Field("默认班级", max_length=100, description="所属班级")

class StudentItem(BaseModel):
    id: int
    name: str
    class_name: str = "默认班级"

# ===== 账号注册 / 登录 =====
class RegisterRequest(BaseModel):
    username: str = Field(..., min_length=3, max_length=50, description="用户名")
    password: str = Field(..., min_length=6, max_length=64, description="密码")
    role: Literal["teacher", "student"] = "teacher"

class LoginRequest(BaseModel):
    username: str = Field(..., min_length=1, max_length=50, description="用户名")
    password: str = Field(..., min_length=1, max_length=64, description="密码")

class UserInfo(BaseModel):
    id: int
    username: str
    role: str = "teacher"

class AuthResponse(BaseModel):
    message: str
    user: UserInfo

class TokenResponse(BaseModel):
    access_token: str
    token_type: str = "bearer"
    user: UserInfo

# ===== 师生绑定 =====
class InviteCodeResponse(BaseModel):
    invite_code: str

class BindTeacherRequest(BaseModel):
    invite_code: str = Field(..., min_length=6, max_length=6, description="教师邀请码")

class BindTeacherResponse(BaseModel):
    message: str
    teacher_id: int
    teacher_username: str

class BoundStudentItem(BaseModel):
    id: int
    username: str

class BoundTeacherItem(BaseModel):
    id: int
    username: str

class TeacherQuestionImportRequest(BaseModel):
    source_files: List[str] = Field(..., min_length=1, description="选中的课件分类")

class TeacherQuestionImportResponse(BaseModel):
    message: str
    imported: int
    skipped: int
    total: int