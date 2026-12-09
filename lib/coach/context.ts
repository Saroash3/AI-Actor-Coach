// Builds the AI Coach's data block from the actor's saved sessions (MongoDB:
// PerformanceSession + ProgressTracker). Pure function, so it can be tested
// without a database. Only real stored values are passed on; anything missing
// stays null so the coach says "no data" instead of guessing.

export interface StoredLine {
  speaker?: string
  scriptText?: string
  targetTop?: string | null
  achievedTop?: string | null
  faceTop?: string | null
  total?: number | null
}

export interface StoredSession {
  createdAt?: string | Date
  scriptTitle?: string
  sceneTitle?: string
  duration?: number
  overallScore?: number | null
  emotionScore?: number | null
  voiceScore?: number | null
  accuracyScore?: number | null
  faceScore?: number | null
  lineCount?: number
  dominantEmotion?: string | null
  paceWpm?: number | null
  pitchRangeSt?: number | null
  loudnessVarDb?: number | null
  pauseShare?: number | null
  lines?: StoredLine[]
  recommendations?: unknown[]
  strongestLine?: { scriptText?: string; total?: number } | null
  weakestLine?: { scriptText?: string; total?: number } | null
}

export interface StoredTracker {
  totalSessions?: number
  averageScore?: number
  bestScore?: number
  emotionAccuracy?: number
  lastSessionAt?: string | Date
}

const num = (v: unknown): number | null => (typeof v === "number" && Number.isFinite(v) ? Math.round(v * 10) / 10 : null)
const day = (d: unknown): string | null => {
  if (!d) return null
  const date = new Date(d as string)
  return Number.isNaN(date.getTime()) ? null : date.toISOString().slice(0, 10)
}
const clip = (s: unknown, n = 160): string | null => (typeof s === "string" && s.trim() ? s.trim().slice(0, n) : null)

function recommendationText(r: unknown): string | null {
  if (typeof r === "string") return clip(r, 240)
  if (r && typeof r === "object") {
    // stored shape (lib/performance-scoring.ts Recommendation): { title, detail, exercise }
    const o = r as Record<string, unknown>
    const parts = [o.title, o.detail, o.exercise ? `Exercise: ${o.exercise}` : null].filter((p) => typeof p === "string" && p.trim())
    return parts.length ? clip(parts.join(" - "), 300) : null
  }
  return null
}

function summary(s: StoredSession) {
  return {
    date: day(s.createdAt),
    script: clip(s.scriptTitle, 80),
    scene: clip(s.sceneTitle, 80),
    overall: num(s.overallScore),
    emotion_match: num(s.emotionScore),
    voice: num(s.voiceScore),
    line_accuracy: num(s.accuracyScore),
    face_expression: num(s.faceScore),
  }
}

export function buildCoachContext(
  name: string | null | undefined,
  sessions: StoredSession[],      // newest first
  tracker: StoredTracker | null,
  goals: string[] | null = null,  // no goals are stored in the app yet
) {
  const latest = sessions[0]
  const notes: string[] = []
  if (!latest) notes.push("The actor has not recorded any practice sessions yet. There are no scores.")
  if (!goals || goals.length === 0) notes.push("The actor has not saved any acting goals in the app. Ask about them if relevant.")
  notes.push("Scores are 0-100. null means that part was not measured in that session.")

  const lineComparisons = (latest?.lines ?? []).slice(0, 12).map((l) => ({
    line: clip(l.scriptText, 120),
    target_emotion: l.targetTop ?? null,
    detected_voice_emotion: l.achievedTop ?? null,
    detected_face_emotion: l.faceTop ?? null,
    line_score: num(l.total),
  }))

  const previous = sessions.slice(1, 6).map(summary)
  const overallSeries = sessions.slice(0, 6).map((s) => num(s.overallScore)).filter((v): v is number => v !== null).reverse()

  return {
    actor: { name: clip(name, 60) },
    has_sessions: Boolean(latest),
    latest_session: latest
      ? {
          ...summary(latest),
          duration_seconds: num(latest.duration),
          lines_performed: num(latest.lineCount),
          dominant_detected_emotion: latest.dominantEmotion ?? null,
          pace_words_per_minute: num(latest.paceWpm),
          pitch_range_semitones: num(latest.pitchRangeSt),
          loudness_variation_db: num(latest.loudnessVarDb),
          pause_share: num(latest.pauseShare),
          target_vs_detected_by_line: lineComparisons,
          strongest_line: latest.strongestLine ? { line: clip(latest.strongestLine.scriptText, 120), score: num(latest.strongestLine.total) } : null,
          weakest_line: latest.weakestLine ? { line: clip(latest.weakestLine.scriptText, 120), score: num(latest.weakestLine.total) } : null,
          app_recommendations: (latest.recommendations ?? []).map(recommendationText).filter(Boolean).slice(0, 5),
        }
      : null,
    previous_sessions: previous,
    trend: {
      overall_scores_oldest_to_newest: overallSeries,
      sessions_compared: overallSeries.length,
    },
    progress_totals: tracker
      ? {
          total_sessions: num(tracker.totalSessions),
          average_overall: num(tracker.averageScore),
          best_overall: num(tracker.bestScore),
          average_emotion_match: num(tracker.emotionAccuracy),
          last_session_date: day(tracker.lastSessionAt),
        }
      : null,
    goals: goals && goals.length ? goals : null,
    notes,
  }
}
