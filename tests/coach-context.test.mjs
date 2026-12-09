// Unit tests for the AI Coach data block (Node's built-in test runner). Run: npm run test:coach
import { test } from "node:test"
import assert from "node:assert/strict"
import { buildCoachContext } from "../lib/coach/context.ts"

const hasNumber = (v) => {
  if (typeof v === "number") return true
  if (Array.isArray(v)) return v.some(hasNumber)
  if (v && typeof v === "object") return Object.values(v).some(hasNumber)
  return false
}

test("no sessions: says so, and contains no scores at all", () => {
  const ctx = buildCoachContext("Test Actor", [], null)
  assert.equal(ctx.has_sessions, false)
  assert.equal(ctx.latest_session, null)
  assert.deepEqual(ctx.previous_sessions, [])
  assert.equal(ctx.progress_totals, null)
  assert.equal(ctx.goals, null)
  assert.ok(ctx.notes.some((n) => n.includes("not recorded any practice sessions")))
  // the only numbers allowed are the empty trend count
  const { trend, ...rest } = ctx
  assert.equal(hasNumber(rest), false)
  assert.deepEqual(trend.overall_scores_oldest_to_newest, [])
})

test("with sessions: uses stored values only, newest first, unmeasured stays null", () => {
  const sessions = [
    {
      createdAt: "2026-12-08T10:00:00Z", scriptTitle: "Hamlet (Demo)", sceneTitle: "Scene 1",
      overallScore: 82, emotionScore: 80, voiceScore: 70, accuracyScore: 100, faceScore: null,
      lineCount: 1, dominantEmotion: "sadness", paceWpm: 118.44,
      lines: [{ scriptText: "To be or not to be", targetTop: "sadness", achievedTop: "neutral", total: 82 }],
      recommendations: [{ title: "Lean into sadness", detail: "Your voice read neutral.", exercise: "Sigh before the line." }],
    },
    { createdAt: "2026-12-01T10:00:00Z", scriptTitle: "Titanic", sceneTitle: "Scene 3", overallScore: 64, emotionScore: 60 },
  ]
  const ctx = buildCoachContext("Test", sessions, { totalSessions: 2, averageScore: 73, bestScore: 82, emotionAccuracy: 70 })
  assert.equal(ctx.has_sessions, true)
  assert.equal(ctx.latest_session.overall, 82)
  assert.equal(ctx.latest_session.face_expression, null)
  assert.equal(ctx.latest_session.pace_words_per_minute, 118.4)
  assert.deepEqual(ctx.latest_session.target_vs_detected_by_line[0], {
    line: "To be or not to be", target_emotion: "sadness", detected_voice_emotion: "neutral", detected_face_emotion: null, line_score: 82,
  })
  assert.match(ctx.latest_session.app_recommendations[0], /Lean into sadness - Your voice read neutral\. - Exercise: Sigh/)
  assert.equal(ctx.previous_sessions.length, 1)
  assert.deepEqual(ctx.trend.overall_scores_oldest_to_newest, [64, 82])
  assert.equal(ctx.progress_totals.best_overall, 82)
})
