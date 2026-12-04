"""
Admin Routes — knowledge base, user management and dashboard.

Issue #7 (徐心铭).  The admin UI itself belongs to #11 (李江炜); these
endpoints provide the data it needs.  All responses follow the shapes already
used by the frontend service layer (``frontend/src/services/api.ts``).
"""
from __future__ import annotations

from datetime import datetime, timedelta
from typing import Any

from fastapi import APIRouter, Depends, Query
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.models.database import get_db
from app.models.models import Exercise, PostureCorrection, User
from app.models.schemas import (
    DashboardOut,
    ExerciseCreate,
    ExerciseListOut,
    ExerciseOut,
    UsersOut,
)
from app.routes.utils import exercise_to_dict, user_to_dict

router = APIRouter()


def _day_start() -> datetime:
    now = datetime.utcnow()
    return now.replace(hour=0, minute=0, second=0, microsecond=0)


def _week_start() -> datetime:
    today = _day_start()
    return today - timedelta(days=today.weekday())


@router.get("/exercises", response_model=ExerciseListOut)
def list_exercises(
    module: str | None = Query(default=None),
    search: str | None = Query(default=None),
    page: int = Query(default=1, ge=1),
    size: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    """获取知识库动作列表（支持模块与关键词筛选）。"""
    query = db.query(Exercise)
    if module:
        query = query.filter(Exercise.module == module)
    if search:
        pattern = f"%{search}%"
        query = query.filter(
            or_(Exercise.name.like(pattern), Exercise.description.like(pattern))
        )
    total = query.count()
    rows = (
        query.order_by(Exercise.created_at.desc())
        .offset((page - 1) * size)
        .limit(size)
        .all()
    )
    return {"exercises": [exercise_to_dict(row) for row in rows], "total": total}


@router.post("/exercises", response_model=ExerciseOut, status_code=201)
def create_exercise(
    payload: ExerciseCreate,
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    """新增动作条目。"""
    exercise = Exercise(
        name=payload.name,
        module=payload.module,
        target_muscles=payload.target_muscles,
        difficulty=payload.difficulty,
        equipment_needed=payload.equipment_needed,
        description=payload.description,
        form_cues=payload.form_cues,
        breathing=payload.breathing,
        common_errors=payload.common_errors,
        image_urls=payload.image_urls,
        video_url=payload.video_url,
        tags=payload.tags,
    )
    db.add(exercise)
    db.commit()
    db.refresh(exercise)
    return exercise_to_dict(exercise)


@router.get("/users", response_model=UsersOut)
def list_users(
    page: int = Query(default=1, ge=1),
    size: int = Query(default=20, ge=1, le=100),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    """用户列表 + 概览统计。"""
    query = db.query(User)
    total = query.count()
    rows = (
        query.order_by(User.created_at.desc())
        .offset((page - 1) * size)
        .limit(size)
        .all()
    )
    return {
        "users": [user_to_dict(row) for row in rows],
        "stats": {
            "total": total,
            "today_active": db.query(User)
            .filter(User.updated_at >= _day_start())
            .count(),
            "new_this_week": db.query(User).filter(User.created_at >= _week_start()).count(),
        },
    }


@router.get("/dashboard", response_model=DashboardOut)
def dashboard(db: Session = Depends(get_db)) -> dict[str, Any]:
    """系统仪表盘统计。"""
    week_ago = datetime.utcnow() - timedelta(days=7)
    return {
        "total_users": db.query(User).count(),
        "today_active": db.query(User).filter(User.updated_at >= _day_start()).count(),
        "weekly_corrections": db.query(PostureCorrection)
        .filter(PostureCorrection.created_at >= week_ago)
        .count(),
        "knowledge_entries": db.query(Exercise).count(),
    }
