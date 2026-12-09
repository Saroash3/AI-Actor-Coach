import { NextRequest, NextResponse } from "next/server"
import mongoose from "mongoose"
import { getSession } from "@/lib/session"
import { prisma } from "@/lib/prisma"
import dbConnect from "@/lib/mongodb"
import CommunityMessage from "@/models/CommunityMessage"
import { checkRateLimit, type RateLimitCollection } from "@/lib/coach/rate-limit"

// Global Community Chat for logged-in users. The page polls GET ?after=<ISO time> every few
// seconds for new messages (works on serverless hosting, no websocket server needed).
export const dynamic = "force-dynamic"
export const runtime = "nodejs"

const MAX_CHARS = 500
const PAGE_SIZE = 60
const SEND_LIMIT_PER_MINUTE = 10

type Row = { _id: unknown; userId: string; authorName: string; authorRole: string; text: string; createdAt: Date }
const toJson = (m: Row) => ({
  id: String(m._id),
  userId: m.userId,
  authorName: m.authorName,
  authorRole: m.authorRole,
  text: m.text,
  createdAt: m.createdAt,
})

export async function GET(req: NextRequest) {
  const session = await getSession()
  if (!session?.userId) return NextResponse.json({ error: "Please log in to join the Community Chat." }, { status: 401 })

  try {
    await dbConnect()
    const afterParam = req.nextUrl.searchParams.get("after")
    const beforeParam = req.nextUrl.searchParams.get("before")
    const after = afterParam ? new Date(afterParam) : null
    const before = beforeParam ? new Date(beforeParam) : null

    let rows: Row[]
    if (after && !isNaN(after.getTime())) {
      // new messages since the last poll, oldest first ($gte + client de-dup by id, so same-millisecond messages are never missed)
      rows = await CommunityMessage.find({ createdAt: { $gte: after } }).sort({ createdAt: 1 }).limit(PAGE_SIZE).lean<Row[]>()
    } else {
      // latest page (or the page before `before`), returned oldest first
      const filter = before && !isNaN(before.getTime()) ? { createdAt: { $lt: before } } : {}
      rows = (await CommunityMessage.find(filter).sort({ createdAt: -1 }).limit(PAGE_SIZE).lean<Row[]>()).reverse()
    }
    return NextResponse.json({ messages: rows.map(toJson), me: String(session.userId), hasMore: !after && rows.length === PAGE_SIZE })
  } catch (err) {
    console.error("[community] load failed:", err)
    return NextResponse.json({ error: "Couldn't load the chat. Please try again." }, { status: 503 })
  }
}

export async function POST(req: NextRequest) {
  const session = await getSession()
  if (!session?.userId) return NextResponse.json({ error: "Please log in to join the Community Chat." }, { status: 401 })
  const userId = String(session.userId)

  let body: { text?: unknown }
  try {
    body = await req.json()
  } catch {
    return NextResponse.json({ error: "Invalid request." }, { status: 400 })
  }
  const text = typeof body.text === "string" ? body.text.trim() : ""
  if (!text) return NextResponse.json({ error: "Please type a message." }, { status: 400 })
  if (text.length > MAX_CHARS) return NextResponse.json({ error: `Messages can be at most ${MAX_CHARS} characters.` }, { status: 400 })

  try {
    await dbConnect()
    const collection = mongoose.connection.db!.collection("community_rate_limits") as unknown as RateLimitCollection
    const limit = await checkRateLimit(collection, userId, SEND_LIMIT_PER_MINUTE).catch(() => ({ ok: true, retryAfterSec: 0 }))
    if (!limit.ok) {
      return NextResponse.json(
        { error: `You're sending messages too fast. Try again in ${limit.retryAfterSec} seconds.` },
        { status: 429, headers: { "Retry-After": String(limit.retryAfterSec) } },
      )
    }

    const user = await prisma.user.findUnique({ where: { id: userId }, select: { name: true, role: true } })
    if (!user) return NextResponse.json({ error: "Please log in again." }, { status: 401 })

    const doc = await CommunityMessage.create({ userId, authorName: user.name, authorRole: user.role, text })
    return NextResponse.json({ message: toJson(doc.toObject() as Row) }, { status: 201 })
  } catch (err) {
    console.error("[community] send failed:", err)
    return NextResponse.json({ error: "Couldn't send your message. Please try again." }, { status: 503 })
  }
}
