"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card"
import { Badge } from "@/components/ui/badge"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { TrendingUp, Target, Smile, Mic, Calendar, Award, CheckCircle2, Clock, Clapperboard } from "lucide-react"
import {
  LineChart,
  Line,
  XAxis,
  YAxis,
  CartesianGrid,
  Tooltip,
  ResponsiveContainer,
  AreaChart,
  Area,
} from "recharts"

interface SavedSession {
  _id: string
  scriptTitle: string
  sceneTitle: string
  overallScore: number
  emotionScore: number | null
  voiceScore: number | null
  accuracyScore: number | null
  faceScore: number | null
  createdAt: string
}

interface ProgressTrackerDoc {
  totalSessions: number
  averageScore: number
  bestScore: number
  emotionAccuracy: number
}

function shortDate(iso: string): string {
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" })
}

export default function ProgressTrackerPage() {
  const [sessions, setSessions] = useState<SavedSession[] | null>(null)
  const [tracker, setTracker] = useState<ProgressTrackerDoc | null>(null)

  useEffect(() => {
    fetch("/api/performance-sessions")
      .then((res) => (res.ok ? res.json() : { sessions: [], tracker: null }))
      .then((data) => {
        setSessions(data.sessions ?? [])
        setTracker(data.tracker ?? null)
      })
      .catch(() => {
        setSessions([])
        setTracker(null)
      })
  }, [])

  const derived = useMemo(() => {
    const list = [...(sessions ?? [])].reverse() // chronological order
    const total = tracker?.totalSessions ?? list.length
    const avg =
      tracker?.averageScore ??
      (list.length ? Math.round(list.reduce((s, x) => s + x.overallScore, 0) / list.length) : 0)

    const now = new Date()
    const thisMonthCount = list.filter((s) => {
      const d = new Date(s.createdAt)
      return d.getMonth() === now.getMonth() && d.getFullYear() === now.getFullYear()
    }).length

    let progressDelta = 0
    if (list.length >= 2) {
      progressDelta = list[list.length - 1].overallScore - list[0].overallScore
    }

    const scoreSeries = list.map((s, idx) => ({
      label: `#${idx + 1} ${shortDate(s.createdAt)}`,
      scene: s.scriptTitle,
      score: s.overallScore,
    }))

    const emotionSeries = list
      .filter((s) => s.emotionScore != null)
      .map((s, idx) => ({
        label: `#${idx + 1} ${shortDate(s.createdAt)}`,
        accuracy: s.emotionScore as number,
      }))

    const voiceSeries = list.map((s, idx) => ({
      label: `#${idx + 1} ${shortDate(s.createdAt)}`,
      accuracy: s.accuracyScore ?? 0,
      voice: s.voiceScore ?? 0,
      emotion: s.emotionScore ?? 0,
    }))

    const avgEmotion =
      tracker?.emotionAccuracy ??
      (emotionSeries.length
        ? Math.round(emotionSeries.reduce((s, x) => s + x.accuracy, 0) / emotionSeries.length)
        : 0)

    const firstDate = list[0] ? shortDate(list[0].createdAt) : "In Progress"
    const fifthDate = list[4] ? shortDate(list[4].createdAt) : "In Progress"
    const tenthDate = list[9] ? shortDate(list[9].createdAt) : "In Progress"
    const twentyFifthDate = list[24] ? shortDate(list[24].createdAt) : "In Progress"

    const milestones = [
      { title: "First Practice Session", date: total >= 1 ? firstDate : "In Progress", achieved: total >= 1, type: "milestone" },
      { title: "5 Sessions Completed", date: total >= 5 ? fifthDate : `${Math.min(total, 5)} / 5`, achieved: total >= 5, type: "milestone" },
      { title: "10 Sessions Completed", date: total >= 10 ? tenthDate : `${Math.min(total, 10)} / 10`, achieved: total >= 10, type: "milestone" },
      { title: "75% Average Score", date: avg >= 75 && total > 0 ? `${avg}% avg` : `${avg}% / 75%`, achieved: avg >= 75 && total > 0, type: "performance" },
      { title: "80% Emotion Accuracy", date: avgEmotion >= 80 && total > 0 ? `${avgEmotion}% avg` : `${avgEmotion}% / 80%`, achieved: avgEmotion >= 80 && total > 0, type: "performance" },
      { title: "25 Sessions Completed", date: total >= 25 ? twentyFifthDate : `${Math.min(total, 25)} / 25`, achieved: total >= 25, type: "milestone" },
    ]

    return {
      total,
      avg,
      thisMonthCount,
      progressDelta,
      scoreSeries,
      emotionSeries,
      voiceSeries,
      milestones,
      unlockedCount: milestones.filter((m) => m.achieved).length,
    }
  }, [sessions, tracker])

  if (sessions === null) {
    return (
      <div className="space-y-8 pb-10">
        <Skeleton className="h-32 rounded-3xl bg-white/5" />
        <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
          {[0, 1, 2, 3].map((i) => (
            <Skeleton key={i} className="h-28 rounded-2xl bg-white/5" />
          ))}
        </div>
        <div className="grid lg:grid-cols-2 gap-8">
          <Skeleton className="h-80 rounded-2xl bg-white/5" />
          <Skeleton className="h-80 rounded-2xl bg-white/5" />
        </div>
      </div>
    )
  }

  return (
    <div className="space-y-8 pb-10">
      {/* Header */}
      <div className="relative overflow-hidden p-8 rounded-3xl bg-gradient-to-r from-spot-500/10 via-spot-500/10 to-transparent border border-white/5">
        <div className="relative z-10">
          <h1 className="font-display text-4xl text-bone mb-2 tracking-tight">Progress Tracker</h1>
          <p className="text-white/60 text-lg">Visualize your journey and score changes over time</p>
        </div>
        <div className="absolute top-0 right-0 w-64 h-64 bg-spot-500/20 blur-[100px] -mr-32 -mt-32 rounded-full" />
      </div>

      {/* Stats Overview */}
      <div className="grid sm:grid-cols-2 lg:grid-cols-4 gap-6">
        {[
          {
            label: "Overall Change",
            value: derived.progressDelta >= 0 ? `+${derived.progressDelta}%` : `${derived.progressDelta}%`,
            icon: TrendingUp,
            bg: "bg-spot-500/10",
          },
          { label: "Current Average", value: `${derived.avg}%`, icon: Target, bg: "bg-blue-500/10" },
          { label: "Sessions This Month", value: `${derived.thisMonthCount}`, icon: Calendar, bg: "bg-pink-500/10" },
          { label: "Milestones", value: `${derived.unlockedCount} / ${derived.milestones.length}`, icon: Award, bg: "bg-amber-500/10" },
        ].map((stat, i) => (
          <Card key={i} className="group overflow-hidden border-white/5 bg-white/[0.03] backdrop-blur-xl hover:bg-white/[0.06] transition-all duration-300">
            <CardContent className="p-6">
              <div className="flex items-center gap-4">
                <div className={`p-4 rounded-2xl ${stat.bg} group-hover:scale-110 transition-transform duration-300`}>
                  <stat.icon className="w-6 h-6 text-white" />
                </div>
                <div>
                  <p className="text-sm font-medium text-white/40 uppercase tracking-wider">{stat.label}</p>
                  <p className="text-3xl font-bold text-white mt-0.5 tabular-nums">{stat.value}</p>
                </div>
              </div>
            </CardContent>
          </Card>
        ))}
      </div>

      {sessions.length === 0 ? (
        <div className="p-12 rounded-2xl bg-white/5 border border-white/10 text-center space-y-4">
          <Clapperboard className="w-12 h-12 text-spot-400 mx-auto" />
          <h2 className="font-display text-2xl text-bone">No practice history yet</h2>
          <p className="text-white/50 text-sm max-w-md mx-auto">
            Complete your first practice session to start tracking your score trends, emotion accuracy, and milestones.
          </p>
          <Link href="/dashboard/scripts">
            <Button className="bg-gradient-to-b from-spot-300 to-spot-500 !text-stage-950 rounded-full px-6 mt-2">
              Start Practicing
            </Button>
          </Link>
        </div>
      ) : (
        <div className="grid lg:grid-cols-2 gap-8">
          {/* Session Score Over Time */}
          <Card className="border-white/5 bg-white/[0.02] backdrop-blur-xl overflow-hidden">
            <CardHeader className="border-b border-white/5 pb-8">
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="text-xl flex items-center gap-2 text-white">
                    <TrendingUp className="w-5 h-5 text-spot-400" />
                    Score Over Time
                  </CardTitle>
                  <CardDescription className="text-white/40 mt-1">
                    Overall score across your {derived.total} saved {derived.total === 1 ? "session" : "sessions"}
                  </CardDescription>
                </div>
                <Badge variant="outline" className="bg-spot-500/10 text-spot-400 border-spot-500/20">
                  Live Data
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="pt-8">
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <AreaChart data={derived.scoreSeries}>
                    <defs>
                      <linearGradient id="colorScore" x1="0" y1="0" x2="0" y2="1">
                        <stop offset="5%" stopColor="#a855f7" stopOpacity={0.4} />
                        <stop offset="95%" stopColor="#a855f7" stopOpacity={0} />
                      </linearGradient>
                    </defs>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fill: "rgba(255,255,255,0.4)", fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                      dy={10}
                    />
                    <YAxis
                      tick={{ fill: "rgba(255,255,255,0.4)", fontSize: 12 }}
                      axisLine={false}
                      tickLine={false}
                      dx={-10}
                      domain={[0, 100]}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "rgba(15, 15, 25, 0.95)",
                        border: "1px solid rgba(255,255,255,0.1)",
                        borderRadius: "16px",
                      }}
                      itemStyle={{ color: "#fff" }}
                      labelStyle={{ color: "rgba(255,255,255,0.6)", marginBottom: "4px" }}
                    />
                    <Area
                      type="monotone"
                      dataKey="score"
                      stroke="#a855f7"
                      strokeWidth={3}
                      fill="url(#colorScore)"
                    />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            </CardContent>
          </Card>

          {/* Emotion Recognition Progress */}
          <Card className="border-white/5 bg-white/[0.02] backdrop-blur-xl overflow-hidden">
            <CardHeader className="border-b border-white/5 pb-8">
              <div className="flex items-center justify-between">
                <div>
                  <CardTitle className="text-xl flex items-center gap-2 text-white">
                    <Smile className="w-5 h-5 text-blue-400" />
                    Emotion Match
                  </CardTitle>
                  <CardDescription className="text-white/40 mt-1">Accuracy in portraying target emotions</CardDescription>
                </div>
                <Badge variant="outline" className="bg-blue-500/10 text-blue-400 border-blue-500/20">
                  {derived.emotionSeries.length} sessions
                </Badge>
              </div>
            </CardHeader>
            <CardContent className="pt-8">
              <div className="h-72">
                {derived.emotionSeries.length === 0 ? (
                  <div className="h-full flex items-center justify-center text-sm text-white/40">
                    Voice emotion scores will appear here once the voice service is used.
                  </div>
                ) : (
                  <ResponsiveContainer width="100%" height="100%">
                    <AreaChart data={derived.emotionSeries}>
                      <defs>
                        <linearGradient id="colorEmotion" x1="0" y1="0" x2="0" y2="1">
                          <stop offset="5%" stopColor="#3b82f6" stopOpacity={0.4} />
                          <stop offset="95%" stopColor="#3b82f6" stopOpacity={0} />
                        </linearGradient>
                      </defs>
                      <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" vertical={false} />
                      <XAxis
                        dataKey="label"
                        tick={{ fill: "rgba(255,255,255,0.4)", fontSize: 11 }}
                        axisLine={false}
                        tickLine={false}
                        dy={10}
                      />
                      <YAxis
                        tick={{ fill: "rgba(255,255,255,0.4)", fontSize: 12 }}
                        axisLine={false}
                        tickLine={false}
                        dx={-10}
                        domain={[0, 100]}
                      />
                      <Tooltip
                        contentStyle={{
                          backgroundColor: "rgba(15, 15, 25, 0.95)",
                          border: "1px solid rgba(255,255,255,0.1)",
                          borderRadius: "16px",
                        }}
                        itemStyle={{ color: "#fff" }}
                      />
                      <Area
                        type="monotone"
                        dataKey="accuracy"
                        stroke="#3b82f6"
                        strokeWidth={3}
                        fill="url(#colorEmotion)"
                      />
                    </AreaChart>
                  </ResponsiveContainer>
                )}
              </div>
            </CardContent>
          </Card>

          {/* Delivery Metrics Over Time */}
          <Card className="border-white/5 bg-white/[0.02] backdrop-blur-xl">
            <CardHeader>
              <CardTitle className="text-xl flex items-center gap-2 text-white">
                <Mic className="w-5 h-5 text-cyan-400" />
                Delivery Breakdown
              </CardTitle>
              <CardDescription className="text-white/40">Line accuracy, voice pattern, and emotion match</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="h-72">
                <ResponsiveContainer width="100%" height="100%">
                  <LineChart data={derived.voiceSeries}>
                    <CartesianGrid strokeDasharray="3 3" stroke="rgba(255,255,255,0.05)" vertical={false} />
                    <XAxis
                      dataKey="label"
                      tick={{ fill: "rgba(255,255,255,0.4)", fontSize: 11 }}
                      axisLine={false}
                      tickLine={false}
                    />
                    <YAxis
                      tick={{ fill: "rgba(255,255,255,0.4)", fontSize: 12 }}
                      axisLine={false}
                      tickLine={false}
                      domain={[0, 100]}
                    />
                    <Tooltip
                      contentStyle={{
                        backgroundColor: "rgba(15, 15, 25, 0.95)",
                        border: "1px solid rgba(255,255,255,0.1)",
                        borderRadius: "16px",
                      }}
                    />
                    <Line type="monotone" dataKey="accuracy" name="Line Accuracy" stroke="#22d3ee" strokeWidth={3} dot={{ r: 4 }} />
                    <Line type="monotone" dataKey="voice" name="Voice Pattern" stroke="#818cf8" strokeWidth={3} dot={{ r: 4 }} />
                    <Line type="monotone" dataKey="emotion" name="Emotion Match" stroke="#c084fc" strokeWidth={3} dot={{ r: 4 }} />
                  </LineChart>
                </ResponsiveContainer>
              </div>
              <div className="flex justify-center gap-8 mt-6">
                {[
                  { label: "Line Accuracy", color: "bg-cyan-400" },
                  { label: "Voice Pattern", color: "bg-indigo-400" },
                  { label: "Emotion Match", color: "bg-spot-400" },
                ].map((item, i) => (
                  <div key={i} className="flex items-center gap-2">
                    <div className={`w-3 h-3 rounded-full ${item.color}`} />
                    <span className="text-sm font-medium text-white/60">{item.label}</span>
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>

          {/* Milestones */}
          <Card className="border-white/5 bg-white/[0.02] backdrop-blur-xl">
            <CardHeader>
              <CardTitle className="text-xl flex items-center gap-2 text-white">
                <Award className="w-5 h-5 text-amber-400" />
                Recent Achievements
              </CardTitle>
              <CardDescription className="text-white/40">Tracking your practice milestones</CardDescription>
            </CardHeader>
            <CardContent>
              <div className="space-y-4">
                {derived.milestones.map((milestone, index) => (
                  <div
                    key={index}
                    className={`flex items-center gap-4 p-4 rounded-2xl transition-all duration-300 border border-transparent hover:border-white/5 group ${
                      milestone.achieved ? "bg-white/[0.03]" : "bg-transparent opacity-50"
                    }`}
                  >
                    <div
                      className={`w-12 h-12 rounded-xl flex items-center justify-center transition-transform duration-300 group-hover:rotate-12 ${
                        milestone.achieved
                          ? milestone.type === "milestone"
                            ? "bg-spot-500/20 text-spot-400"
                            : "bg-green-500/20 text-green-400"
                          : "bg-white/5 text-white/20"
                      }`}
                    >
                      {milestone.achieved ? <CheckCircle2 className="w-6 h-6" /> : <Clock className="w-6 h-6" />}
                    </div>
                    <div className="flex-1">
                      <p className="font-semibold text-white group-hover:text-spot-300 transition-colors">{milestone.title}</p>
                      <p className="text-sm text-white/40 font-medium">{milestone.date}</p>
                    </div>
                    {milestone.achieved ? (
                      <Badge variant="outline" className="bg-spot-500/10 text-spot-400 border-spot-500/20 px-3 py-1">
                        Completed
                      </Badge>
                    ) : (
                      <Badge variant="outline" className="bg-white/5 text-white/40 border-white/10 px-3 py-1">
                        In Progress
                      </Badge>
                    )}
                  </div>
                ))}
              </div>
            </CardContent>
          </Card>
        </div>
      )}
    </div>
  )
}
