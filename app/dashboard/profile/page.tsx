"use client"

import { useEffect, useMemo, useState } from "react"
import Link from "next/link"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Avatar, AvatarFallback, AvatarImage } from "@/components/ui/avatar"
import { Badge } from "@/components/ui/badge"
import {
  Camera,
  Save,
  User,
  Mail,
  Lock,
  Award,
  Target,
  Video,
  TrendingUp,
  AlertCircle,
  CheckCircle,
  Play,
  Calendar,
  Activity,
} from "lucide-react"
import { useAuth } from "@/lib/auth-context"
import { getUserInitials } from "@/lib/auth"
import {
  Radar,
  RadarChart,
  PolarGrid,
  PolarAngleAxis,
  PolarRadiusAxis,
  ResponsiveContainer,
  Tooltip,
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
  dominantEmotion: string
  createdAt: string
}

interface ProgressTrackerDoc {
  totalSessions: number
  averageScore: number
  bestScore: number
  emotionAccuracy: number
}

function formatRelativeDate(iso: string): string {
  const diffMs = Date.now() - new Date(iso).getTime()
  const mins = Math.floor(diffMs / 60000)
  if (mins < 1) return "Just now"
  if (mins < 60) return `${mins}m ago`
  const hrs = Math.floor(mins / 60)
  if (hrs < 24) return `${hrs}h ago`
  const days = Math.floor(hrs / 24)
  if (days === 1) return "Yesterday"
  if (days < 7) return `${days} days ago`
  return new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric" })
}

export default function ProfilePage() {
  const { user, updateProfile } = useAuth()
  const [isEditing, setIsEditing] = useState(false)
  const [isSaving, setIsSaving] = useState(false)
  const [error, setError] = useState("")
  const [success, setSuccess] = useState("")
  const [sessions, setSessions] = useState<SavedSession[]>([])
  const [tracker, setTracker] = useState<ProgressTrackerDoc | null>(null)
  const [formData, setFormData] = useState({
    name: user?.name || "",
    email: user?.email || "",
    currentPassword: "",
    newPassword: "",
    confirmPassword: "",
  })

  useEffect(() => {
    if (user && !isEditing) {
      setFormData((prev) => ({
        ...prev,
        name: user.name || "",
        email: user.email || "",
      }))
    }
  }, [user, isEditing])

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

  const initials = user ? getUserInitials(user.name) : "?"

  const stats = useMemo(() => {
    const totalSessions = tracker?.totalSessions ?? sessions.length
    const averageScore =
      tracker?.averageScore ??
      (sessions.length ? Math.round(sessions.reduce((s, x) => s + x.overallScore, 0) / sessions.length) : 0)
    const bestScore =
      tracker?.bestScore ??
      (sessions.length ? Math.max(...sessions.map((x) => x.overallScore)) : 0)

    const avgOrZero = (vals: (number | null)[]) => {
      const valid = vals.filter((v): v is number => typeof v === "number")
      return valid.length ? Math.round(valid.reduce((a, b) => a + b, 0) / valid.length) : 0
    }

    const emotionAccuracy = tracker?.emotionAccuracy ?? avgOrZero(sessions.map((s) => s.emotionScore))
    const voicePattern = avgOrZero(sessions.map((s) => s.voiceScore))
    const lineAccuracy = avgOrZero(sessions.map((s) => s.accuracyScore))
    const faceExpression = avgOrZero(sessions.map((s) => s.faceScore))

    let rank = "Beginner"
    if (totalSessions >= 10 && averageScore >= 80) rank = "Advanced"
    else if (totalSessions >= 3 && averageScore >= 60) rank = "Intermediate"

    const memberYear = user?.createdAt ? new Date(user.createdAt).getFullYear() : new Date().getFullYear()

    const skillData = [
      { subject: "Emotion Match", A: emotionAccuracy, fullMark: 100 },
      { subject: "Voice Pattern", A: voicePattern, fullMark: 100 },
      { subject: "Line Accuracy", A: lineAccuracy, fullMark: 100 },
      { subject: "Face Expression", A: faceExpression, fullMark: 100 },
      { subject: "Overall Score", A: averageScore, fullMark: 100 },
    ]

    // Real 30-day activity heatmap
    const countsByDay = new Map<string, number>()
    for (const s of sessions) {
      const key = new Date(s.createdAt).toISOString().slice(0, 10)
      countsByDay.set(key, (countsByDay.get(key) ?? 0) + 1)
    }
    const today = new Date()
    const activityData = []
    for (let i = 29; i >= 0; i--) {
      const d = new Date(today)
      d.setDate(d.getDate() - i)
      const key = d.toISOString().slice(0, 10)
      activityData.push({
        date: d,
        count: countsByDay.get(key) ?? 0,
      })
    }

    const achievements = [
      {
        title: "First Performance",
        description: "Completed your first practice session",
        earned: totalSessions >= 1,
        progress: Math.min(100, totalSessions * 100),
      },
      {
        title: "Emotion Master",
        description: "Achieved 80% average emotion accuracy",
        earned: emotionAccuracy >= 80 && totalSessions > 0,
        progress: Math.min(100, Math.round((emotionAccuracy / 80) * 100)),
      },
      {
        title: "Dedicated Learner",
        description: "Completed 10 practice sessions",
        earned: totalSessions >= 10,
        progress: Math.min(100, Math.round((totalSessions / 10) * 100)),
      },
      {
        title: "Line-Perfect",
        description: "Achieved 90% average line accuracy",
        earned: lineAccuracy >= 90 && totalSessions > 0,
        progress: Math.min(100, Math.round((lineAccuracy / 90) * 100)),
      },
      {
        title: "Stage Standout",
        description: "Score 90% or higher on a scene",
        earned: bestScore >= 90,
        progress: Math.min(100, Math.round((bestScore / 90) * 100)),
      },
    ]

    return {
      totalSessions,
      averageScore,
      emotionAccuracy,
      bestScore,
      rank,
      memberYear,
      skillData,
      activityData,
      achievements,
      recentRecordings: sessions.slice(0, 5),
    }
  }, [sessions, tracker, user?.createdAt])

  const handleSave = async () => {
    setError("")
    setSuccess("")

    if (formData.newPassword && formData.newPassword !== formData.confirmPassword) {
      setError("New passwords do not match")
      return
    }

    const updates: { name?: string; email?: string; newPassword?: string; currentPassword?: string } = {}
    if (formData.name !== user?.name) updates.name = formData.name
    if (formData.email !== user?.email) updates.email = formData.email
    if (formData.newPassword) {
      updates.newPassword = formData.newPassword
      updates.currentPassword = formData.currentPassword
    }

    if (Object.keys(updates).length === 0) {
      setIsEditing(false)
      return
    }

    setIsSaving(true)
    const result = await updateProfile(updates)
    setIsSaving(false)

    if (result.error) {
      setError(result.error)
      return
    }

    setSuccess("Profile updated successfully!")
    setIsEditing(false)
    setFormData((prev) => ({ ...prev, currentPassword: "", newPassword: "", confirmPassword: "" }))
    setTimeout(() => setSuccess(""), 3000)
  }

  const handleCancel = () => {
    setIsEditing(false)
    setError("")
    setFormData({
      name: user?.name || "",
      email: user?.email || "",
      currentPassword: "",
      newPassword: "",
      confirmPassword: "",
    })
  }

  const getActivityColor = (count: number) => {
    if (count === 0) return "bg-white/5 border-white/5"
    if (count === 1) return "bg-spot-500/20 border-spot-500/20"
    if (count === 2) return "bg-spot-500/40 border-spot-500/30"
    if (count === 3) return "bg-spot-500/60 border-spot-500/40"
    return "bg-spot-500 border-spot-400 shadow-[0_0_10px_rgba(168,85,247,0.4)]"
  }

  return (
    <div className="space-y-6">
      {/* Header */}
      <div>
        <h1 className="font-display text-4xl text-bone">Profile Dashboard</h1>
        <p className="text-white/50">Manage your settings and track your acting journey</p>
      </div>

      <div className="grid lg:grid-cols-3 gap-6">
        {/* Left Column: Profile Card, Heatmap & Achievements */}
        <div className="lg:col-span-2 space-y-6">
          <div className="p-6 rounded-2xl bg-white/5 backdrop-blur-xl border border-white/10 relative overflow-hidden">
            <div className="absolute top-0 right-0 w-64 h-64 bg-spot-500/10 rounded-full blur-[80px] -translate-y-1/2 translate-x-1/2 pointer-events-none" />

            <div className="mb-6 relative z-10">
              <h2 className="font-display text-xl text-bone">Personal Information</h2>
              <p className="text-sm text-white/40">Update your profile details</p>
            </div>

            {error && (
              <div className="flex items-center gap-2 p-3 mb-4 rounded-xl bg-red-500/10 border border-red-500/20 text-red-400 text-sm relative z-10">
                <AlertCircle className="w-4 h-4 shrink-0" />
                {error}
              </div>
            )}
            {success && (
              <div className="flex items-center gap-2 p-3 mb-4 rounded-xl bg-emerald-500/10 border border-emerald-500/20 text-emerald-400 text-sm relative z-10">
                <CheckCircle className="w-4 h-4 shrink-0" />
                {success}
              </div>
            )}

            <div className="space-y-6 relative z-10">
              {/* Avatar & Basic Info */}
              <div className="flex flex-col sm:flex-row items-center sm:items-start gap-6">
                <div className="relative group">
                  <Avatar className="w-28 h-28 border-[3px] border-spot-500/30 shadow-[0_0_30px_rgba(168,85,247,0.15)] transition-all duration-300 group-hover:border-spot-500/60">
                    <AvatarImage src="/placeholder-avatar.jpg" />
                    <AvatarFallback className="text-3xl bg-gradient-to-br from-spot-600 to-spot-600 text-white font-bold">
                      {initials}
                    </AvatarFallback>
                  </Avatar>
                  <div className="absolute bottom-1 right-1 p-2.5 bg-gradient-to-br from-spot-300 to-spot-600 text-white rounded-full shadow-lg">
                    <Camera className="w-4 h-4" />
                  </div>
                </div>
                <div className="text-center sm:text-left flex-1">
                  <h3 className="text-2xl font-bold text-white mb-1">{user?.name || "User"}</h3>
                  <p className="text-white/60 mb-3 flex items-center justify-center sm:justify-start gap-2">
                    <Mail className="w-4 h-4" />
                    {user?.email || ""}
                  </p>
                  <div className="flex flex-wrap justify-center sm:justify-start gap-2">
                    <Badge className="bg-spot-500/10 text-spot-400 border border-spot-500/20 px-3 py-1">
                      <Target className="w-3 h-3 mr-1" />
                      {stats.rank}
                    </Badge>
                    <Badge className="bg-cyan-500/10 text-cyan-400 border border-cyan-500/20 px-3 py-1 capitalize">
                      <User className="w-3 h-3 mr-1" />
                      {user?.role || "student"}
                    </Badge>
                    <Badge className="bg-emerald-500/10 text-emerald-400 border border-emerald-500/20 px-3 py-1">
                      <Calendar className="w-3 h-3 mr-1" />
                      Since {stats.memberYear}
                    </Badge>
                  </div>
                </div>
              </div>

              {/* Form Fields */}
              <div className="grid gap-5 pt-4 border-t border-white/5">
                <div className="grid sm:grid-cols-2 gap-5">
                  <div className="space-y-2">
                    <Label htmlFor="name" className="text-white/70">Full Name</Label>
                    <div className="relative">
                      <User className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-white/30" />
                      <Input
                        id="name"
                        value={formData.name}
                        onChange={(e) => setFormData({ ...formData, name: e.target.value })}
                        disabled={!isEditing}
                        className="pl-11 bg-white/5 border-white/10 text-white disabled:text-white/50 disabled:opacity-70 rounded-xl h-11 focus:border-spot-500/50"
                      />
                    </div>
                  </div>
                  <div className="space-y-2">
                    <Label htmlFor="email" className="text-white/70">Email Address</Label>
                    <div className="relative">
                      <Mail className="absolute left-3.5 top-1/2 -translate-y-1/2 w-4 h-4 text-white/30" />
                      <Input
                        id="email"
                        type="email"
                        value={formData.email}
                        onChange={(e) => setFormData({ ...formData, email: e.target.value })}
                        disabled={!isEditing}
                        className="pl-11 bg-white/5 border-white/10 text-white disabled:text-white/50 disabled:opacity-70 rounded-xl h-11 focus:border-spot-500/50"
                      />
                    </div>
                  </div>
                </div>

                {isEditing && (
                  <div className="bg-black/20 p-5 rounded-xl border border-white/5 mt-2">
                    <h4 className="font-medium text-white mb-4 flex items-center gap-2">
                      <Lock className="w-4 h-4 text-spot-400" />
                      Change Password
                    </h4>
                    <div className="grid gap-4">
                      <div className="space-y-2">
                        <Label htmlFor="currentPassword" className="text-white/70">Current Password</Label>
                        <Input
                          id="currentPassword"
                          type="password"
                          value={formData.currentPassword}
                          onChange={(e) => setFormData({ ...formData, currentPassword: e.target.value })}
                          className="bg-white/5 border-white/10 text-white rounded-xl h-11 focus:border-spot-500/50"
                          placeholder="Required to change password"
                        />
                      </div>
                      <div className="grid sm:grid-cols-2 gap-4">
                        <div className="space-y-2">
                          <Label htmlFor="newPassword" className="text-white/70">New Password</Label>
                          <Input
                            id="newPassword"
                            type="password"
                            value={formData.newPassword}
                            onChange={(e) => setFormData({ ...formData, newPassword: e.target.value })}
                            className="bg-white/5 border-white/10 text-white rounded-xl h-11 focus:border-spot-500/50"
                            placeholder="Min. 6 characters"
                          />
                        </div>
                        <div className="space-y-2">
                          <Label htmlFor="confirmPassword" className="text-white/70">Confirm New Password</Label>
                          <Input
                            id="confirmPassword"
                            type="password"
                            value={formData.confirmPassword}
                            onChange={(e) => setFormData({ ...formData, confirmPassword: e.target.value })}
                            className="bg-white/5 border-white/10 text-white rounded-xl h-11 focus:border-spot-500/50"
                          />
                        </div>
                      </div>
                    </div>
                  </div>
                )}
              </div>

              {/* Actions */}
              <div className="flex justify-end gap-3 pt-2">
                {isEditing ? (
                  <>
                    <Button variant="outline" onClick={handleCancel} disabled={isSaving} className="border-white/10 text-white/60 hover:text-white hover:bg-white/5 rounded-xl px-6">
                      Cancel
                    </Button>
                    <Button onClick={handleSave} disabled={isSaving} className="bg-gradient-to-b from-spot-300 to-spot-500 !text-stage-950 hover:from-spot-200 hover:to-spot-400 text-white rounded-xl shadow-lg shadow-spot-500/25 px-6">
                      <Save className="w-4 h-4 mr-2" />
                      {isSaving ? "Saving..." : "Save Changes"}
                    </Button>
                  </>
                ) : (
                  <Button onClick={() => setIsEditing(true)} className="bg-gradient-to-b from-spot-300 to-spot-500 !text-stage-950 hover:from-spot-200 hover:to-spot-400 text-white rounded-xl shadow-lg shadow-spot-500/25 px-6">
                    Edit Profile
                  </Button>
                )}
              </div>
            </div>
          </div>

          {/* Activity Heatmap */}
          <div className="p-6 rounded-2xl bg-white/5 backdrop-blur-xl border border-white/10">
            <div className="flex items-center justify-between mb-6">
              <div className="flex items-center gap-2">
                <Activity className="w-5 h-5 text-emerald-400" />
                <h2 className="font-display text-xl text-bone">Activity Heatmap</h2>
              </div>
              <span className="text-sm text-white/50">Last 30 days</span>
            </div>

            <div className="overflow-x-auto pb-2">
              <div className="flex flex-wrap gap-1.5 min-w-[500px]">
                {stats.activityData.map((day, i) => (
                  <div
                    key={i}
                    title={`${day.date.toDateString()}: ${day.count} ${day.count === 1 ? "session" : "sessions"}`}
                    className={`w-[calc(100%/15-6px)] aspect-square rounded-md border ${getActivityColor(day.count)} transition-all hover:scale-110 cursor-help`}
                  />
                ))}
              </div>
            </div>
            <div className="flex items-center justify-end gap-2 mt-4 text-xs text-white/40">
              <span>Less</span>
              <div className="flex gap-1.5">
                {[0, 1, 2, 3, 4].map((i) => (
                  <div key={i} className={`w-3 h-3 rounded-sm border ${getActivityColor(i)}`} />
                ))}
              </div>
              <span>More</span>
            </div>
          </div>

          {/* Achievements */}
          <div className="p-6 rounded-2xl bg-white/5 backdrop-blur-xl border border-white/10">
            <div className="flex items-center justify-between mb-6">
              <div className="flex items-center gap-2">
                <Award className="w-5 h-5 text-orange-400" />
                <h2 className="font-display text-xl text-bone">Achievements</h2>
              </div>
              <span className="text-sm font-medium text-orange-400 bg-orange-500/10 px-3 py-1 rounded-full border border-orange-500/20">
                {stats.achievements.filter((a) => a.earned).length} / {stats.achievements.length} Unlocked
              </span>
            </div>

            <div className="grid sm:grid-cols-2 gap-4">
              {stats.achievements.map((achievement, index) => (
                <div
                  key={index}
                  className={`p-4 rounded-xl border relative overflow-hidden group ${
                    achievement.earned
                      ? "bg-gradient-to-br from-spot-500/10 to-transparent border-spot-500/20"
                      : "bg-white/[0.02] border-white/5"
                  }`}
                >
                  {achievement.earned && (
                    <div className="absolute top-0 right-0 w-16 h-16 bg-gradient-to-bl from-spot-500/20 to-transparent rounded-bl-full pointer-events-none" />
                  )}

                  <div className="flex items-start gap-4">
                    <div
                      className={`w-12 h-12 rounded-xl flex items-center justify-center shrink-0 shadow-inner ${
                        achievement.earned
                          ? "bg-gradient-to-br from-spot-300 to-spot-600 text-white shadow-spot-500/20"
                          : "bg-white/5 text-white/20"
                      }`}
                    >
                      <Award className={`w-6 h-6 ${!achievement.earned && "opacity-50 grayscale"}`} />
                    </div>
                    <div className="flex-1 min-w-0">
                      <p className={`font-semibold truncate ${achievement.earned ? "text-white" : "text-white/60"}`}>
                        {achievement.title}
                      </p>
                      <p className="text-xs text-white/40 mt-1 line-clamp-2">{achievement.description}</p>

                      {!achievement.earned && (
                        <div className="mt-3">
                          <div className="flex justify-between text-[10px] text-white/40 mb-1">
                            <span>Progress</span>
                            <span>{achievement.progress}%</span>
                          </div>
                          <div className="h-1.5 bg-white/5 rounded-full overflow-hidden">
                            <div
                              className="h-full bg-gradient-to-r from-orange-500/50 to-orange-400 rounded-full"
                              style={{ width: `${achievement.progress}%` }}
                            />
                          </div>
                        </div>
                      )}
                    </div>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </div>

        {/* Right Column: Stats & Recent Practice */}
        <div className="space-y-6">
          {/* Radar Chart (Skills Breakdown) */}
          <div className="p-6 rounded-2xl bg-white/5 backdrop-blur-xl border border-white/10">
            <div className="flex items-center gap-2 mb-2">
              <TrendingUp className="w-5 h-5 text-spot-400" />
              <h2 className="font-display text-xl text-bone">Skill Breakdown</h2>
            </div>
            <p className="text-xs text-white/40 mb-6">Based on AI analysis across your sessions</p>

            <div className="h-64 w-full relative">
              <ResponsiveContainer width="100%" height="100%">
                <RadarChart cx="50%" cy="50%" outerRadius="70%" data={stats.skillData}>
                  <PolarGrid stroke="rgba(255,255,255,0.1)" />
                  <PolarAngleAxis
                    dataKey="subject"
                    tick={{ fill: "rgba(255,255,255,0.6)", fontSize: 10, fontWeight: 500 }}
                  />
                  <PolarRadiusAxis angle={30} domain={[0, 100]} tick={false} axisLine={false} />
                  <Tooltip
                    contentStyle={{ backgroundColor: "#12162a", borderColor: "rgba(255,255,255,0.1)", borderRadius: "8px" }}
                    itemStyle={{ color: "#a855f7" }}
                  />
                  <Radar name="Skills" dataKey="A" stroke="#a855f7" fill="#a855f7" fillOpacity={0.4} />
                </RadarChart>
              </ResponsiveContainer>
              <div className="absolute top-1/2 left-1/2 -translate-x-1/2 -translate-y-1/2 w-24 h-24 bg-spot-500/20 rounded-full blur-[40px] pointer-events-none" />
            </div>
          </div>

          {/* Performance Summary Stats */}
          <div className="p-6 rounded-2xl bg-white/5 backdrop-blur-xl border border-white/10">
            <h2 className="font-display text-xl text-bone mb-6">Overall Stats</h2>

            <div className="grid grid-cols-2 gap-4 mb-6">
              <div className="p-4 rounded-xl bg-gradient-to-br from-spot-400/10 to-spot-600/10 border border-spot-500/20 text-center">
                <span className="text-3xl font-bold text-white block mb-1 tabular-nums">
                  {stats.averageScore}
                  <span className="text-lg text-white/50">%</span>
                </span>
                <span className="text-xs text-spot-300 font-medium tracking-wide uppercase">Avg Score</span>
              </div>
              <div className="p-4 rounded-xl bg-gradient-to-br from-cyan-500/10 to-emerald-500/10 border border-cyan-500/20 text-center">
                <span className="text-3xl font-bold text-white block mb-1 tabular-nums">
                  {stats.emotionAccuracy}
                  <span className="text-lg text-white/50">%</span>
                </span>
                <span className="text-xs text-cyan-300 font-medium tracking-wide uppercase">Emotion Acc</span>
              </div>
            </div>

            <div className="space-y-4">
              <div className="flex items-center justify-between p-3 rounded-lg bg-white/[0.03] border border-white/5">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-white/5 rounded-lg">
                    <Video className="w-4 h-4 text-white/60" />
                  </div>
                  <span className="text-sm text-white/70">Total Practice Sessions</span>
                </div>
                <span className="font-bold text-white text-lg tabular-nums">{stats.totalSessions}</span>
              </div>

              <div className="flex items-center justify-between p-3 rounded-lg bg-white/[0.03] border border-white/5">
                <div className="flex items-center gap-3">
                  <div className="p-2 bg-white/5 rounded-lg">
                    <Target className="w-4 h-4 text-white/60" />
                  </div>
                  <span className="text-sm text-white/70">Best Scene Score</span>
                </div>
                <span className="font-bold text-white text-lg tabular-nums">{stats.bestScore}%</span>
              </div>
            </div>
          </div>

          {/* Recent Practice */}
          <div className="p-6 rounded-2xl bg-white/5 backdrop-blur-xl border border-white/10">
            <div className="flex items-center justify-between mb-6">
              <h2 className="font-display text-xl text-bone">Recent Practice</h2>
              <Link href="/dashboard/analysis">
                <Button variant="link" className="text-spot-400 h-auto p-0 text-xs">
                  View all
                </Button>
              </Link>
            </div>

            {stats.recentRecordings.length === 0 ? (
              <p className="text-sm text-white/40 text-center py-6">
                No sessions recorded yet.{" "}
                <Link href="/dashboard/scripts" className="text-spot-300 underline">
                  Practice a scene
                </Link>
              </p>
            ) : (
              <div className="space-y-3">
                {stats.recentRecordings.map((recording) => (
                  <Link
                    key={recording._id}
                    href={`/dashboard/analysis?sessionId=${recording._id}`}
                    className="group p-3 rounded-xl bg-white/[0.02] border border-white/5 hover:border-spot-500/30 hover:bg-white/5 transition-all flex gap-3"
                  >
                    <div className="w-14 h-12 bg-black/40 rounded-lg flex items-center justify-center shrink-0 border border-white/10 relative overflow-hidden">
                      <Play className="w-4 h-4 text-white/80 group-hover:text-white group-hover:scale-110 transition-all" fill="currentColor" />
                    </div>
                    <div className="flex-1 min-w-0 flex flex-col justify-center">
                      <p className="text-sm font-medium text-white truncate">{recording.scriptTitle}</p>
                      <div className="flex items-center justify-between mt-1">
                        <span className="text-xs text-white/40">{formatRelativeDate(recording.createdAt)}</span>
                        <div className="flex items-center gap-2">
                          <span className="text-[10px] px-1.5 py-0.5 rounded uppercase tracking-wider bg-white/10 text-white/60">
                            {recording.dominantEmotion}
                          </span>
                          <span className="text-xs font-semibold text-emerald-400 tabular-nums">
                            {recording.overallScore}%
                          </span>
                        </div>
                      </div>
                    </div>
                  </Link>
                ))}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  )
}
