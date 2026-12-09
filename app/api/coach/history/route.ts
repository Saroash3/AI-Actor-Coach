import { NextResponse } from "next/server"
import { getSession } from "@/lib/session"
import { prisma } from "@/lib/prisma"

export const dynamic = "force-dynamic"

// GET: the logged-in actor's past AI Coach messages (oldest first, last 50)
export async function GET() {
  const session = await getSession()
  if (!session?.userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  try {
    const rows = await prisma.chatMessage.findMany({
      where: { userId: String(session.userId) },
      orderBy: { createdAt: "desc" },
      take: 50,
      select: { id: true, role: true, content: true, createdAt: true },
    })
    return NextResponse.json({ messages: rows.reverse() })
  } catch (err) {
    console.error("[coach history GET]", err)
    return NextResponse.json({ error: "Couldn't load your chat history." }, { status: 500 })
  }
}

// DELETE: "Clear chat" removes only this actor's messages
export async function DELETE() {
  const session = await getSession()
  if (!session?.userId) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  try {
    const { count } = await prisma.chatMessage.deleteMany({ where: { userId: String(session.userId) } })
    return NextResponse.json({ deleted: count })
  } catch (err) {
    console.error("[coach history DELETE]", err)
    return NextResponse.json({ error: "Couldn't clear your chat." }, { status: 500 })
  }
}
