import random

from fastapi import APIRouter, Depends, HTTPException
from sqlalchemy.orm import Session

from app import models, schemas
from app.database import get_db
from app.routers.auth import get_current_user

router = APIRouter(prefix="/api", tags=["师生绑定"])


def _require_teacher(user: models.User) -> None:
    if user.role != "teacher":
        raise HTTPException(status_code=403, detail="只有教师账号可以执行该操作")


def _generate_unique_invite_code(db: Session) -> str:
    """生成一个未被占用的 6 位数字邀请码"""
    for _ in range(20):
        candidate = f"{random.randint(0, 999999):06d}"
        exists = (
            db.query(models.User.id)
            .filter(models.User.invite_code == candidate)
            .first()
        )
        if not exists:
            return candidate
    raise HTTPException(status_code=500, detail="邀请码生成失败，请稍后重试")


@router.get("/teacher/invite-code", response_model=schemas.InviteCodeResponse)
def get_invite_code(
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """查看当前教师的邀请码，没有则自动生成一个"""
    _require_teacher(current_user)

    if not current_user.invite_code:
        current_user.invite_code = _generate_unique_invite_code(db)
        db.commit()
    return schemas.InviteCodeResponse(invite_code=current_user.invite_code)


@router.post("/teacher/invite-code", response_model=schemas.InviteCodeResponse)
def generate_invite_code(
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """教师生成或重置 6 位唯一邀请码"""
    _require_teacher(current_user)

    current_user.invite_code = _generate_unique_invite_code(db)
    db.commit()
    return schemas.InviteCodeResponse(invite_code=current_user.invite_code)


@router.post("/student/bind", response_model=schemas.BindTeacherResponse)
def bind_teacher(
    req: schemas.BindTeacherRequest,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """学生输入邀请码，绑定到对应教师"""
    if current_user.role != "student":
        raise HTTPException(status_code=403, detail="只有学生账号可以绑定教师")

    code = req.invite_code.strip()
    if len(code) != 6 or not code.isdigit():
        raise HTTPException(status_code=400, detail="邀请码格式不正确，请输入 6 位数字")

    teacher = (
        db.query(models.User)
        .filter(models.User.invite_code == code, models.User.role == "teacher")
        .first()
    )
    if not teacher:
        raise HTTPException(status_code=404, detail="邀请码无效，请确认后重试")

    existing = (
        db.query(models.TeacherStudent)
        .filter(
            models.TeacherStudent.teacher_id == teacher.id,
            models.TeacherStudent.student_id == current_user.id,
        )
        .first()
    )
    if existing:
        raise HTTPException(status_code=400, detail="你已经绑定过该老师，请勿重复绑定")

    db.add(models.TeacherStudent(teacher_id=teacher.id, student_id=current_user.id))
    db.commit()

    return schemas.BindTeacherResponse(
        message=f"已成功绑定老师 {teacher.username}",
        teacher_id=teacher.id,
        teacher_username=teacher.username,
    )


@router.get("/teacher/students", response_model=list[schemas.BoundStudentItem])
def list_bound_students(
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """教师查看绑定了自己的学生，只返回 id 和 username"""
    _require_teacher(current_user)

    rows = (
        db.query(models.User.id, models.User.username)
        .join(
            models.TeacherStudent,
            models.TeacherStudent.student_id == models.User.id,
        )
        .filter(models.TeacherStudent.teacher_id == current_user.id)
        .order_by(models.User.id)
        .all()
    )
    return [schemas.BoundStudentItem(id=row[0], username=row[1]) for row in rows]


@router.get("/student/teachers", response_model=list[schemas.BoundTeacherItem])
def list_bound_teachers(
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """学生查看自己已绑定的教师列表"""
    if current_user.role != "student":
        raise HTTPException(status_code=403, detail="只有学生账号可以查看绑定的教师")

    rows = (
        db.query(models.User.id, models.User.username)
        .join(
            models.TeacherStudent,
            models.TeacherStudent.teacher_id == models.User.id,
        )
        .filter(models.TeacherStudent.student_id == current_user.id)
        .order_by(models.User.id)
        .all()
    )
    return [schemas.BoundTeacherItem(id=row[0], username=row[1]) for row in rows]


@router.get("/student/teachers/{teacher_id}/sources", response_model=list[str])
def list_teacher_question_sources(
    teacher_id: int,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """学生查看已绑定教师的课件分类（source_file 去重）"""
    if current_user.role != "student":
        raise HTTPException(status_code=403, detail="只有学生账号可以查看教师题库")

    teacher = (
        db.query(models.User)
        .filter(models.User.id == teacher_id, models.User.role == "teacher")
        .first()
    )
    if not teacher:
        raise HTTPException(status_code=404, detail="教师不存在")

    binding = (
        db.query(models.TeacherStudent)
        .filter(
            models.TeacherStudent.teacher_id == teacher.id,
            models.TeacherStudent.student_id == current_user.id,
        )
        .first()
    )
    if not binding:
        raise HTTPException(status_code=403, detail="你还没有绑定该老师，无法查看题库")

    rows = (
        db.query(models.Question.source_file)
        .filter(
            models.Question.user_id == teacher.id,
            models.Question.source_file != "",
        )
        .distinct()
        .order_by(models.Question.source_file)
        .all()
    )
    return [row[0] for row in rows]


@router.post(
    "/student/teachers/{teacher_id}/import-questions",
    response_model=schemas.TeacherQuestionImportResponse,
)
def import_teacher_questions(
    teacher_id: int,
    req: schemas.TeacherQuestionImportRequest,
    current_user: models.User = Depends(get_current_user),
    db: Session = Depends(get_db),
):
    """学生按选中的课件分类，批量复制已绑定教师的题目"""
    if current_user.role != "student":
        raise HTTPException(status_code=403, detail="只有学生账号可以导入教师题库")

    selected_sources = [name.strip() for name in req.source_files if name.strip()]
    if not selected_sources:
        raise HTTPException(status_code=400, detail="请至少选择一个课件分类")

    teacher = (
        db.query(models.User)
        .filter(models.User.id == teacher_id, models.User.role == "teacher")
        .first()
    )
    if not teacher:
        raise HTTPException(status_code=404, detail="教师不存在")

    binding = (
        db.query(models.TeacherStudent)
        .filter(
            models.TeacherStudent.teacher_id == teacher.id,
            models.TeacherStudent.student_id == current_user.id,
        )
        .first()
    )
    if not binding:
        raise HTTPException(status_code=403, detail="你还没有绑定该老师，无法导入题库")

    source_questions = (
        db.query(models.Question)
        .filter(
            models.Question.user_id == teacher.id,
            models.Question.source_file.in_(selected_sources),
        )
        .order_by(models.Question.id)
        .all()
    )
    if not source_questions:
        return schemas.TeacherQuestionImportResponse(
            message="选中的分类下暂时没有题目",
            imported=0,
            skipped=0,
            total=0,
        )

    existing_contents = {
        row[0]
        for row in db.query(models.Question.content)
        .filter(models.Question.user_id == current_user.id)
        .all()
    }
    imported = 0
    skipped = 0
    for question in source_questions:
        if question.content in existing_contents:
            skipped += 1
            continue
        db.add(
            models.Question(
                content=question.content,
                answer=question.answer,
                type=question.type,
                source_file=question.source_file,
                user_id=current_user.id,
            )
        )
        existing_contents.add(question.content)
        imported += 1
    db.commit()

    message = f"成功导入 {imported} 道题目"
    if skipped:
        message += f"，跳过 {skipped} 道已存在的题目"
    return schemas.TeacherQuestionImportResponse(
        message=message,
        imported=imported,
        skipped=skipped,
        total=len(source_questions),
    )
