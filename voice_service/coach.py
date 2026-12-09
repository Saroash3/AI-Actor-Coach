"""AI Coach endpoint for the voice service.

The website (Next.js) checks the login, applies the input limits and rate limit,
reads the actor's session data and stores the chat. It then calls this endpoint,
which runs the Gemini part in this order:
    input limits -> topic gate -> coach reply -> output check
"""
from __future__ import annotations

import logging
from typing import Callable, Literal

from fastapi import APIRouter, Depends, HTTPException
from pydantic import BaseModel, Field

import llm_client
from coach_prompts import COACH_SYSTEM_PROMPT, OFF_TOPIC_REPLY

log = logging.getLogger("coach")

MAX_MESSAGE_CHARS = 1000
MAX_HISTORY_MESSAGES = 20  # about 10 turns


class Turn(BaseModel):
    role: Literal["user", "assistant"]
    content: str = Field(max_length=4000)


class ChatRequest(BaseModel):
    message: str
    history: list[Turn] = Field(default_factory=list)
    context: dict = Field(default_factory=dict)


class ChatResponse(BaseModel):
    reply: str
    onTopic: bool
    passedCheck: bool


def build_router(require_key: Callable) -> APIRouter:
    router = APIRouter(prefix="/coach", tags=["coach"], dependencies=[Depends(require_key)])

    @router.post("/chat", response_model=ChatResponse)
    def chat(req: ChatRequest) -> ChatResponse:
        message = req.message.strip()
        if not message:
            raise HTTPException(400, "Message is empty.")
        if len(message) > MAX_MESSAGE_CHARS:
            raise HTTPException(400, f"Message is too long (max {MAX_MESSAGE_CHARS} characters).")

        history = [t.model_dump() for t in req.history][-MAX_HISTORY_MESSAGES:]

        # Topic gate (lenient): only an explicit OFF redirects
        try:
            on_topic = llm_client.classify_topic(message, history)
        except llm_client.LLMError as e:
            log.warning("classifier failed: %s", e.kind)
            raise HTTPException(503, e.user_message)
        if not on_topic:
            return ChatResponse(reply=OFF_TOPIC_REPLY, onTopic=False, passedCheck=True)

        try:
            reply = llm_client.generate_coach_reply(COACH_SYSTEM_PROMPT, req.context, history, message)
        except llm_client.LLMError as e:
            log.warning("coach call failed: %s", e.kind)
            raise HTTPException(503, e.user_message)

        # Output check (lenient verdict): block on an explicit FAIL, or if the check itself errors
        try:
            passed = llm_client.check_reply(message, reply)
        except llm_client.LLMError as e:
            log.warning("output check failed: %s", e.kind)
            passed = False
        if not passed:
            return ChatResponse(reply=OFF_TOPIC_REPLY, onTopic=True, passedCheck=False)

        return ChatResponse(reply=reply, onTopic=True, passedCheck=True)

    return router
