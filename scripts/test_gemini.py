"""Quick check that the Gemini key and both AI Coach models work.

Run from the project root:
    voice_service\\.venv\\Scripts\\python scripts\\test_gemini.py            # uses LLM_MODEL / LLM_CLASSIFIER_MODEL
    voice_service\\.venv\\Scripts\\python scripts\\test_gemini.py --list     # list available models
    voice_service\\.venv\\Scripts\\python scripts\\test_gemini.py m1 m2 ...  # try specific models

Reads GEMINI_API_KEY, LLM_MODEL and LLM_CLASSIFIER_MODEL from the environment,
or from the project's .env.local. Never prints the key.
"""
import os
import re
import sys
import time
from pathlib import Path

ROOT = Path(__file__).resolve().parent.parent


def load_env() -> None:
    env_file = ROOT / ".env.local"
    if not env_file.exists():
        return
    for line in env_file.read_text(encoding="utf8").splitlines():
        m = re.match(r"\s*([A-Z0-9_]+)\s*=\s*(.*)", line)
        if m and m.group(1) not in os.environ:
            os.environ[m.group(1)] = m.group(2).strip().strip('"').strip("'")


def main() -> int:
    load_env()
    if not os.environ.get("GEMINI_API_KEY"):
        print("GEMINI_API_KEY is missing. Add this line to .env.local in the project root:")
        print("  GEMINI_API_KEY=your-key-from-https://aistudio.google.com/apikey")
        return 1

    from google import genai
    from google.genai import types

    client = genai.Client(http_options=types.HttpOptions(timeout=30_000))

    if "--list" in sys.argv:
        for m in client.models.list():
            if "generateContent" in (m.supported_actions or []):
                print(m.name)
        return 0

    models = [a for a in sys.argv[1:] if not a.startswith("--")] or [
        os.environ.get("LLM_MODEL", ""),
        os.environ.get("LLM_CLASSIFIER_MODEL", ""),
    ]
    models = [m for m in models if m]
    if not models:
        print("LLM_MODEL / LLM_CLASSIFIER_MODEL are not set in .env.local.")
        return 1

    ok = True
    for model in models:
        start = time.perf_counter()
        try:
            resp = client.models.generate_content(
                model=model,
                contents="hello",
                config=types.GenerateContentConfig(temperature=0, max_output_tokens=60),
            )
            text = (resp.text or "").strip().replace("\n", " ")
            print(f"OK   {model:28s} {time.perf_counter() - start:5.1f}s  {text[:90]}")
        except Exception as e:  # noqa: BLE001 - report every failure plainly
            ok = False
            print(f"FAIL {model:28s} {type(e).__name__}: {str(e)[:160]}")
    return 0 if ok else 2


if __name__ == "__main__":
    sys.exit(main())
