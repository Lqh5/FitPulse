"""
Demo-data seeding and exercise-catalog synchronisation.

The exercise catalog is derived from ``FitPulse-KnowledgeBase/manifest.json``
(the same source used by the RAG initialisation script), so the API returns the
same 12 bodyweight exercises that the knowledge team authored.
"""
from __future__ import annotations

import json
import logging
import os
import re
from pathlib import Path
from typing import Any

from sqlalchemy.orm import Session

from app.models.models import Exercise, User

logger = logging.getLogger(__name__)

# The frontend has no login flow yet (see CONTRACT.md §4), so every request is
# served as this demo user unless an ``X-User-Id`` header overrides it.
DEMO_USER_ID = "00000000-0000-0000-0000-000000000001"

DIFFICULTY_MAP = {
    "入门": "beginner",
    "初级": "beginner",
    "beginner": "beginner",
    "进阶": "intermediate",
    "中级": "intermediate",
    "intermediate": "intermediate",
    "高级": "advanced",
    "advanced": "advanced",
}


def knowledge_base_dir() -> Path | None:
    """Locate the knowledge-base directory on the host or inside Docker."""
    env = os.environ.get("KNOWLEDGE_BASE_PATH", "").strip()
    here = Path(__file__).resolve()
    candidates = []
    if env:
        candidates.append(Path(env))
    candidates.extend(
        [
            here.parents[3] / "FitPulse-KnowledgeBase",  # <repo>/backend/app/models
            Path("/app/KnowledgeBase"),  # docker-compose volume mount
            Path("/app/FitPulse-KnowledgeBase"),
        ]
    )
    for candidate in candidates:
        if candidate.is_dir() and (candidate / "manifest.json").exists():
            return candidate
    logger.warning("Knowledge base not found, exercise catalog will be empty")
    return None


def _first_int(value: str, default: int) -> int:
    numbers = re.findall(r"\d+", str(value))
    return int(numbers[0]) if numbers else default


def _clean_markdown(text: str, limit: int) -> str:
    text = re.sub(r"!\[[^\]]*\]\([^)]*\)", "", text)  # images
    text = re.sub(r"\[([^\]]+)\]\([^)]*\)", r"\1", text)  # links
    text = re.sub(r"[*_`>]", "", text)
    text = re.sub(r"\n{2,}", "\n", text)
    text = re.sub(r"[ \t]+", " ", text).strip()
    return text[:limit]


def _section(body: str, heading: str) -> str:
    """Return the content under a level-2 heading such as ``## 呼吸``."""
    pattern = rf"^##\s*{re.escape(heading)}\s*$(.*?)(?=^##\s|\Z)"
    match = re.search(pattern, body, re.MULTILINE | re.DOTALL)
    return _clean_markdown(match.group(1), 3000) if match else ""


def _parse_entry_details(kb_dir: Path, entry: dict[str, Any]) -> dict[str, str]:
    rel_path = entry.get("file")
    if not rel_path:
        return {}
    md_path = kb_dir / rel_path
    if not md_path.exists():
        return {}
    text = md_path.read_text(encoding="utf-8")
    body = re.sub(r"^---\s*\n.*?\n---\s*\n", "", text, count=1, flags=re.DOTALL)
    summary = _section(body, "一句话要点") or ""
    return {
        "description": summary,
        "form_cues": _section(body, "标准动作"),
        "breathing": _section(body, "呼吸")[:800],
        "common_errors": _section(body, "常见错误") or _section(body, "常见错误与纠正"),
    }


def load_catalog() -> list[dict[str, Any]]:
    """Load and normalise the exercise manifest into plan-friendly dicts."""
    kb_dir = knowledge_base_dir()
    if kb_dir is None:
        return []

    try:
        manifest = json.loads((kb_dir / "manifest.json").read_text(encoding="utf-8"))
    except (OSError, json.JSONDecodeError) as exc:
        logger.warning("Failed to read knowledge manifest: %s", exc)
        return []

    catalog: list[dict[str, Any]] = []
    for entry in manifest.get("entries", []):
        try:
            details = _parse_entry_details(kb_dir, entry)
            image = entry.get("image") or ""
            catalog.append(
                {
                    "id": entry["id"],
                    "name": entry["name"],
                    "movement_pattern": entry.get("movement_pattern", ""),
                    "category": entry.get("category", ""),
                    "difficulty": DIFFICULTY_MAP.get(
                        entry.get("difficulty", ""), "beginner"
                    ),
                    "equipment": entry.get("equipment") or ["无"],
                    "target_muscles": entry.get("primary_muscles") or [],
                    "sets": int(entry.get("default_sets", 3)),
                    "reps": _first_int(entry.get("default_reps", ""), 12),
                    "rest_seconds": int(entry.get("default_rest_seconds", 60)),
                    "image_url": f"/api/static/knowledge/{image}" if image else "",
                    "tags": list(
                        dict.fromkeys(
                            tag
                            for tag in (
                                [entry.get("category", ""), entry.get("movement_pattern", "")]
                                + list(entry.get("aliases") or [])
                            )
                            if tag
                        )
                    ),
                    **details,
                }
            )
        except (KeyError, TypeError, ValueError) as exc:
            logger.warning("Skipping malformed manifest entry %s: %s", entry.get("id"), exc)
    return catalog


def sync_exercises(db: Session, catalog: list[dict[str, Any]] | None = None) -> int:
    """Insert or update exercise rows from the manifest (idempotent)."""
    catalog = catalog if catalog is not None else load_catalog()
    for item in catalog:
        exercise = db.get(Exercise, item["id"])
        if exercise is None:
            exercise = Exercise(id=item["id"], name=item["name"], module="standard_action")
            db.add(exercise)
        exercise.name = item["name"]
        exercise.module = "standard_action"
        exercise.target_muscles = item["target_muscles"]
        exercise.difficulty = item["difficulty"]
        exercise.equipment_needed = item["equipment"]
        exercise.description = item.get("description", "")
        exercise.form_cues = item.get("form_cues", "")
        exercise.breathing = item.get("breathing", "")
        exercise.common_errors = item.get("common_errors", "")
        exercise.image_urls = [item["image_url"]] if item.get("image_url") else []
        exercise.tags = item["tags"]
        exercise.video_url = ""
    db.commit()
    return len(catalog)


def ensure_demo_user(db: Session) -> User:
    """Create the demo user used until authentication (#8) is wired up."""
    user = db.get(User, DEMO_USER_ID)
    if user is None:
        user = User(
            id=DEMO_USER_ID,
            nickname="Fitness Newbie",
            avatar_url="",
            level="beginner",
            goal="stay_fit",
            equipment=[],
            weekly_days=3,
        )
        db.add(user)
        db.commit()
    return user


def seed_demo_data(db: Session) -> None:
    """Seed the demo user and sync the exercise catalog."""
    ensure_demo_user(db)
    count = sync_exercises(db)
    logger.info("Seeded %d exercises from knowledge base", count)
