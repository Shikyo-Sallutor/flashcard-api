import io
from datetime import datetime, timedelta, timezone
from typing import List

import pandas as pd
from fastapi import APIRouter, Depends, HTTPException
from fastapi.responses import StreamingResponse
from sqlalchemy import func
from sqlalchemy.orm import Session, joinedload
from app.database import get_db
from app import models, schemas
from app.routers.auth import get_current_user

router = APIRouter(prefix="/api", tags=["记录与统计"])

CHINA_TZ = timezone(timedelta(hours=8))


def _today_utc_range():
    """数据库 created_at 是 UTC 时间，按中国时区计算今天的起止"""
    now_local = datetime.now(CHINA_TZ)
    start_local = now_local.replace(hour=0, minute=0, second=0, microsecond=0)
    start_utc = start_local.astimezone(timezone.utc).replace(tzinfo=None)
    return start_utc, start_utc + timedelta(days=1)


def _query_user_records(user_id: int, period: str, db: Session):
    if period not in {"all", "today"}:
        raise HTTPException(status_code=400, detail="时间筛选只支持 all 或 today")

    query = db.query(models.AnswerRecord).filter(models.AnswerRecord.user_id == user_id)
    if period == "today":
        start, end = _today_utc_range()
        query = query.filter(
            models.AnswerRecord.created_at >= start,
            models.AnswerRecord.created_at < end,
        )

    return (
        query.options(
            joinedload(models.AnswerRecord.student),
            joinedload(models.AnswerRecord.question),
        )
        .order_by(models.AnswerRecord.created_at.desc())
        .all()
    )

@router.post("/record_answer", response_model=schemas.RecordResponse)
def record_answer(
    req: schemas.RecordRequest,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    # 1. 找到对应的题目和学生
    q = db.query(models.Question).filter_by(
        content=req.question, user_id=current_user.id
    ).first()
    if not q:
        raise HTTPException(status_code=404, detail="题目不存在")
        
    s = db.query(models.Student).filter_by(name=req.student, user_id=current_user.id).first()
    if not s:
        # 个人模式使用当前用户名作为答题人，首次作答时自动建立对应学生记录
        if req.student == current_user.username:
            s = models.Student(name=current_user.username, user_id=current_user.id)
            db.add(s)
            db.flush()
        else:
            raise HTTPException(status_code=404, detail="学生不存在")

    # 2. 每次作答都新增一条记录，保证错题本可以累计错误次数
    record = models.AnswerRecord(
        student_id=s.id,
        question_id=q.id,
        is_correct=req.is_correct,
        user_id=current_user.id,
    )
    db.add(record)
    db.commit() # 保存到数据库
    msg = "记录已新增"

    return schemas.RecordResponse(
        message=msg,
        student=s.name,
        question=q.content,
        is_correct=record.is_correct
    )

# 学情页：只返回当前登录用户的答题记录（按时间倒序，支持今天/全部筛选）
@router.get("/records", response_model=List[schemas.RecordItem])
def list_records(
    period: str = "all",
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    records = _query_user_records(current_user.id, period, db)
    return [
        schemas.RecordItem(
            id=r.id,
            student=r.student.name,
            question=r.question.content,
            is_correct=r.is_correct,
            created_at=r.created_at,
        )
        for r in records
    ]


@router.get("/records/my-wrong", response_model=List[schemas.WrongRecordItem])
def list_my_wrong_records(
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """按题目聚合当前用户的错题，并统计每道题的错误次数"""
    rows = (
        db.query(
            models.Question.id.label("question_id"),
            models.Question.content.label("question"),
            models.Question.answer.label("answer"),
            func.count(models.AnswerRecord.id).label("wrong_count"),
        )
        .join(models.AnswerRecord, models.AnswerRecord.question_id == models.Question.id)
        .filter(
            models.AnswerRecord.user_id == current_user.id,
            models.AnswerRecord.is_correct.is_(False),
        )
        .group_by(models.Question.id, models.Question.content, models.Question.answer)
        .order_by(func.count(models.AnswerRecord.id).desc())
        .all()
    )
    return [
        schemas.WrongRecordItem(
            question_id=row.question_id,
            question=row.question,
            answer=row.answer,
            wrong_count=row.wrong_count,
        )
        for row in rows
    ]


@router.delete("/records/my-wrong/{question_id}")
def remove_my_wrong_record(
    question_id: int,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """将当前用户某道题的全部答错记录移出错题本"""
    deleted = (
        db.query(models.AnswerRecord)
        .filter(
            models.AnswerRecord.user_id == current_user.id,
            models.AnswerRecord.question_id == question_id,
            models.AnswerRecord.is_correct.is_(False),
        )
        .delete(synchronize_session=False)
    )
    db.commit()
    return {"message": "已移出错题本", "question_id": question_id, "deleted": deleted}


@router.get("/records/export")
def export_records(
    period: str = "all",
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """用 pandas 把当前用户的学情记录导出为 Excel"""
    records = _query_user_records(current_user.id, period, db)

    rows = [
        {
            "学生": r.student.name,
            "题目": r.question.content,
            "回答结果": "答对" if r.is_correct else "答错",
            "答题时间": r.created_at.replace(tzinfo=timezone.utc)
            .astimezone(CHINA_TZ)
            .strftime("%Y-%m-%d %H:%M"),
        }
        for r in records
    ]
    dataframe = pd.DataFrame(rows, columns=["学生", "题目", "回答结果", "答题时间"])

    buffer = io.BytesIO()
    dataframe.to_excel(buffer, index=False, engine="openpyxl")
    buffer.seek(0)

    return StreamingResponse(
        buffer,
        media_type="application/vnd.openxmlformats-officedocument.spreadsheetml.sheet",
        headers={
            "Content-Disposition": f"attachment; filename=answer_records_{period}.xlsx"
        },
    )

# 这是一个带路径参数的 GET 接口
@router.get("/students/{name}/stats", response_model=schemas.StatsResponse)
def get_stats(
    name: str,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    s = db.query(models.Student).filter_by(name=name, user_id=current_user.id).first()
    if not s:
        raise HTTPException(status_code=404, detail="学生不存在")
        
    # 找出这个学生的所有答题记录
    records = db.query(models.AnswerRecord).filter_by(student_id=s.id).all()
    total = len(records)
    correct = sum(1 for r in records if r.is_correct)
    
    accuracy = round((correct / total * 100), 2) if total > 0 else 0.0
    
    return schemas.StatsResponse(
        name=s.name,
        total=total,
        correct=correct,
        accuracy=accuracy
    )