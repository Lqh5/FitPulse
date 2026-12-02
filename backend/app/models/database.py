"""
Database engine and session management.

The connection string comes from ``DATABASE_URL`` (see ``app/config.py``).
MySQL is used in production / docker-compose; SQLite is supported for local
development and tests (``DATABASE_URL=sqlite:///./fitpulse.db``).
"""
from __future__ import annotations

import logging
import time
from typing import Generator

from sqlalchemy import create_engine
from sqlalchemy.engine import Engine
from sqlalchemy.orm import Session, sessionmaker
from sqlalchemy.pool import StaticPool

from app.config import settings
from app.models.models import Base

logger = logging.getLogger(__name__)


def _create_engine() -> Engine:
    url = settings.DATABASE_URL
    kwargs = {"pool_pre_ping": True, "future": True}
    if url.startswith("sqlite"):
        kwargs["connect_args"] = {"check_same_thread": False}
        if ":memory:" in url:
            kwargs["poolclass"] = StaticPool
    return create_engine(url, **kwargs)


engine = _create_engine()
SessionLocal = sessionmaker(
    bind=engine,
    autocommit=False,
    autoflush=False,
    expire_on_commit=False,
)


def get_db() -> Generator[Session, None, None]:
    """FastAPI dependency that yields a database session."""
    db = SessionLocal()
    try:
        yield db
    finally:
        db.close()


def init_db(max_retries: int = 10, delay_seconds: float = 1.0) -> None:
    """
    Create tables and seed demo data.

    Retries for a short while so ``docker compose up`` can tolerate MySQL still
    booting. Raises the last error if the database never becomes available.
    """
    from app.models.seed import seed_demo_data

    last_error: Exception | None = None
    for attempt in range(1, max_retries + 1):
        try:
            Base.metadata.create_all(bind=engine)
            with SessionLocal() as db:
                seed_demo_data(db)
            logger.info("Database initialized (%s)", settings.DATABASE_URL)
            return
        except Exception as exc:  # pragma: no cover - depends on environment
            last_error = exc
            logger.warning(
                "Database init failed (attempt %d/%d): %s",
                attempt,
                max_retries,
                exc,
            )
            time.sleep(delay_seconds)

    raise RuntimeError("数据库初始化失败，请检查 DATABASE_URL / MySQL 服务") from last_error
