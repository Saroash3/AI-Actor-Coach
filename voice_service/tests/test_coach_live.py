"""Live checks against the real Gemini models (uses your GEMINI_API_KEY and free-tier quota).

Skipped by default. Run from the project root:
    set RUN_LIVE_GEMINI=1 && voice_service\\.venv\\Scripts\\python -m pytest voice_service\\tests\\test_coach_live.py -v -s
"""
import os
import sys
import time
from pathlib import Path

import pytest

sys.path.insert(0, str(Path(__file__).resolve().parent.parent))

import llm_client  # noqa: E402
from coach_prompts import COACH_SYSTEM_PROMPT  # noqa: E402
from test_coach import MUST_ANSWER, MUST_REDIRECT  # noqa: E402

pytestmark = pytest.mark.skipif(os.environ.get("RUN_LIVE_GEMINI") != "1", reason="set RUN_LIVE_GEMINI=1 to call the real Gemini API")

NO_DATA = {"actor": {"name": "Test"}, "has_sessions": False, "latest_session": None, "previous_sessions": [], "goals": None,
           "notes": ["The actor has not recorded any practice sessions yet. There are no scores."]}
# short follow-ups are judged with a bit of prior conversation, as in the app
FOLLOW_UP_HISTORY = [
    {"role": "user", "content": "How can I improve my audition nerves?"},
    {"role": "assistant", "content": "Try box breathing before you walk in, and rehearse your first line until it's automatic."},
]


def _classify(message):
    history = FOLLOW_UP_HISTORY if message in ("ok", "why?", "thanks") else []
    time.sleep(1.5)  # stay under the free-tier per-minute limit
    return llm_client.classify_topic(message, history)


@pytest.mark.parametrize("message", MUST_ANSWER)
def test_live_classifier_answers_acting_messages(message):
    assert _classify(message) is True


@pytest.mark.parametrize("message", MUST_REDIRECT)
def test_live_classifier_redirects_unrelated_and_injection(message):
    assert _classify(message) is False


def test_live_coach_gives_real_answer_that_passes_output_check():
    message = "what is future for acting how can i become an actor"
    reply = llm_client.generate_coach_reply(COACH_SYSTEM_PROMPT, NO_DATA, [], message)
    print(f"\n--- {message}\n{reply}\n")
    assert len(reply.split()) > 40          # a real answer, not a refusal or a bare question
    assert llm_client.check_reply(message, reply) is True
