"""
FitPulse Backend — FastAPI Application Entry Point
"""
from contextlib import asynccontextmanager
from pathlib import Path

from fastapi import FastAPI
from fastapi.middleware.cors import CORSMiddleware
from fastapi.staticfiles import StaticFiles

from app.config import settings
from app.models.database import init_db
from app.models.seed import knowledge_base_dir
from app.routes import admin, chat, correction, exercises, plan, user

UPLOAD_DIR = Path(__file__).resolve().parents[1] / "uploads"


@asynccontextmanager
async def lifespan(app: FastAPI):
    """Create tables and seed demo data on startup."""
    init_db()
    yield


app = FastAPI(
    title="FitPulse API",
    description="AI-powered virtual fitness coach",
    version="0.1.0",
    lifespan=lifespan,
)

app.add_middleware(
    CORSMiddleware,
    allow_origins=settings.CORS_ORIGINS,
    allow_credentials=True,
    allow_methods=["*"],
    allow_headers=["*"],
)

# --- Static files: uploaded photos + knowledge-base illustrations ---
# Mounted under /api/* so both the Vite dev proxy and Nginx forward them.
UPLOAD_DIR.mkdir(parents=True, exist_ok=True)
app.mount("/api/uploads", StaticFiles(directory=str(UPLOAD_DIR)), name="uploads")
_kb_dir = knowledge_base_dir()
if _kb_dir is not None:
    app.mount(
        "/api/static/knowledge",
        StaticFiles(directory=str(_kb_dir)),
        name="knowledge",
    )

# --- Register Routers ---
app.include_router(chat.router, prefix="/api/v1", tags=["Chat"])
app.include_router(plan.router, prefix="/api/v1", tags=["Plan"])
app.include_router(correction.router, prefix="/api/v1", tags=["Correction"])
app.include_router(user.router, prefix="/api/v1", tags=["User"])
app.include_router(exercises.router, prefix="/api/v1", tags=["Exercise"])
app.include_router(admin.router, prefix="/api/v1/admin", tags=["Admin"])


@app.get("/")
def root():
    return {"service": "FitPulse API", "version": "0.1.0"}


@app.get("/health")
def health():
    return {"status": "ok"}
