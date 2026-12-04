"""
Correction Routes — photo upload and posture analysis.

Issue #7 (徐心铭) + #9 (林祺皓).

The route owns validation, storage, persistence and history.  Analysis is
delegated to the agent tool ``correct_posture`` (#9); until that tool is wired
to Claude Vision the route falls back to a rule-based demo report so the
endpoint stays usable end-to-end.

Photos are written to ``backend/uploads`` and served from ``/uploads``; the
MinIO switch lives behind the same helper, so deployment can switch without
changing the API contract.
"""
from __future__ import annotations

import json
import logging
from pathlib import Path
from typing import Any
from uuid import uuid4

from fastapi import APIRouter, Depends, File, Form, HTTPException, Query, UploadFile
from sqlalchemy.orm import Session

from app.models.database import get_db
from app.models.models import CorrectionIssue, PostureCorrection, User
from app.models.schemas import CorrectionHistoryOut, CorrectionOut
from app.routes.utils import correction_to_dict, current_user

logger = logging.getLogger(__name__)
router = APIRouter()

MAX_UPLOAD_BYTES = 10 * 1024 * 1024
ALLOWED_SUFFIXES = {".jpg", ".jpeg", ".png", ".webp"}
UPLOAD_DIR = Path(__file__).resolve().parents[2] / "uploads"

PAIN_KEYWORDS = ("疼", "痛", "酸", "受伤", "拉伤", "不适", "不舒服", "麻木", "弹响", "肿")
ISSUE_RULES = (
    (("塌腰", "腰酸", "腰"), "腰部", "疑似塌腰 / 核心未收紧", "收紧腹部与臀部，保持头—背—髋一条直线。"),
    (("膝内扣", "膝盖内", "内扣", "膝盖"), "膝盖", "疑似膝内扣 / 膝盖未对齐脚尖", "膝盖沿脚尖方向移动，避免向内夹。"),
    (("耸肩", "肩"), "肩部", "疑似耸肩 / 肩胛未下沉", "下沉肩胛，避免斜方肌代偿。"),
    (("手肘", "肘"), "手肘", "疑似手肘外展过大", "手肘与躯干夹角控制在约 45°。"),
)


def _infer_exercise(text: str) -> str:
    for name in ("深蹲", "俯卧撑", "平板支撑", "臀桥", "弓步", "卷腹", "划船", "硬拉", "推举"):
        if name in text:
            return name
    return ""


def _save_upload(upload: UploadFile, data: bytes) -> str:
    suffix = Path(upload.filename or "").suffix.lower()
    if suffix not in ALLOWED_SUFFIXES:
        suffix = ".jpg"
    UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
    filename = f"{uuid4().hex}{suffix}"
    (UPLOAD_DIR / filename).write_bytes(data)
    # TODO(#1/#6): switch to MinIO once bucket policy is configured; the URL
    # returned here is what the API contract exposes either way.
    return f"/api/uploads/{filename}"


def _try_agent_tool(photo_url: str, exercise_name: str) -> dict[str, Any] | None:
    """Invoke #9's correct_posture tool and parse a structured result if any."""
    try:
        from app.tools.tools import correct_posture

        result = correct_posture.invoke(
            {"photo_url": photo_url, "exercise_name": exercise_name or None}
        )
    except Exception as exc:  # tool not implemented / langchain unavailable
        logger.debug("correct_posture tool unavailable: %s", exc)
        return None

    if isinstance(result, dict):
        return result
    if isinstance(result, str):
        try:
            parsed = json.loads(result)
        except (TypeError, json.JSONDecodeError):
            return None
        return parsed if isinstance(parsed, dict) else None
    return None


def _demo_analysis(description: str, exercise_name: str) -> dict[str, Any]:
    """Rule-based fallback so the endpoint works before Claude Vision lands."""
    text = f"{description} {exercise_name}"
    issues = [
        {"body_part": body_part, "severity": "moderate", "problem": problem, "correction": fix}
        for keywords, body_part, problem, fix in ISSUE_RULES
        if any(keyword in text for keyword in keywords)
    ]
    if not issues:
        overall = "已收到动作照片。未从文字描述中识别出明确风险点，建议按标准动作要领逐项自查。"
    else:
        overall = "已收到动作照片，并根据你的描述给出初步自查建议；完整视觉分析将在 AI 视觉模块接入后自动生成。"
    safety_note = ""
    if any(keyword in text for keyword in PAIN_KEYWORDS):
        safety_note = "你描述中出现了疼痛/不适信号：请立即停止训练并咨询医生，不要带痛训练。"
    return {
        "overall_assessment": overall,
        "safety_note": safety_note,
        "issues": issues,
        "detected_exercise": exercise_name or _infer_exercise(description),
    }


def _analyze(photo_url: str, description: str, exercise_name: str) -> dict[str, Any]:
    tool_result = _try_agent_tool(photo_url, exercise_name)
    if tool_result and tool_result.get("overall_assessment"):
        return tool_result
    return _demo_analysis(description, exercise_name)


@router.post("/correction", response_model=CorrectionOut)
async def analyze_posture(
    file: UploadFile | None = File(default=None),
    image: UploadFile | None = File(default=None),
    description: str = Form(default=""),
    exercise_name: str = Form(default=""),
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    """上传动作照片 → 生成并保存姿态纠正报告。"""
    upload = file or image
    if upload is None:
        raise HTTPException(status_code=400, detail="请上传动作照片（字段名 file 或 image）")

    content_type = upload.content_type or ""
    if content_type and not content_type.startswith("image/"):
        raise HTTPException(status_code=400, detail="仅支持 JPG/PNG/WebP 图片")

    data = await upload.read()
    if not data:
        raise HTTPException(status_code=400, detail="上传文件为空")
    if len(data) > MAX_UPLOAD_BYTES:
        raise HTTPException(status_code=413, detail="图片大小不能超过 10MB")

    photo_url = _save_upload(upload, data)
    analysis = _analyze(photo_url, description.strip(), exercise_name.strip())

    correction = PostureCorrection(
        user_id=user.id,
        photo_url=photo_url,
        overall_assessment=str(analysis.get("overall_assessment", "")),
        safety_note=str(analysis.get("safety_note") or ""),
    )
    db.add(correction)
    db.flush()

    for issue in analysis.get("issues") or []:
        if not isinstance(issue, dict) or not issue.get("body_part"):
            continue
        severity = issue.get("severity")
        if severity not in ("mild", "moderate", "severe"):
            severity = "moderate"
        db.add(
            CorrectionIssue(
                correction_id=correction.id,
                body_part=str(issue.get("body_part"))[:50],
                severity=severity,
                problem=str(issue.get("problem", "")),
                correction=str(issue.get("correction", "")),
            )
        )

    db.commit()
    db.refresh(correction)
    return correction_to_dict(correction)


@router.get("/correction/history", response_model=CorrectionHistoryOut)
def correction_history(
    page: int = Query(default=1, ge=1),
    size: int = Query(default=10, ge=1, le=50),
    user: User = Depends(current_user),
    db: Session = Depends(get_db),
) -> dict[str, Any]:
    """分页返回当前用户的纠错历史（按时间倒序）。"""
    query = db.query(PostureCorrection).filter(PostureCorrection.user_id == user.id)
    total = query.count()
    rows = (
        query.order_by(PostureCorrection.created_at.desc())
        .offset((page - 1) * size)
        .limit(size)
        .all()
    )
    return {
        "history": [correction_to_dict(row) for row in rows],
        "total": total,
        "page": page,
        "page_size": size,
    }
