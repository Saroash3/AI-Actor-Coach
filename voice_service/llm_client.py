"""All Gemini calls for the AI Coach live here, so the provider can be swapped in one place.

Uses the official google-genai SDK (`from google import genai`).
Settings come from the environment or the project's .env.local:
    GEMINI_API_KEY        required, never sent to the browser
    LLM_MODEL             coach model                    (default gemini-3.5-flash)
    LLM_CLASSIFIER_MODEL  topic filter and output check  (default gemini-3.5-flash-lite)
    LLM_FALLBACK_MODEL    used when a model is overloaded or rate limited (default gemini-3.1-flash-lite)
"""
from __future__ import annotations

import json
import os
from pathlib import Path
from typing import Iterable

from coach_prompts import (
    CLASSIFIER_SYSTEM_PROMPT,
    CONTEXT_PREAMBLE,
    OUTPUT_CHECK_SYSTEM_PROMPT,
)

ENV_FILE = Path(__file__).resolve().parent.parent / ".env.local"
FILTER_TIMEOUT_MS = 10_000  # topic filter / output check, per attempt
COACH_TIMEOUT_MS = 25_000   # coach reply, per attempt


def _setting(name: str, default: str = "") -> str:
    value = os.environ.get(name, "")
    if not value and ENV_FILE.exists():
        for line in ENV_FILE.read_text(encoding="utf-8").splitlines():
            key, _, val = line.partition("=")
            if key.strip() == name:
                value = val.strip().strip("\"'")
    return value or default


class LLMError(Exception):
    """A provider failure with a message that is safe to show the user."""

    def __init__(self, kind: str, user_message: str):
        super().__init__(f"{kind}: {user_message}")
        self.kind = kind
        self.user_message = user_message


_client = None


def _get_client():
    global _client
    if _client is None:
        key = _setting("GEMINI_API_KEY")
        if not key:
            raise LLMError("config", "The AI Coach is not configured yet (missing GEMINI_API_KEY).")
        from google import genai

        _client = genai.Client(api_key=key)
    return _client


def _models() -> tuple[str, str, str]:
    return (
        _setting("LLM_MODEL", "gemini-3.5-flash"),
        _setting("LLM_CLASSIFIER_MODEL", "gemini-3.5-flash-lite"),
        _setting("LLM_FALLBACK_MODEL", "gemini-3.1-flash-lite"),
    )


def _to_contents(history: Iterable[dict], message: str | None = None, prefix: list | None = None):
    """Chat history (roles 'user' / 'assistant') -> Gemini contents."""
    from google.genai import types

    contents = list(prefix or [])
    for turn in history:
        text = str(turn.get("content", "")).strip()
        if not text:
            continue
        role = "model" if turn.get("role") == "assistant" else "user"
        contents.append(types.Content(role=role, parts=[types.Part(text=text)]))
    if message is not None:
        contents.append(types.Content(role="user", parts=[types.Part(text=message)]))
    return contents


def _call(model: str, system: str, contents, temperature: float, max_tokens: int, timeout_ms: int = FILTER_TIMEOUT_MS) -> str:
    """Call `model`; if it is overloaded, unreachable or rate limited, try the fallback model once."""
    fallback = _models()[2]
    try:
        return _call_once(model, system, contents, temperature, max_tokens, timeout_ms)
    except LLMError as e:
        # overloaded, unreachable or out of per-minute quota: the fallback has its own quota
        if e.kind not in ("unavailable", "network", "rate_limit") or not fallback or fallback == model:
            raise
        return _call_once(fallback, system, contents, temperature, max_tokens, timeout_ms)


def _call_once(model: str, system: str, contents, temperature: float, max_tokens: int, timeout_ms: int) -> str:
    from google.genai import errors, types

    client = _get_client()
    try:
        resp = client.models.generate_content(
            model=model,
            contents=contents,
            config=types.GenerateContentConfig(
                system_instruction=system,
                temperature=temperature,
                max_output_tokens=max_tokens,
                # one attempt per model; our own fallback handles overload, so latency stays bounded
                http_options=types.HttpOptions(timeout=timeout_ms, retry_options=types.HttpRetryOptions(attempts=1)),
            ),
        )
        return (resp.text or "").strip()
    except errors.ClientError as e:  # 4xx
        code = getattr(e, "code", 0)
        if code == 429:
            raise LLMError("rate_limit", "The AI Coach is busy right now. Please wait a minute and try again.") from e
        if code in (401, 403):
            raise LLMError("invalid_key", "The AI Coach is not configured correctly (API key rejected).") from e
        raise LLMError("client", "The AI Coach couldn't handle that request. Please try again.") from e
    except errors.ServerError as e:  # 5xx, overloaded
        raise LLMError("unavailable", "The AI Coach is temporarily unavailable. Please try again shortly.") from e
    except Exception as e:  # network errors, timeouts
        raise LLMError("network", "Couldn't reach the AI Coach. Check your connection and try again.") from e


def _verdict(answer: str) -> str:
    """'OFF.', ' off ', '**OFF**' -> 'OFF'."""
    return "".join(ch for ch in answer if ch.isalpha()).upper()


def classify_topic(message: str, history: list[dict]) -> bool:
    """False only if the classifier answers OFF; any other answer counts as on-topic (lenient).

    Raises LLMError if the call itself fails, so the caller can ask the user to try again.
    """
    classifier_model = _models()[1]
    recent = history[-6:]
    transcript = "\n".join(f"{t.get('role', 'user')}: {str(t.get('content', ''))[:400]}" for t in recent)
    prompt = (
        (f"Previous messages:\n{transcript}\n\n" if transcript else "")
        + f"Latest user message:\n{message}"
    )
    answer = _call(classifier_model, CLASSIFIER_SYSTEM_PROMPT, prompt, temperature=0, max_tokens=5)
    return _verdict(answer) != "OFF"


def generate_coach_reply(system_prompt: str, context_json: dict, history: list[dict], message: str) -> str:
    """The coach's reply. The actor data goes in its own message, separate from the chat."""
    from google.genai import types

    coach_model = _models()[0]
    data_turns = [
        types.Content(role="user", parts=[types.Part(text=CONTEXT_PREAMBLE + json.dumps(context_json, ensure_ascii=False, default=str))]),
        types.Content(role="model", parts=[types.Part(text="Understood. I will use only this data.")]),
    ]
    reply = _call(
        coach_model, system_prompt, _to_contents(history, message, prefix=data_turns),
        temperature=0.6, max_tokens=3000, timeout_ms=COACH_TIMEOUT_MS,  # room for the model's thinking tokens
    )
    if not reply:
        raise LLMError("empty", "The AI Coach didn't return an answer. Please try again.")
    return reply


def check_reply(message: str, reply: str) -> bool:
    """False only if the checker answers FAIL (lenient). API errors raise LLMError; the route blocks on those."""
    classifier_model = _models()[1]
    prompt = f"User message:\n{message}\n\nCoach reply:\n{reply}"
    answer = _call(classifier_model, OUTPUT_CHECK_SYSTEM_PROMPT, prompt, temperature=0, max_tokens=5)
    return _verdict(answer) != "FAIL"
