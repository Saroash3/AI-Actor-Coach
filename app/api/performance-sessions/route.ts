import { NextRequest, NextResponse } from "next/server"
import { getSession } from "@/lib/session"
import dbConnect from "@/lib/mongodb"
import PerformanceSession from "@/models/PerformanceSession"
import FeedbackReport from "@/models/FeedbackReport"
import ProgressTracker from "@/models/ProgressTracker"

export const dynamic = "force-dynamic"

const emotionKeys = ["anger", "disgust", "fear", "joy", "neutral", "sadness", "surprise"] as const

interface IncomingLine {
  speaker: string
  scriptText: string
  transcript?: string
  target?: Record<string, number>
  targetTop?: string
  achieved?: Record<string, number> | null
  achievedTop?: string | null
  emotion?: number | null
  voice?: number | null
  accuracy?: number | null
  faceScore?: number | null
  faceTop?: string | null
  total: number
}

function computeEmotionBreakdown(lines: IncomingLine[]): {
  emotions: Record<string, number>
  dominantEmotion: string
} {
  const sums: Record<string, number> = Object.fromEntries(emotionKeys.map((e) => [e, 0]))
  let count = 0

  for (const line of lines) {
    const source = line.achieved ?? line.target
    if (!source) continue
    count += 1
    for (const e of emotionKeys) {
      sums[e] += (source[e] ?? 0) * 100
    }
  }

  const emotions: Record<string, number> = {}
  let dominantEmotion = "neutral"
  let maxVal = -1

  for (const e of emotionKeys) {
    const val = count > 0 ? Math.round(sums[e] / count) : 0
    emotions[e] = val
    if (val > maxVal) {
      maxVal = val
      dominantEmotion = e
    }
  }

  return { emotions, dominantEmotion }
}

export async function GET() {
  try {
    const auth = await getSession()
    if (!auth?.userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    await dbConnect()

    const [sessions, tracker] = await Promise.all([
      PerformanceSession.find({ studentId: String(auth.userId) })
        .sort({ createdAt: -1 })
        .limit(50)
        .lean(),
      ProgressTracker.findOne({ studentId: String(auth.userId) }).lean(),
    ])

    return NextResponse.json({ sessions, tracker })
  } catch (err) {
    console.error("[performance-sessions GET]", err)
    return NextResponse.json({ error: "Failed to load sessions" }, { status: 500 })
  }
}

export async function POST(req: NextRequest) {
  try {
    const auth = await getSession()
    if (!auth?.userId) {
      return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
    }

    const body = await req.json()
    const {
      scriptId,
      sceneId,
      scriptTitle,
      sceneTitle,
      duration = 0,
      lines = [],
      report,
    } = body as {
      scriptId?: string
      sceneId?: string
      scriptTitle?: string
      sceneTitle?: string
      duration?: number
      lines?: IncomingLine[]
      report?: {
        overall?: number
        emotion?: number | null
        voice?: number | null
        accuracy?: number | null
        lineCount?: number
        paceWpm?: number | null
        pitchRangeSt?: number | null
        loudnessVarDb?: number | null
        pauseShare?: number | null
        recommendations?: unknown[]
        strongest?: IncomingLine | null
        weakest?: IncomingLine | null
      }
    }

    if (!scriptTitle || !sceneTitle || !Array.isArray(lines) || lines.length === 0) {
      return NextResponse.json({ error: "Missing session data" }, { status: 400 })
    }

    await dbConnect()

    const studentId = String(auth.userId)
    const faceScores = lines
      .map((l) => l.faceScore)
      .filter((v): v is number => typeof v === "number")
    const faceScore =
      faceScores.length > 0
        ? Math.round(faceScores.reduce((a, b) => a + b, 0) / faceScores.length)
        : null

    const { emotions, dominantEmotion } = computeEmotionBreakdown(lines)

    const compactLines = lines.map((l) => ({
      speaker: l.speaker,
      scriptText: l.scriptText,
      transcript: l.transcript ?? "",
      targetTop: l.targetTop ?? "neutral",
      achievedTop: l.achievedTop ?? null,
      faceTop: l.faceTop ?? null,
      emotion: l.emotion ?? null,
      voice: l.voice ?? null,
      accuracy: l.accuracy ?? null,
      faceScore: l.faceScore ?? null,
      total: l.total,
    }))

    const overallScore = report?.overall ?? Math.round(lines.reduce((s, l) => s + l.total, 0) / lines.length)

    const createdSession = await PerformanceSession.create({
      studentId,
      scriptId: scriptId ?? undefined,
      sceneId: sceneId || `${scriptId ?? "demo"}:${sceneTitle}`,
      scriptTitle,
      sceneTitle,
      status: "completed",
      duration,
      overallScore,
      emotionScore: report?.emotion ?? null,
      voiceScore: report?.voice ?? null,
      accuracyScore: report?.accuracy ?? null,
      faceScore,
      lineCount: report?.lineCount ?? lines.length,
      dominantEmotion,
      emotions,
      paceWpm: report?.paceWpm ?? null,
      pitchRangeSt: report?.pitchRangeSt ?? null,
      loudnessVarDb: report?.loudnessVarDb ?? null,
      pauseShare: report?.pauseShare ?? null,
      lines: compactLines,
      recommendations: report?.recommendations ?? [],
      strongestLine: report?.strongest
        ? { speaker: report.strongest.speaker, scriptText: report.strongest.scriptText, total: report.strongest.total }
        : null,
      weakestLine: report?.weakest
        ? { speaker: report.weakest.speaker, scriptText: report.weakest.scriptText, total: report.weakest.total }
        : null,
    })

    await FeedbackReport.create({
      sessionId: createdSession._id,
      facialScore: faceScore ?? 0,
      voiceScore: report?.voice ?? report?.emotion ?? 0,
      bodyScore: 0,
      suggestions: JSON.stringify(report?.recommendations ?? []),
    })

    // Recompute ProgressTracker from all saved sessions for this student
    const allSessions = await PerformanceSession.find({ studentId })
      .select("overallScore emotionScore createdAt")
      .lean()

    const totalSessions = allSessions.length
    const averageScore =
      totalSessions > 0
        ? Math.round(allSessions.reduce((s, x) => s + (x.overallScore ?? 0), 0) / totalSessions)
        : 0
    const bestScore =
      totalSessions > 0
        ? Math.max(...allSessions.map((x) => x.overallScore ?? 0))
        : 0
    const emotionScores = allSessions
      .map((x) => x.emotionScore)
      .filter((v): v is number => typeof v === "number")
    const emotionAccuracy =
      emotionScores.length > 0
        ? Math.round(emotionScores.reduce((a, b) => a + b, 0) / emotionScores.length)
        : 0

    const tracker = await ProgressTracker.findOneAndUpdate(
      { studentId },
      {
        studentId,
        totalSessions,
        averageScore,
        bestScore,
        emotionAccuracy,
        lastSessionAt: new Date(),
      },
      { upsert: true, new: true }
    ).lean()

    return NextResponse.json({ session: createdSession, tracker }, { status: 201 })
  } catch (err) {
    console.error("[performance-sessions POST]", err)
    return NextResponse.json({ error: "Failed to save session" }, { status: 500 })
  }
}
