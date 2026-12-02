"""
Chat Routes — AI Coach conversation (SSE streaming)
Issue #7 (徐心铭) + #16 (林祺皓)

The route only validates the transport payload and serializes events; all
orchestration lives in ``app.services.agent``.
"""
from __future__ import annotations

import json
import uuid

from fastapi import APIRouter
from pydantic import BaseModel, Field
from sse_starlette.sse import EventSourceResponse

from app.services.agent import agent

router = APIRouter()


class ChatMessageRequest(BaseModel):
    message: str = Field(min_length=1, max_length=4000)
    session_id: str | None = None
    user_id: str | None = None
    images: list[str] = Field(default_factory=list)
    confirm: bool = False


@router.post("/chat")
async def chat(payload: ChatMessageRequest):
    """
    AI 对话接口（SSE 流式返回）

    Request: { "message": "...", "session_id": "uuid", "images": ["url"] }
    Response: text/event-stream, each ``data:`` line is a JSON event
    (thinking / tool_call / tool_result / text / card / error / done).
    """
    session_id = payload.session_id or f"sess_{uuid.uuid4().hex[:12]}"
    user_id = payload.user_id or "anonymous"

    async def event_stream():
        async for event in agent.process_message(
            payload.message,
            session_id,
            images=payload.images,
            user_id=user_id,
            confirm=payload.confirm,
        ):
            yield {"data": json.dumps(event, ensure_ascii=False)}

    return EventSourceResponse(event_stream(), ping=15)
