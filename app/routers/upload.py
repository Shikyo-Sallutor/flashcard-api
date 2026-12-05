import io
import json
import os
import re
import time
import urllib.request
import uuid

from docx import Document
from dotenv import load_dotenv
from fastapi import APIRouter, BackgroundTasks, Depends, File, Form, HTTPException, UploadFile
from openpyxl import load_workbook
from pptx import Presentation
from sqlalchemy.orm import Session

from app import models, schemas
from app.database import get_db
from app.routers.auth import get_current_user

load_dotenv()

router = APIRouter(prefix="/api", tags=["文件解析"])

# 前端 accept、后端白名单保持同一份扩展名集合
SUPPORTED_EXTS = {".docx", ".pptx", ".xlsx"}

# 大模型配置（从 .env 读取）
LLM_API_KEY = os.getenv("LLM_API_KEY", "")
LLM_BASE_URL = os.getenv("LLM_BASE_URL", "https://open.bigmodel.cn/api/paas/v4").rstrip("/")
LLM_MODEL = os.getenv("LLM_MODEL", "glm-4-flash-250414")

# 送给大模型的文本上限，避免超长文档撑爆上下文
MAX_TEXT_CHARS = 12000
DEFAULT_QUESTION_COUNT = 5
MIN_QUESTION_COUNT = 1
MAX_QUESTION_COUNT = 20

# 不同卡片类型对应不同的出题风格
CARD_TYPE_PROMPTS = {
    "preview": "这是课前预习卡片：题目要趣味、生活化，多联系生活实例，激发学生兴趣。",
    "review": "这是课后复习卡片：题目要突出重点、难点，帮助学生巩固和辨析核心知识。",
}
CARD_TYPE_LABELS = {"preview": "预习卡片", "review": "复习卡片"}


def extract_docx(data: bytes) -> str:
    """提取 Word 正文段落与表格文字"""
    document = Document(io.BytesIO(data))
    lines = [p.text.strip() for p in document.paragraphs if p.text.strip()]

    for table in document.tables:
        for row in table.rows:
            cells = [cell.text.strip() for cell in row.cells]
            if any(cells):
                lines.append(" | ".join(cells))

    return "\n".join(lines)


def extract_pptx(data: bytes) -> str:
    """提取 PPT 每一页的文本框与表格文字"""
    presentation = Presentation(io.BytesIO(data))
    lines = []

    for index, slide in enumerate(presentation.slides, start=1):
        lines.append(f"--- 第 {index} 页 ---")
        for shape in slide.shapes:
            if shape.has_text_frame:
                for paragraph in shape.text_frame.paragraphs:
                    text = "".join(run.text for run in paragraph.runs).strip()
                    if text:
                        lines.append(text)
            if shape.has_table:
                for row in shape.table.rows:
                    cells = [cell.text.strip() for cell in row.cells]
                    if any(cells):
                        lines.append(" | ".join(cells))

    return "\n".join(lines)


def extract_xlsx(data: bytes) -> str:
    """提取 Excel 每个工作表的非空单元格"""
    workbook = load_workbook(io.BytesIO(data), read_only=True, data_only=True)
    lines = []

    for sheet in workbook.worksheets:
        lines.append(f"--- 工作表：{sheet.title} ---")
        for row in sheet.iter_rows(values_only=True):
            cells = [str(cell).strip() for cell in row if cell is not None and str(cell).strip()]
            if cells:
                lines.append(" | ".join(cells))

    workbook.close()
    return "\n".join(lines)


def parse_questions(content: str, count: int) -> list[dict]:
    """把大模型返回的内容解析成题目列表，兼容代码块等少量格式偏差"""
    raw = content.strip()

    # 去掉可能出现的 ```json ... ``` 代码块包裹
    if raw.startswith("```"):
        raw = re.sub(r"^```(?:json)?\s*|\s*```$", "", raw, flags=re.S).strip()

    try:
        data = json.loads(raw)
    except json.JSONDecodeError:
        # 兜底：从文本中截取第一个 JSON 数组
        match = re.search(r"\[.*\]", raw, re.S)
        if not match:
            raise ValueError("大模型未返回合法 JSON")
        data = json.loads(match.group(0))

    # 兜底：有的模型会包一层 {"questions": [...]}
    if isinstance(data, dict):
        data = data.get("questions") or data.get("data") or []

    if not isinstance(data, list):
        raise ValueError("大模型返回的 JSON 不是数组")

    questions = []
    for item in data:
        if not isinstance(item, dict):
            continue
        question = str(item.get("question", "")).strip()
        answer = str(item.get("answer", "")).strip()
        if question:
            questions.append({"question": question, "answer": answer})

    return questions[:count]


def generate_questions(text: str, count: int, card_type: str = "review") -> list[dict]:
    """调用大模型，把文档纯文本转成指定数量、指定卡片类型的问答题"""
    if not LLM_API_KEY:
        raise RuntimeError("未配置 LLM_API_KEY，请检查 .env")

    style = CARD_TYPE_PROMPTS.get(card_type, CARD_TYPE_PROMPTS["review"])
    prompt = f"""你是一位课堂出题助手。请根据下面提供的资料，出 {count} 道问答题。
{style}

要求：
1. 每道题包含 question（问题）和 answer（答案），答案必须能在资料中找到依据。
2. 只输出严格的 JSON 数组，格式必须为：[{{"question": "题目1", "answer": "答案1"}}]
3. 不要输出 Markdown 代码块、解释说明或任何多余文字。

资料：
{text[:MAX_TEXT_CHARS]}
"""

    payload = {
        "model": LLM_MODEL,
        "messages": [
            {"role": "system", "content": "你只输出严格合法的 JSON，不输出任何多余内容。"},
            {"role": "user", "content": prompt},
        ],
        "temperature": 0.3,
        "stream": False,
    }

    request = urllib.request.Request(
        f"{LLM_BASE_URL}/chat/completions",
        data=json.dumps(payload, ensure_ascii=False).encode("utf-8"),
        headers={
            "Content-Type": "application/json",
            "Authorization": f"Bearer {LLM_API_KEY}",
        },
        method="POST",
    )

    with urllib.request.urlopen(request, timeout=60) as response:
        result = json.loads(response.read().decode("utf-8"))

    content = result["choices"][0]["message"]["content"]
    questions = parse_questions(content, count)
    if not questions:
        raise ValueError("大模型未生成有效题目")
    return questions


# 上传任务进度（单进程内存存储，前端轮询获取真实阶段进度）
UPLOAD_TASKS: dict[str, dict] = {}
TASK_TTL_SECONDS = 3600


def _cleanup_tasks() -> None:
    now = time.time()
    expired = [
        task_id
        for task_id, task in UPLOAD_TASKS.items()
        if now - task["created_at"] > TASK_TTL_SECONDS
    ]
    for task_id in expired:
        UPLOAD_TASKS.pop(task_id, None)


def _update_task(task_id: str, **fields) -> None:
    task = UPLOAD_TASKS.get(task_id)
    if task is not None:
        task.update(fields)


def _run_upload_task(
    task_id: str,
    data: bytes,
    ext: str,
    count: int,
    filename: str,
    card_type: str,
    source_file: str,
) -> None:
    """后台执行解析与生成，在每个真实阶段更新任务进度"""
    try:
        _update_task(task_id, progress=15, stage="正在解析文档文字...")
        extractors = {
            ".docx": extract_docx,
            ".pptx": extract_pptx,
            ".xlsx": extract_xlsx,
        }
        text = extractors[ext](data)
        if not text.strip():
            raise ValueError("未从文件中提取到任何文字")

        _update_task(
            task_id,
            progress=35,
            stage=f"文字提取完成（{len(text)} 字），准备调用 AI...",
        )

        label = CARD_TYPE_LABELS.get(card_type, "复习卡片")
        _update_task(task_id, progress=45, stage=f"AI 正在生成 {count} 道{label}题目...")
        questions = generate_questions(text, count, card_type)

        _update_task(task_id, progress=90, stage="AI 已返回结果，正在整理题目...")
        result = schemas.UploadResponse(
            filename=filename,
            source_file=source_file,
            text=text,
            chars=len(text),
            questions=questions,
        )
        _update_task(task_id, status="success", progress=100, stage="生成完成", result=result)
    except Exception as exc:
        detail = exc.detail if isinstance(exc, HTTPException) else str(exc)
        _update_task(
            task_id,
            status="error",
            stage="生成失败",
            error=detail or "生成失败，请稍后重试",
        )


STUDENT_HEADER_NAMES = {"姓名", "学生姓名", "名字", "name", "student", "student_name"}


def _clean_student_names(candidates) -> list[str]:
    """清洗姓名：去表头、去空白、按常见分隔符拆分并去重"""
    names = []
    seen = set()
    for value in candidates:
        for part in re.split(r"[、，,;；]+", str(value)):
            name = part.strip()
            if not name or name.lower() in STUDENT_HEADER_NAMES:
                continue
            name = name[:50]
            if name not in seen:
                seen.add(name)
                names.append(name)
    return names


def extract_students_txt(data: bytes) -> list[str]:
    """解析 txt 名单，兼容 UTF-8 与 Windows 中文编码"""
    try:
        text = data.decode("utf-8-sig")
    except UnicodeDecodeError:
        text = data.decode("gb18030")
    return _clean_student_names(text.splitlines())


def extract_students_xlsx(data: bytes) -> list[str]:
    """解析 Excel 名单，每行取第一个非空单元格作为姓名"""
    workbook = load_workbook(io.BytesIO(data), read_only=True, data_only=True)
    candidates = []
    for sheet in workbook.worksheets:
        for row in sheet.iter_rows(values_only=True):
            for cell in row:
                if cell is not None and str(cell).strip():
                    candidates.append(str(cell).strip())
                    break
    workbook.close()
    return _clean_student_names(candidates)


@router.post("/students", response_model=schemas.StudentItem)
def create_student(
    req: schemas.StudentCreateRequest,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """手动添加一名学生，并绑定到当前用户"""
    name = req.name.strip()
    class_name = req.class_name.strip() or "默认班级"
    if not name:
        raise HTTPException(status_code=400, detail="学生姓名不能为空")

    existing = db.query(models.Student).filter(
        models.Student.user_id == current_user.id,
        models.Student.class_name == class_name,
        models.Student.name == name,
    ).first()
    if existing:
        raise HTTPException(
            status_code=400,
            detail=f"班级“{class_name}”中已存在学生“{name}”，请勿重复添加",
        )

    student = models.Student(name=name, class_name=class_name, user_id=current_user.id)
    db.add(student)
    db.commit()
    db.refresh(student)
    return schemas.StudentItem(id=student.id, name=student.name, class_name=student.class_name)


@router.get("/students", response_model=list[schemas.StudentItem])
def list_students(
    class_name: str = "",
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """查看当前用户的学生名单，支持按班级筛选"""
    query = db.query(models.Student).filter(models.Student.user_id == current_user.id)
    if class_name.strip():
        query = query.filter(models.Student.class_name == class_name.strip())
    students = query.order_by(models.Student.class_name, models.Student.id).all()
    return [schemas.StudentItem(id=s.id, name=s.name, class_name=s.class_name) for s in students]


@router.get("/students/classes", response_model=list[str])
def list_student_classes(
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """当前老师名下出现过的班级名称"""
    rows = (
        db.query(models.Student.class_name)
        .filter(models.Student.user_id == current_user.id)
        .distinct()
        .order_by(models.Student.class_name)
        .all()
    )
    return [row[0] for row in rows]


@router.post("/import_students", response_model=schemas.ImportResponse)
async def import_students(
    file: UploadFile = File(...),
    class_name: str = Form("默认班级"),
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """上传 Excel 或 txt 学生名单，解析后批量写入 students 表"""
    ext = os.path.splitext(file.filename or "")[1].lower()
    if ext not in {".xlsx", ".txt"}:
        raise HTTPException(status_code=400, detail="仅支持 .xlsx 或 .txt 学生名单文件")

    data = await file.read()
    if not data:
        raise HTTPException(status_code=400, detail="上传的文件为空")

    try:
        names = extract_students_xlsx(data) if ext == ".xlsx" else extract_students_txt(data)
    except Exception as exc:
        raise HTTPException(status_code=400, detail=f"名单解析失败：{exc}") from exc

    if not names:
        raise HTTPException(status_code=400, detail="未从文件中识别到学生姓名")

    class_name = class_name.strip()[:100] or "默认班级"
    existing = {
        row[0]
        for row in db.query(models.Student.name).filter(
            models.Student.user_id == current_user.id,
            models.Student.class_name == class_name,
            models.Student.name.in_(names),
        ).all()
    }
    new_names = [name for name in names if name not in existing]
    for name in new_names:
        db.add(models.Student(name=name, user_id=current_user.id, class_name=class_name))
    db.commit()

    skipped = len(names) - len(new_names)
    return schemas.ImportResponse(
        message=f"成功导入 {len(new_names)} 名学生，跳过 {skipped} 名已存在的学生",
        imported=len(new_names),
        skipped=skipped,
        total=len(names),
    )


@router.post("/upload", response_model=schemas.UploadTaskCreated)
async def upload_file(
    background_tasks: BackgroundTasks,
    file: UploadFile = File(...),
    count: int = Form(DEFAULT_QUESTION_COUNT),
    card_type: str = Form("review"),
    source_file: str = Form(""),
    current_user: models.User = Depends(get_current_user),
):
    """接收文件后立即返回任务 ID，解析与生成在后台执行"""
    if count < MIN_QUESTION_COUNT or count > MAX_QUESTION_COUNT:
        raise HTTPException(
            status_code=400,
            detail=f"生成题目数量必须在 {MIN_QUESTION_COUNT} - {MAX_QUESTION_COUNT} 之间",
        )
    if card_type not in CARD_TYPE_PROMPTS:
        raise HTTPException(status_code=400, detail="卡片类型只能是 preview（预习）或 review（复习）")

    ext = os.path.splitext(file.filename or "")[1].lower()
    if ext not in SUPPORTED_EXTS:
        raise HTTPException(status_code=400, detail="仅支持 .docx、.pptx、.xlsx 文件")

    data = await file.read()
    if not data:
        raise HTTPException(status_code=400, detail="上传的文件为空")

    _cleanup_tasks()
    task_id = uuid.uuid4().hex
    UPLOAD_TASKS[task_id] = {
        "user_id": current_user.id,
        "status": "processing",
        "progress": 5,
        "stage": "文件上传完成，准备解析...",
        "result": None,
        "error": None,
        "created_at": time.time(),
    }

    background_tasks.add_task(
        _run_upload_task,
        task_id,
        data,
        ext,
        count,
        file.filename or f"uploaded{ext}",
        card_type,
        source_file.strip()[:255] or file.filename or "",
    )
    return schemas.UploadTaskCreated(task_id=task_id)


@router.get("/upload/tasks/{task_id}", response_model=schemas.UploadTaskStatus)
def get_upload_task(
    task_id: str,
    current_user: models.User = Depends(get_current_user),
):
    """查询上传任务进度，只允许任务所有者查看"""
    task = UPLOAD_TASKS.get(task_id)
    if not task or task["user_id"] != current_user.id:
        raise HTTPException(status_code=404, detail="任务不存在或已过期")

    return schemas.UploadTaskStatus(
        task_id=task_id,
        status=task["status"],
        progress=task["progress"],
        stage=task["stage"],
        result=task["result"],
        error=task["error"],
    )
