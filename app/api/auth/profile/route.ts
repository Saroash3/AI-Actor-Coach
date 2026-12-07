import { NextRequest, NextResponse } from "next/server"
export const dynamic = "force-dynamic"

import bcrypt from "bcryptjs"
import { getSession } from "@/lib/session"
import { prisma } from "@/lib/prisma"

export async function PATCH(req: NextRequest) {
  try {
    const session = await getSession()
    if (!session?.userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const { name, email, currentPassword, newPassword } = await req.json()

    const user = await prisma.user.findUnique({
      where: { id: session.userId },
    })
    if (!user) {
      return NextResponse.json({ error: "User not found" }, { status: 404 })
    }

    const data: { name?: string; email?: string; password?: string } = {}

    if (typeof name === "string" && name.trim() && name.trim() !== user.name) {
      data.name = name.trim()
    }

    if (typeof email === "string" && email.trim()) {
      const normalizedEmail = email.trim().toLowerCase()
      if (normalizedEmail !== user.email.toLowerCase()) {
        const existing = await prisma.user.findUnique({ where: { email: normalizedEmail } })
        if (existing && existing.id !== user.id) {
          return NextResponse.json({ error: "That email is already in use" }, { status: 409 })
        }
        data.email = normalizedEmail
      }
    }

    if (newPassword) {
      if (typeof newPassword !== "string" || newPassword.length < 6) {
        return NextResponse.json({ error: "New password must be at least 6 characters" }, { status: 400 })
      }
      if (!currentPassword || !user.password) {
        return NextResponse.json({ error: "Current password is required" }, { status: 400 })
      }
      const valid = await bcrypt.compare(currentPassword, user.password)
      if (!valid) {
        return NextResponse.json({ error: "Current password is incorrect" }, { status: 400 })
      }
      data.password = await bcrypt.hash(newPassword, 10)
    }

    if (Object.keys(data).length === 0) {
      return NextResponse.json({
        user: {
          id: user.id,
          name: user.name,
          email: user.email,
          role: user.role,
          createdAt: user.createdAt,
        },
      })
    }

    const updated = await prisma.user.update({
      where: { id: user.id },
      data,
      select: { id: true, name: true, email: true, role: true, createdAt: true },
    })

    return NextResponse.json({ user: updated })
  } catch (err) {
    console.error("[auth/profile PATCH]", err)
    return NextResponse.json({ error: "Failed to update profile" }, { status: 500 })
  }
}
