"""
Pydantic schemas for the FitPulse REST API.

Request/response models shared by the routers.  Response models double as the
machine-readable API contract exposed at ``/docs``.
"""
from __future__ import annotations

from datetime import date, datetime
from typing import Literal

from pydantic import BaseModel, Field

Level = Literal["beginner", "intermediate", "advanced"]
Goal = Literal["lose_weight", "build_muscle", "stay_fit"]
Module = Literal["standard_action", "muscle_activation", "error_harm"]
Severity = Literal["mild", "moderate", "severe"]


# ============================================================
# User
# ============================================================
class UserProfileOut(BaseModel):
    id: str
    nickname: str
    avatar_url: str = ""
    level: Level
    goal: Goal
    equipment: list[str] = Field(default_factory=list)
    weekly_days: int
    created_at: datetime
    updated_at: datetime


class UserProfileUpdate(BaseModel):
    nickname: str | None = Field(default=None, min_length=1, max_length=50)
    avatar_url: str | None = Field(default=None, max_length=255)
    level: Level | None = None
    goal: Goal | None = None
    equipment: list[str] | None = None
    weekly_days: int | None = Field(default=None, ge=1, le=7)


class UserStatsOut(BaseModel):
    weekly_days: int
    total_sessions: int
    total_hours: float
    total_kcal: int


# ============================================================
# Chat
# ============================================================
class ChatRequest(BaseModel):
    message: str = Field(min_length=1, max_length=2000)
    session_id: str | None = Field(default=None, max_length=36)


# ============================================================
# Exercise
# ============================================================
class ExerciseOut(BaseModel):
    id: str
    name: str
    module: str
    target_muscles: list[str] = Field(default_factory=list)
    difficulty: str
    equipment_needed: list[str] = Field(default_factory=list)
    description: str = ""
    form_cues: str = ""
    breathing: str = ""
    common_errors: str = ""
    image_urls: list[str] = Field(default_factory=list)
    video_url: str = ""
    tags: list[str] = Field(default_factory=list)
    created_at: datetime | None = None


class ExerciseCreate(BaseModel):
    name: str = Field(min_length=1, max_length=100)
    module: Module = "standard_action"
    target_muscles: list[str] = Field(default_factory=list)
    difficulty: Level = "beginner"
    equipment_needed: list[str] = Field(default_factory=list)
    description: str = ""
    form_cues: str = ""
    breathing: str = ""
    common_errors: str = ""
    image_urls: list[str] = Field(default_factory=list)
    video_url: str = Field(default="", max_length=255)
    tags: list[str] = Field(default_factory=list)


# ============================================================
# Training plan
# ============================================================
class PlanGenerateRequest(BaseModel):
    goal: Goal | None = None
    level: Level | None = None
    weekly_days: int | None = Field(default=None, ge=1, le=7)
    equipment: list[str] | None = None


class PlanExerciseOut(BaseModel):
    id: str
    exercise_id: str
    exercise_name: str
    sets: int
    reps: int
    rest_seconds: int
    sort_order: int


class PlanDayOut(BaseModel):
    id: str
    day_index: int
    focus: str
    estimated_minutes: int
    is_completed: bool
    exercises: list[PlanExerciseOut] = Field(default_factory=list)


class PlanOut(BaseModel):
    id: str
    user_id: str
    week_start: date
    status: str
    created_at: datetime
    days: list[PlanDayOut] = Field(default_factory=list)


# ============================================================
# Posture correction
# ============================================================
class CorrectionIssueOut(BaseModel):
    id: str
    body_part: str
    severity: Severity
    problem: str
    correction: str


class CorrectionOut(BaseModel):
    id: str
    user_id: str
    photo_url: str
    overall_assessment: str = ""
    safety_note: str = ""
    created_at: datetime
    issues: list[CorrectionIssueOut] = Field(default_factory=list)


# ============================================================
# Admin
# ============================================================
class ExerciseListOut(BaseModel):
    exercises: list[ExerciseOut] = Field(default_factory=list)
    total: int


class UsersOut(BaseModel):
    users: list[UserProfileOut] = Field(default_factory=list)
    stats: dict[str, int] = Field(default_factory=dict)


class DashboardOut(BaseModel):
    total_users: int
    today_active: int
    weekly_corrections: int
    knowledge_entries: int


class CorrectionHistoryOut(BaseModel):
    history: list[CorrectionOut] = Field(default_factory=list)
    total: int
    page: int
    page_size: int
