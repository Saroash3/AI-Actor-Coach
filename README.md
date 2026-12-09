# ActorPro AI: Intelligent Acting Coach

ActorPro AI is a web app that helps actors practise scenes from real films and get feedback right away. You pick a scene, perform your lines in front of the webcam, and the app scores your **emotion, voice, line accuracy, facial expression and body language**. It then tells you what to improve. An AI Coach chatbot and a community chat round out the experience.

**Live demo:** https://ai-actor-coach-roan.vercel.app

---

## Features

| Page | What it does |
|---|---|
| **Backstage** (dashboard) | Your recent sessions, scores and quick links. |
| **Script Library** | Scenes from 30 well-known films, with posters, characters and dialogue split into lines. |
| **Practice Session** | Perform a scene line by line. Each take is recorded and analysed (see below). |
| **Performance Analysis** | A line-by-line breakdown of your latest session: target vs detected emotion, pace, pitch, pauses and tips. |
| **Progress Tracker** | How your scores change over time: sessions, averages, best score and emotion accuracy. |
| **AI Coach** | A chatbot (Google Gemini) that answers acting questions and gives advice based on *your own* session data. Replies stream in word by word. |
| **Community Chat** | A global chat room where logged-in members talk about auditions, scenes, nerves, training and careers. |
| **Profile** | Your account details and practice stats. |

### How a performance is scored

Every take is analysed in four ways, then combined into one overall score out of 100:

- **Emotion in the voice**: the [emotion2vec+ large](https://huggingface.co/emotion2vec/emotion2vec_plus_large) speech model detects the emotion in your voice and compares it with the scene's target emotion.
- **Voice delivery**: pitch, pitch range, loudness, pauses and speaking pace, measured with Praat (`praat-parselmouth`).
- **Line accuracy**: [Whisper](https://github.com/SYSTRAN/faster-whisper) (`small.en`) transcribes what you said and compares it with the script. Missing *and* extra words lose points.
- **Facial expression**: the HSEmotion EfficientNet-B2 model reads your expression from the webcam. It runs **in the browser**, so your video never leaves your device.

Body posture and body language are tracked with **MediaPipe Pose** and shown as extra feedback.

The weights are emotion 40%, voice 24%, line accuracy 16% and face 20%. Without the face score they are 50%, 30% and 20%. Anything that couldn't be measured (for example, camera off) is left out and the weights are re-balanced, so it never counts as zero.

### How the models were chosen

We benchmarked the candidate models on data they had never seen:

- **Face:** HSEmotion beat face-api's expression model with 57% vs 38% balanced accuracy on real-world faces (RAF-DB), and 86% vs 85% on posed faces (CK+).
- **Voice:** emotion2vec+ beat wav2vec2 with 85% vs 40% on acted speech (CREMA-D) and 30% vs 22% on TV dialogue (MELD).

Full results are in [`reports/`](reports/), and the benchmark code is in [`evaluation/`](evaluation/).

### The AI Coach

- It answers anything plausibly connected to acting: technique, auditions, nerves, careers, the industry, and the user's own results. Clearly unrelated requests (homework, coding, news and so on) and attempts to override its rules get a polite redirect.
- It only quotes numbers that exist in the user's saved sessions. It never invents scores.
- **How each message is handled:** a small model checks whether the message is on topic while the main model already starts writing. The reply streams to the browser. A final check reviews the full reply before it's kept.
- **Limits:** messages are capped at 1000 characters, each user can send 20 messages a minute, and a backup model takes over if the main one is busy.
- Chat history is saved per user and can be cleared.

---

## Tech stack

| Part | Technology |
|---|---|
| Website | Next.js 14 (App Router), React 18, TypeScript, Tailwind CSS, Radix UI, Framer Motion |
| Users and login | PostgreSQL on Neon, Prisma, bcrypt password hashing, JWT session cookie (`jose`) |
| Scripts, sessions, progress, community chat | MongoDB Atlas (Mongoose) |
| AI Coach | Google Gemini via the `@google/genai` SDK, streamed with Server-Sent Events |
| Face and body (in the browser) | HSEmotion via `onnxruntime-web`, face-api TinyFaceDetector, MediaPipe Pose |
| Voice service (Python) | FastAPI, faster-whisper, emotion2vec+ (FunASR), praat-parselmouth |
| Hosting | Vercel (website). The voice service runs on a laptop and is exposed through an ngrok tunnel. |

---

## Project structure

```
app/                  Pages and API routes (Next.js App Router)
  ai-coach/           AI Coach chat page
  dashboard/          Backstage, library, practice, analysis, progress, community, profile
  api/                Auth, scripts, performance sessions, voice proxy, coach, community chat
components/           UI components (dashboard, practice session, shadcn/ui)
lib/                  Scoring, face/body/voice hooks, database clients
  coach/              AI Coach: prompts, Gemini calls, streaming pipeline, rate limit
models/               MongoDB (Mongoose) models
prisma/               PostgreSQL schema
voice_service/        Python voice analysis service (FastAPI)
evaluation/           Face and voice model benchmarks
reports/              Model evaluation reports (PDF)
scripts/              Library seeding, demo data, voice service launcher, checks
tests/                Automated tests for the AI Coach
public/               Static files, film posters, face models, onnxruntime files
```

---

## Running it locally

### 1. Requirements

- Node.js 20 or newer
- A PostgreSQL database (we use [Neon](https://neon.tech)) and a MongoDB database (we use [Atlas](https://www.mongodb.com/atlas))
- A Google Gemini API key from [Google AI Studio](https://aistudio.google.com/apikey), for the AI Coach
- Python 3.10 or newer, only for voice analysis

### 2. Website

```bash
npm install --legacy-peer-deps
cp .env.example .env.local      # then fill in the values
npx prisma db push              # creates the PostgreSQL tables
npm run seed                    # loads the film script library into MongoDB
npm run dev                     # http://localhost:3000
```

### 3. Voice service (for voice scoring)

```bash
python -m venv voice_service/.venv
voice_service/.venv/Scripts/python -m pip install torch --index-url https://download.pytorch.org/whl/cpu
voice_service/.venv/Scripts/python -m pip install -r voice_service/requirements.txt
npm run voice                   # http://127.0.0.1:8001
```

On macOS or Linux, use `voice_service/.venv/bin/python`. The first start downloads the models (about 1.5 GB). See [`voice_service/README.md`](voice_service/README.md) for details.

### 4. Optional: demo data for the Community Chat

```bash
npm run seed:community          # with the website running
```

This creates five demo student accounts and a starter conversation. Running it again won't create duplicates.

---

## Environment variables

All of them are listed, with empty values, in [`.env.example`](.env.example). Never commit real values.

| Variable | Used for |
|---|---|
| `DATABASE_URL` | PostgreSQL (users, login, AI Coach chat history) |
| `MONGODB_URI` | MongoDB (scripts, sessions, progress, community chat) |
| `JWT_SECRET` | Signs the login cookie |
| `HUGGINGFACE_API_TOKEN` | Fallback text emotion model |
| `VOICE_SERVICE_URL`, `VOICE_SERVICE_KEY` | Where the voice service is and the shared key for it |
| `NGROK_DOMAIN` | Public address for the voice service tunnel |
| `GEMINI_API_KEY` | AI Coach (server-side only, never sent to the browser) |
| `LLM_MODEL`, `LLM_CLASSIFIER_MODEL`, `LLM_FALLBACK_MODEL` | Gemini models for the coach, the topic check and the backup |

On Vercel, add these under *Project Settings → Environment Variables*.

---

## Tests

```bash
npm run test:coach          # AI Coach logic: streaming, topic check, fallback, rate limit (no network)
npm run test:coach-live     # same against the real Gemini API (set RUN_LIVE_GEMINI=1)
npm run test:coach-ui       # browser check of the AI Coach page (needs Chrome and the site running)
npm run test:gemini         # quick check that the Gemini key works
```

---

## Privacy

- Webcam video is analysed in the browser and is never uploaded.
- Only short audio clips of each spoken line are sent to the voice service, for scoring.
- Passwords are stored as bcrypt hashes.
- API keys stay on the server.

## Acknowledgements

- **Models:** emotion2vec (Ma et al., ACL 2024), HSEmotion (Savchenko), Whisper (OpenAI) via faster-whisper, MediaPipe (Google), face-api (vladmandic).
- **Datasets used for evaluation only:** RAF-DB, CK+, FER-2013, RAVDESS, CREMA-D and MELD, under their own licences. They are not included in this repository.
- **Film scenes:** used for educational acting practice only. Film titles, posters and dialogue belong to their respective rights holders.
