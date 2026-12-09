import { NextRequest, NextResponse } from "next/server"
import mongoose from "mongoose"
import { getSession } from "@/lib/session"
import { prisma } from "@/lib/prisma"
import dbConnect from "@/lib/mongodb"
import PerformanceSession from "@/models/PerformanceSession"
import ProgressTracker from "@/models/ProgressTracker"
import { buildCoachContext, type StoredSession, type StoredTracker } from "@/lib/coach/context"
import { checkRateLimit, COLLECTION, type RateLimitCollection } from "@/lib/coach/rate-limit"
import { classifyTopic, checkReply, streamCoachReply, type Turn } from "@/lib/coach/gemini"
import { runCoach } from "@/lib/coach/engine"
import { eventStream, SSE_HEADERS } from "@/lib/coach/sse"

// Gemini is called from here directly (server-side only; GEMINI_API_KEY never reaches the browser).
export const dynamic = "force-dynamic"
export const runtime = "nodejs" // mongoose and prisma need Node
export const maxDuration = 60 // seconds: classifier + streamed reply + output check

const MAX_CHARS = 1000
const HISTORY_MESSAGES = 20 // about 10 turns

function sanitizeHistory(raw: unknown): Turn[] {
  if (!Array.isArray(raw)) return []
  return raw
    .filter((t): t is Turn => !!t && (t.role === "user" || t.role === "assistant") && typeof t.content === "string")
    .map((t) => ({ role: t.role, content: t.content.slice(0, 4000) }))
    .slice(-HISTORY_MESSAGES)
}

async function loadStoredHistory(userId: string): Promise<Turn[] | null> {
  try {
    const rows = await prisma.chatMessage.findMany({
      where: { userId },
      orderBy: { createdAt: "desc" },
      take: HISTORY_MESSAGES,
      select: { role: true, content: true },
    })
    return rows.reverse().map((r) => ({ role: r.role === "assistant" ? "assistant" : "user", content: r.content }))
  } catch (err) {
    console.warn("[coach] chat history unavailable:", (err as Error).message?.slice(0, 120))
    return null
  }
}

async function loadContext(userId: string) {
  const [user, sessions, tracker] = await Promise.all([
    prisma.user.findUnique({ where: { id: userId }, select: { name: true } }).catch(() => null),
    PerformanceSession.find({ studentId: userId }).sort({ createdAt: -1 }).limit(6).lean(),
    ProgressTracker.findOne({ studentId: userId }).lean(),
  ])
  return buildCoachContext(user?.name ?? null, sessions as unknown as StoredSession[], tracker as unknown as StoredTracker | null)
}

async function saveMessages(userId: string, message: string, reply: string) {
  try {
    // explicit timestamps: the reply must sort after the question even when both land in the same millisecond
    const askedAt = new Date()
    await prisma.chatMessage.createMany({
      data: [
        { userId, role: "user", content: message, createdAt: askedAt },
        { userId, role: "assistant", content: reply, createdAt: new Date(askedAt.getTime() + 1) },
      ],
    })
  } catch (err) {
    console.warn("[coach] could not save chat:", (err as Error).message?.slice(0, 120))
  }
}

export async function POST(req: NextRequest) {
  // 1. Auth
  const session = await getSession()
  if (!session?.userId) {
    return NextResponse.json({ error: "Please log in to use the AI Coach." }, { status: 401 })
  }
  const userId = String(session.userId)

  // 2. Input limits
  let body: { message?: unknown; history?: unknown }
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 })
  }
  const message = typeof body.message === "string" ? body.message.trim() : ""
  if (!message) return NextResponse.json({ error: "Please type a message." }, { status: 400 })
  if (message.length > MAX_CHARS) {
    return NextResponse.json({ error: `Messages can be at most ${MAX_CHARS} characters.` }, { status: 400 })
  }

  try {
    await dbConnect()
  } catch (err) {
    console.error("[coach] database connection failed:", err)
    return NextResponse.json({ error: "Couldn't load your session data. Please try again." }, { status: 503 })
  }

  // 3-4. Rate limit, stored history and the read-only session data are independent: fetch them together.
  // The rate limit is still checked before any Gemini call.
  const collection = mongoose.connection.db!.collection(COLLECTION) as unknown as RateLimitCollection
  const [limit, storedHistory, context] = await Promise.all([
    checkRateLimit(collection, userId).catch((err) => {
      console.warn("[coach] rate limit check failed, allowing:", (err as Error).message?.slice(0, 120))
      return { ok: true, retryAfterSec: 0 }
    }),
    loadStoredHistory(userId),
    loadContext(userId).catch((err) => {
      console.error("[coach] context failed:", err)
      return null
    }),
  ])
  if (!limit.ok) {
    return NextResponse.json(
      { error: `You're sending messages too fast. Try again in ${limit.retryAfterSec} seconds.` },
      { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } },
    )
  }
  if (!context) {
    return NextResponse.json({ error: "Couldn't load your session data. Please try again." }, { status: 503 })
  }
  // Stored history is the source of truth; the client's copy is only a fallback
  const history = storedHistory ?? sanitizeHistory(body.history)

  // 5. Topic gate + streamed coach reply + output check, sent as Server-Sent Events
  const abort = new AbortController()
  req.signal?.addEventListener("abort", () => abort.abort())
  const events = runCoach({
    message,
    history,
    context,
    signal: abort.signal,
    llm: { classifyTopic, streamCoachReply, checkReply },
  })

  // 6. Save both messages once the stream ends (also after an error or an early disconnect)
  const body$ = eventStream(events, {
    onFinish: (finalText) => (finalText.trim() ? saveMessages(userId, message, finalText) : undefined),
    onCancel: () => abort.abort(),
  })
  return new Response(body$, { headers: SSE_HEADERS })
}
