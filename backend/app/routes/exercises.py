"""
Exercise Routes — public exercise lookup.

Issue #7 (徐心铭).  Backs the "查动作" flow in the chat UI.
"""
from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends, Query
from sqlalchemy import or_
from sqlalchemy.orm import Session

from app.models.database import get_db
from app.models.models import Exercise
from app.models.schemas import ExerciseListOut
from app.routes.utils import exercise_to_dict

router = APIRouter()


@router.get("/exercises/search", response_model=ExerciseListOut)
def search_exercises(
    q: str = Query(default="", max_length=100, description="关键词，如“深蹲”"),
    difficulty: str | None = Query(default=None),
    limit: int = Query(default=20, ge=1, le=50),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    """按名称/描述搜索动作库。"""
    query = db.query(Exercise)
    keyword = q.strip()
    if keyword:
        pattern = f"%{keyword}%"
        query = query.filter(
            or_(Exercise.name.like(pattern), Exercise.description.like(pattern))
        )
    if difficulty:
        query = query.filter(Exercise.difficulty == difficulty)

    rows = query.order_by(Exercise.name).limit(limit).all()
    return {
        "exercises": [exercise_to_dict(row) for row in rows],
        "total": len(rows),
    }
