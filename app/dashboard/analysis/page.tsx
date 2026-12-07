"use client"

import { Suspense, useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { useSearchParams } from "next/navigation"
import { Button } from "@/components/ui/button"
import { Badge } from "@/components/ui/badge"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Smile,
  Mic,
  TrendingUp,
  TrendingDown,
  ChevronRight,
  Clapperboard,
  Dumbbell,
  Clock,
  Sparkles,
  Camera,
  CheckCircle2,
} from "lucide-react"

interface SavedLine {
  speaker: string
  scriptText: string
  transcript?: string
  targetTop?: string
  achievedTop?: string | null
  faceTop?: string | null
  emotion?: number | null
  voice?: number | null
  accuracy?: number | null
  faceScore?: number | null
  total: number
}

interface SavedRecommendation {
  title: string
  detail: string
  exercise: string
}

interface SavedSession {
  _id: string
  scriptTitle: string
  sceneTitle: string
  duration: number
  overallScore: number
  emotionScore: number | null
  voiceScore: number | null
  accuracyScore: number | null
  faceScore: number | null
  lineCount: number
  dominantEmotion: string
  emotions: Record<string, number>
  paceWpm: number | null
  pitchRangeSt: number | null
  loudnessVarDb: number | null
  pauseShare: number | null
  lines: SavedLine[]
  recommendations: SavedRecommendation[]
  createdAt: string
}

function formatDuration(seconds: number): string {
  const mins = Math.floor(seconds / 60)
  const secs = seconds % 60
  return `${mins}:${secs.toString().padStart(2, "0")}`
}

function formatDate(iso: string): string {
  const d = new Date(iso)
  return d.toLocaleString(undefined, {
    month: "short",
    day: "numeric",
    hour: "numeric",
    minute: "2-digit",
  })
}

function AnalysisContent() {
  const searchParams = useSearchParams()
  const requestedId = searchParams.get("sessionId")

  const [sessions, setSessions] = useState<SavedSession[] | null>(null)
  const [selectedId, setSelectedId] = useState<string | null>(null)
  const [showAllSessions, setShowAllSessions] = useState(false)

  useEffect(() => {
    fetch("/api/performance-sessions")
      .then((res) => (res.ok ? res.json() : { sessions: [] }))
      .then((data) => {
        const list: SavedSession[] = data.sessions ?? []
        setSessions(list)
        if (requestedId && list.some((s) => s._id === requestedId)) {
          setSelectedId(requestedId)
        } else if (list.length > 0) {
          setSelectedId(list[0]._id)
        }
      })
      .catch(() => setSessions([]))
  }, [requestedId])

  const selectedIndex = useMemo(() => {
    if (!sessions?.length) return -1
    const idx = sessions.findIndex((s) => s._id === selectedId)
    return idx >= 0 ? idx : 0
  }, [sessions, selectedId])

  const current = selectedIndex >= 0 && sessions ? sessions[selectedIndex] : null
  const previous =
    selectedIndex >= 0 && sessions && selectedIndex + 1 < sessions.length
      ? sessions[selectedIndex + 1]
      : null
  const delta = current && previous ? current.overallScore - previous.overallScore : null

  if (sessions === null) {
    return (
      <div className="space-y-6">
        <div className="flex justify-between items-center">
          <Skeleton className="h-10 w-64 bg-white/5" />
          <Skeleton className="h-10 w-36 rounded-full bg-white/5" />
        </div>
        <div className="grid lg:grid-cols-3 gap-6">
          <Skeleton className="h-80 rounded-2xl bg-white/5" />
          <Skeleton className="h-80 lg:col-span-2 rounded-2xl bg-white/5" />
        </div>
      </div>
    )
  }

  if (sessions.length === 0 || !current) {
    return (
      <div className="space-y-6">
        <div>
          <h1 className="font-display text-4xl text-bone">Performance Analysis</h1>
          <p className="text-white/50">AI feedback on your saved practice sessions</p>
        </div>
        <div className="p-12 rounded-2xl bg-white/5 border border-white/10 text-center space-y-4 max-w-xl mx-auto">
          <Clapperboard className="w-12 h-12 text-spot-400 mx-auto" />
          <h2 className="font-display text-2xl text-bone">No saved sessions yet</h2>
          <p className="text-white/50 text-sm">
            Complete a scene in Practice Session and your scores, emotion breakdown, voice metrics, and coaching tips will appear here automatically.
          </p>
          <div className="pt-2 flex justify-center gap-3">
            <Link href="/dashboard/scripts">
              <Button className="bg-gradient-to-b from-spot-300 to-spot-500 !text-stage-950 rounded-full px-6">
                Choose a Scene
              </Button>
            </Link>
            <Link href="/dashboard/practice">
              <Button variant="outline" className="border-white/15 text-white hover:bg-white/5 rounded-full px-6">
                Try Hamlet Demo
              </Button>
            </Link>
          </div>
        </div>
      </div>
    )
  }

  const deliveryMetrics = [
    { label: "Emotion Match", value: current.emotionScore },
    { label: "Voice Pattern", value: current.voiceScore },
    { label: "Line Accuracy", value: current.accuracyScore },
    ...(current.faceScore != null ? [{ label: "Face Expression", value: current.faceScore }] : []),
  ].filter((m): m is { label: string; value: number } => m.value != null)

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="flex flex-col md:flex-row md:items-center md:justify-between gap-4">
        <div>
          <h1 className="font-display text-4xl text-bone">Performance Analysis</h1>
          <p className="text-white/50">AI feedback on your saved practice sessions</p>
        </div>
        <Button
          variant="outline"
          onClick={() => setShowAllSessions((v) => !v)}
          className="border-white/10 text-white hover:bg-white/5 rounded-full self-start md:self-auto"
        >
          {showAllSessions ? "Hide Sessions" : `View All Sessions (${sessions.length})`}
          <ChevronRight className={`w-4 h-4 ml-1 transition-transform ${showAllSessions ? "rotate-90" : ""}`} />
        </Button>
      </div>

      {/* Session Picker */}
      {showAllSessions && (
        <div className="p-4 rounded-2xl bg-white/5 border border-white/10 space-y-2">
          <p className="text-xs uppercase tracking-wider text-white/40 px-2">Saved Sessions</p>
          <div className="grid sm:grid-cols-2 lg:grid-cols-3 gap-2 max-h-64 overflow-y-auto">
            {sessions.map((s) => {
              const active = s._id === current._id
              return (
                <button
                  key={s._id}
                  onClick={() => {
                    setSelectedId(s._id)
                    setShowAllSessions(false)
                  }}
                  className={`text-left p-3 rounded-xl border transition-all ${
                    active
                      ? "bg-spot-500/15 border-spot-400/50 text-white"
                      : "bg-white/[0.02] border-white/5 text-white/75 hover:bg-white/5"
                  }`}
                >
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium text-sm truncate">{s.scriptTitle}</span>
                    <span className="text-sm font-bold text-spot-300 tabular-nums">{s.overallScore}%</span>
                  </div>
                  <p className="text-xs text-white/45 truncate mt-0.5">{s.sceneTitle}</p>
                  <p className="text-[11px] text-white/35 mt-1">{formatDate(s.createdAt)}</p>
                </button>
              )
            })}
          </div>
        </div>
      )}

      <div className="grid lg:grid-cols-3 gap-6">
        {/* Session Overview & Overall Score */}
        <div className="lg:col-span-1 space-y-4">
          <div className="p-6 rounded-2xl bg-white/5 backdrop-blur-xl border border-white/10 space-y-4">
            <div className="flex items-center justify-between">
              <Badge className="bg-spot-500/15 text-spot-300 border border-spot-500/30 capitalize">
                {current.dominantEmotion}
              </Badge>
              <span className="text-xs text-white/40 flex items-center gap-1">
                <Clock className="w-3.5 h-3.5" /> {formatDuration(current.duration)}
              </span>
            </div>
            <div>
              <h3 className="font-semibold text-lg text-white">{current.scriptTitle}</h3>
              <p className="text-sm text-white/60">{current.sceneTitle}</p>
              <p className="text-xs text-white/40 mt-1">
                {formatDate(current.createdAt)} · {current.lineCount} {current.lineCount === 1 ? "line" : "lines"}
              </p>
            </div>
          </div>

          {/* Overall Score */}
          <div className="p-6 rounded-2xl bg-white/5 backdrop-blur-xl border border-white/10">
            <h3 className="font-display text-xl text-bone mb-4">Overall Performance</h3>
            <div className="flex items-center justify-center py-4">
              <div className="relative w-32 h-32">
                <svg className="w-full h-full transform -rotate-90" viewBox="0 0 100 100">
                  <circle
                    cx="50"
                    cy="50"
                    r="40"
                    fill="none"
                    stroke="currentColor"
                    strokeWidth="8"
                    className="text-white/10"
                  />
                  <circle
                    cx="50"
                    cy="50"
                    r="40"
                    fill="none"
                    stroke="url(#analysisGradient)"
                    strokeWidth="8"
                    strokeDasharray={`${current.overallScore * 2.51} 251`}
                    strokeLinecap="round"
                  />
                  <defs>
                    <linearGradient id="analysisGradient" x1="0%" y1="0%" x2="100%" y2="0%">
                      <stop offset="0%" stopColor="#a855f7" />
                      <stop offset="100%" stopColor="#3b82f6" />
                    </linearGradient>
                  </defs>
                </svg>
                <div className="absolute inset-0 flex items-center justify-center">
                  <span className="text-3xl font-bold text-white tabular-nums">{current.overallScore}%</span>
                </div>
              </div>
            </div>
            <div className="flex justify-center">
              {delta !== null ? (
                <Badge
                  className={
                    delta >= 0
                      ? "bg-emerald-500/10 text-emerald-400 border border-emerald-500/20"
                      : "bg-orange-500/10 text-orange-400 border border-orange-500/20"
                  }
                >
                  {delta >= 0 ? <TrendingUp className="w-3 h-3 mr-1" /> : <TrendingDown className="w-3 h-3 mr-1" />}
                  {delta >= 0 ? `+${delta}%` : `${delta}%`} from previous
                </Badge>
              ) : (
                <Badge className="bg-white/5 text-white/60 border border-white/10">
                  <Sparkles className="w-3 h-3 mr-1" /> First recorded session
                </Badge>
              )}
            </div>
          </div>

          {/* Voice Measurements */}
          {current.paceWpm != null && (
            <div className="p-6 rounded-2xl bg-white/5 backdrop-blur-xl border border-white/10 space-y-3">
              <h3 className="font-display text-lg text-bone">Voice Measurements</h3>
              <div className="grid grid-cols-2 gap-3 text-sm">
                <div className="p-3 rounded-xl bg-white/[0.03] border border-white/5">
                  <p className="text-xs text-white/40">Pace</p>
                  <p className="font-semibold text-white tabular-nums">{current.paceWpm} wpm</p>
                </div>
                <div className="p-3 rounded-xl bg-white/[0.03] border border-white/5">
                  <p className="text-xs text-white/40">Pitch Range</p>
                  <p className="font-semibold text-white tabular-nums">{current.pitchRangeSt ?? "–"} st</p>
                </div>
                <div className="p-3 rounded-xl bg-white/[0.03] border border-white/5">
                  <p className="text-xs text-white/40">Volume Swing</p>
                  <p className="font-semibold text-white tabular-nums">
                    {current.loudnessVarDb != null ? `±${current.loudnessVarDb} dB` : "–"}
                  </p>
                </div>
                <div className="p-3 rounded-xl bg-white/[0.03] border border-white/5">
                  <p className="text-xs text-white/40">Pausing</p>
                  <p className="font-semibold text-white tabular-nums">
                    {current.pauseShare != null ? `${current.pauseShare}%` : "–"}
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Analysis Cards */}
        <div className="lg:col-span-2 space-y-4">
          {/* Emotion Detection */}
          <div className="p-6 rounded-2xl bg-white/5 backdrop-blur-xl border border-white/10">
            <div className="flex items-center gap-2 text-lg font-semibold text-white mb-2">
              <Smile className="w-5 h-5 text-spot-400" />
              Emotion Detection
            </div>
            <p className="text-white/40 text-sm mb-6">Average emotional profile detected across your lines</p>
            <div className="grid sm:grid-cols-2 gap-4">
              {Object.entries(current.emotions ?? {}).map(([emotion, value]) => (
                <div key={emotion} className="space-y-2">
                  <div className="flex items-center justify-between text-sm">
                    <span className="capitalize text-white/70">{emotion}</span>
                    <span className="text-white tabular-nums">{value}%</span>
                  </div>
                  <div className="h-2 bg-white/10 rounded-full overflow-hidden">
                    <div
                      className="h-full bg-gradient-to-r from-spot-300 to-spot-600 rounded-full transition-all duration-500"
                      style={{ width: `${Math.min(100, Math.max(0, Number(value) || 0))}%` }}
                    />
                  </div>
                </div>
              ))}
            </div>
          </div>

          {/* Delivery Breakdown */}
          {deliveryMetrics.length > 0 && (
            <div className="p-6 rounded-2xl bg-white/5 backdrop-blur-xl border border-white/10">
              <div className="flex items-center gap-2 text-lg font-semibold text-white mb-2">
                <Mic className="w-5 h-5 text-cyan-400" />
                Delivery &amp; Expression Scores
              </div>
              <p className="text-white/40 text-sm mb-6">Component scores from this scene</p>
              <div className="grid sm:grid-cols-2 gap-6">
                {deliveryMetrics.map((m) => (
                  <div key={m.label} className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-sm text-white/70 flex items-center gap-1.5">
                        {m.label === "Face Expression" && <Camera className="w-3.5 h-3.5 text-emerald-400" />}
                        {m.label}
                      </span>
                      <span className="text-sm font-semibold text-white tabular-nums">{m.value}%</span>
                    </div>
                    <div className="h-3 bg-white/10 rounded-full overflow-hidden">
                      <div
                        className="h-full bg-gradient-to-r from-cyan-500 to-spot-500 rounded-full transition-all duration-500"
                        style={{ width: `${Math.min(100, Math.max(0, m.value))}%` }}
                      />
                    </div>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* Line-by-Line Breakdown */}
          {current.lines?.length > 0 && (
            <div className="p-6 rounded-2xl bg-white/5 backdrop-blur-xl border border-white/10">
              <div className="flex items-center gap-2 text-lg font-semibold text-white mb-2">
                <CheckCircle2 className="w-5 h-5 text-emerald-400" />
                Line-by-Line Breakdown
              </div>
              <p className="text-white/40 text-sm mb-4">Your score and detected emotion for each line</p>
              <div className="space-y-2.5">
                {current.lines.map((line, i) => (
                  <div
                    key={i}
                    className="p-3.5 rounded-xl bg-white/[0.03] border border-white/5 flex items-center justify-between gap-4"
                  >
                    <div className="min-w-0 flex-1">
                      <p className="text-xs text-white/45 uppercase tracking-wider">
                        Line {i + 1} · {line.speaker}
                      </p>
                      <p className="text-sm text-white/85 truncate mt-0.5">&ldquo;{line.scriptText}&rdquo;</p>
                      <p className="text-xs text-white/45 mt-1 capitalize">
                        Target: {line.targetTop ?? "neutral"}
                        {line.achievedTop ? ` · Heard: ${line.achievedTop}` : ""}
                        {line.faceTop ? ` · Face: ${line.faceTop}` : ""}
                      </p>
                    </div>
                    <span className="text-lg font-bold text-white tabular-nums shrink-0">{line.total}%</span>
                  </div>
                ))}
              </div>
            </div>
          )}

          {/* AI Suggestions */}
          {current.recommendations?.length > 0 && (
            <div className="p-6 rounded-2xl bg-white/5 backdrop-blur-xl border border-white/10">
              <div className="flex items-center gap-2 text-lg font-semibold text-white mb-2">
                <Dumbbell className="w-5 h-5 text-orange-400" />
                AI Improvement Suggestions
              </div>
              <p className="text-white/40 text-sm mb-6">Personalized coaching tips from this session</p>
              <div className="space-y-3">
                {current.recommendations.map((rec, index) => (
                  <div
                    key={index}
                    className="p-4 rounded-xl bg-spot-500/10 border border-spot-500/20"
                  >
                    <h4 className="font-medium text-white">{rec.title}</h4>
                    <p className="text-sm text-white/60 mt-1">{rec.detail}</p>
                    {rec.exercise && (
                      <p className="text-xs text-spot-300 mt-2">
                        <span className="font-semibold">Exercise: </span>
                        <span className="text-white/75">{rec.exercise}</span>
                      </p>
                    )}
                  </div>
                ))}
              </div>
            </div>
          )}
        </div>
      </div>
    </div>
  )
}

export default function PerformanceAnalysisPage() {
  return (
    <Suspense fallback={<div className="p-8 text-white/50">Loading performance analysis…</div>}>
      <AnalysisContent />
    </Suspense>
  )
}
