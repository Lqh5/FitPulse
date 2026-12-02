"""
User Routes — profile & training statistics.

Issue #7 (徐心铭).  Authentication is not part of the current contract, so the
acting user comes from ``X-User-Id`` or the seeded demo user (see
``app.routes.utils.current_user``).
"""
from __future__ import annotations

from typing import Any

from fastapi import APIRouter, Depends
from sqlalchemy.orm import Session

from app.models.database import get_db
from app.models.models import PlanDay, TrainingPlan, User
from app.models.schemas import UserProfileOut, UserProfileUpdate, UserStatsOut
from app.routes.utils import current_user, user_to_dict

router = APIRouter()


@router.get("/user/profile", response_model=UserProfileOut)
def get_profile(user: User = Depends(current_user)) -> dict[str, Any]:
    """获取当前用户信息。"""
    return user_to_dict(user)


@router.patch("/user/profile", response_model=UserProfileOut)
def update_profile(
    payload: UserProfileUpdate,
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    """更新用户信息（只更新请求中出现的字段）。"""
    updates = payload.model_dump(exclude_unset=True)
    for field, value in updates.items():
        setattr(user, field, value)
    db.commit()
    db.refresh(user)
    return user_to_dict(user)


@router.get("/user/stats", response_model=UserStatsOut)
def get_stats(
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    """获取用户训练统计（按已完成的训练日统计）。"""
    completed_days = (
        db.query(PlanDay)
        .join(TrainingPlan, PlanDay.plan_id == TrainingPlan.id)
        .filter(
            TrainingPlan.user_id == user.id,
            PlanDay.is_completed.is_(True),
        )
        .all()
    )
    total_minutes = sum(day.estimated_minutes or 0 for day in completed_days)
    return {
        "weekly_days": user.weekly_days or 0,
        "total_sessions": len(completed_days),
        "total_hours": round(total_minutes / 60, 1),
        "total_kcal": int(total_minutes * 6),
    }
