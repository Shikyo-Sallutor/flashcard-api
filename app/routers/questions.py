import random
from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session
from app.database import get_db
from app import models, schemas
from app.routers.auth import get_current_user

# 创建一个小路由器，专门处理 /api 下的路径
router = APIRouter(prefix="/api", tags=["抽题业务"])

@router.post("/generate_question", response_model=schemas.GenerateResponse)
def generate_question(
    personal: bool = False,
    class_name: str = "",
    only_wrong: bool = False,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """从当前登录用户自己的题库中随机抽一道没抽过的题目，并随机点名一位学生"""
    user_id = current_user.id

    if only_wrong:
        # 联表查询当前用户答错过的题目，用 distinct 去重（同一题可能错多次）
        scope_ids = [
            row[0]
            for row in db.query(models.AnswerRecord.question_id)
            .join(models.Question, models.AnswerRecord.question_id == models.Question.id)
            .filter(
                models.AnswerRecord.user_id == user_id,
                models.AnswerRecord.is_correct.is_(False),
                models.Question.user_id == user_id,
            )
            .distinct()
            .all()
        ]
        if not scope_ids:
            raise HTTPException(status_code=400, detail="太棒了，你没有错题！")
    else:
        scope_ids = [
            row[0]
            for row in db.query(models.Question.id)
            .filter(models.Question.user_id == user_id)
            .all()
        ]
        if not scope_ids:
            raise HTTPException(status_code=400, detail="题库为空，请先上传题目")

    # 只在这些题目的范围内排除已经抽过的题
    drawn_ids = [
        row[0]
        for row in db.query(models.DrawnQuestion.question_id)
        .filter(models.DrawnQuestion.question_id.in_(scope_ids))
        .all()
    ]

    candidates = db.query(models.Question).filter(models.Question.id.in_(scope_ids))
    if drawn_ids:
        candidates = candidates.filter(~models.Question.id.in_(drawn_ids))
    candidates = candidates.all()

    # 该范围内所有题目都抽过了，就只清空这个范围的抽题历史
    if not candidates:
        db.query(models.DrawnQuestion).filter(
            models.DrawnQuestion.question_id.in_(scope_ids)
        ).delete(synchronize_session=False)
        db.commit()
        candidates = db.query(models.Question).filter(models.Question.id.in_(scope_ids)).all()

    question = random.choice(candidates)

    # 4. 教师模式随机点名；个人模式只记录当前用户，不依赖班级名单
    if personal:
        student_name = current_user.username
    else:
        class_name = class_name.strip()
        students_query = db.query(models.Student).filter(models.Student.user_id == current_user.id)
        if class_name:
            students_query = students_query.filter(models.Student.class_name == class_name)
        students = students_query.all()
        if not students:
            detail = f"班级“{class_name}”学生名单为空，请先添加学生" if class_name else "学生名单为空，请先添加学生"
            raise HTTPException(status_code=400, detail=detail)
        student_name = random.choice(students).name

    # 5. 记录本次抽中的题，保证本轮不会重复
    db.add(models.DrawnQuestion(question_id=question.id))
    db.commit()

    return schemas.GenerateResponse(
        question=question.content,
        answer=question.answer,
        student=student_name
    )


@router.get("/questions", response_model=schemas.QuestionListResponse)
def list_questions(
    page: int = 1,
    page_size: int = 20,
    keyword: str = "",
    type: str = "",
    source_file: str = "",
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """分页查询当前用户自己的题库"""
    if page < 1 or not 1 <= page_size <= 100:
        raise HTTPException(status_code=400, detail="分页参数不合法")

    query = db.query(models.Question).filter(models.Question.user_id == current_user.id)
    keyword = keyword.strip()
    if keyword:
        query = query.filter(models.Question.content.contains(keyword))
    if type in {"preview", "review"}:
        query = query.filter(models.Question.type == type)
    if source_file:
        query = query.filter(models.Question.source_file == source_file)

    total = query.count()
    questions = (
        query.order_by(models.Question.id.desc())
        .offset((page - 1) * page_size)
        .limit(page_size)
        .all()
    )
    return schemas.QuestionListResponse(
        items=[
            schemas.QuestionManageItem(
                id=q.id,
                question=q.content,
                answer=q.answer,
                type=q.type,
                source_file=q.source_file,
                created_at=q.created_at,
            )
            for q in questions
        ],
        total=total,
        page=page,
        page_size=page_size,
    )


@router.get("/questions/sources", response_model=list[str])
def list_question_sources(
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """当前用户题库中出现过的来源课件，用于筛选下拉框"""
    rows = (
        db.query(models.Question.source_file)
        .filter(models.Question.user_id == current_user.id, models.Question.source_file != "")
        .distinct()
        .order_by(models.Question.source_file)
        .all()
    )
    return [row[0] for row in rows]


@router.put("/questions/{question_id}", response_model=schemas.QuestionManageItem)
def update_question(
    question_id: int,
    req: schemas.QuestionUpdateRequest,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """修改当前用户自己的题目，禁止修改其他用户的数据"""
    question = db.query(models.Question).filter_by(
        id=question_id,
        user_id=current_user.id,
    ).first()
    if not question:
        raise HTTPException(status_code=404, detail="题目不存在")

    content = req.question.strip()
    if not content:
        raise HTTPException(status_code=400, detail="题目内容不能为空")
    duplicate = db.query(models.Question).filter(
        models.Question.user_id == current_user.id,
        models.Question.content == content,
        models.Question.id != question_id,
    ).first()
    if duplicate:
        raise HTTPException(status_code=400, detail="相同内容的题目已存在")

    question.content = content
    question.answer = req.answer.strip()
    db.commit()
    db.refresh(question)
    return schemas.QuestionManageItem(
        id=question.id,
        question=question.content,
        answer=question.answer,
        type=question.type,
        source_file=question.source_file,
        created_at=question.created_at,
    )


@router.delete("/questions/{question_id}")
def delete_question(
    question_id: int,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """删除当前用户的题目，其他用户的题目不可见也不可删"""
    question = db.query(models.Question).filter_by(
        id=question_id,
        user_id=current_user.id,
    ).first()
    if not question:
        raise HTTPException(status_code=404, detail="题目不存在")

    db.query(models.AnswerRecord).filter_by(question_id=question_id).delete(synchronize_session=False)
    db.query(models.DrawnQuestion).filter_by(question_id=question_id).delete(synchronize_session=False)
    db.delete(question)
    db.commit()
    return {"message": "题目已删除", "id": question_id}


@router.post("/import_questions", response_model=schemas.ImportResponse)
def import_questions(
    req: schemas.ImportRequest,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """把前端确认的题目批量写入当前登录用户的题库，已存在的题目自动跳过"""
    if not req.questions:
        raise HTTPException(status_code=400, detail="题目列表不能为空")

    imported = 0
    skipped = 0
    seen = set()  # 防止同一批次里出现重复题目

    for item in req.questions:
        # 与数据库字段长度保持一致，避免超长报错
        content = item.question.strip()[:500]
        answer = item.answer.strip()[:1000]

        if not content or content in seen:
            skipped += 1
            continue
        seen.add(content)

        exists = db.query(models.Question).filter_by(
            content=content, user_id=current_user.id
        ).first()
        if exists:
            skipped += 1
            continue

        db.add(
            models.Question(
                content=content,
                answer=answer,
                user_id=current_user.id,
                type=req.card_type,
                source_file=req.source_file.strip()[:255],
            )
        )
        imported += 1

    db.commit()

    return schemas.ImportResponse(
        message=f"已导入 {imported} 道，跳过 {skipped} 道已存在的题目",
        imported=imported,
        skipped=skipped,
        total=len(req.questions),
    )