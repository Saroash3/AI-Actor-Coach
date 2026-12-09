// The AI Coach pipeline, as a stream of events:
//   topic gate (concurrent with the coach stream) -> coach tokens -> output check
//
// The classifier and the coach stream start at the same time. Coach tokens are held back
// until the classifier answers: ON releases them, OFF cancels the coach and sends one
// `replace` with the fixed redirect, so no coach text leaks. The output check needs the
// full reply, so it runs after streaming; a FAIL (or a failed check) sends `replace`.
import { COACH_SYSTEM_PROMPT, OFF_TOPIC_REPLY } from "./prompts"
import { LLMError, type Turn } from "./gemini"

export type CoachEvent =
  | { type: "token"; text: string }
  | { type: "replace"; text: string }
  | { type: "done" }
  | { type: "error"; message: string }

/** The three model calls the pipeline needs. Real ones live in ./gemini; tests pass fakes. */
export interface CoachLLM {
  classifyTopic(message: string, history: Turn[], opts: { signal?: AbortSignal }): Promise<boolean>
  streamCoachReply(args: { system: string; context: unknown; history: Turn[]; message: string; signal?: AbortSignal }): AsyncIterable<string>
  checkReply(message: string, reply: string, opts: { signal?: AbortSignal }): Promise<boolean>
}

const EMPTY_REPLY = "The AI Coach didn't return an answer. Please try again."
const TOO_SLOW = "The AI Coach is taking too long to answer right now. Please try again in a moment."
export const DEADLINE_MS = 55_000 // whole answer, so it always ends inside the route's 60 s limit
const describe = (e: unknown) => {
  const cause = (e as { cause?: { name?: string; status?: number; message?: string } })?.cause
  const why = cause ? ` (${cause.status ?? cause.name ?? ""} ${String(cause.message ?? "").slice(0, 80)})` : ""
  return `${(e as Error)?.message?.slice(0, 120)}${why}`
}
const userMessage = (e: unknown) =>
  e instanceof LLMError ? e.userMessage : "The AI Coach is temporarily unavailable. Please try again shortly."

export async function* runCoach(args: {
  message: string
  history: Turn[]
  context: unknown
  llm: CoachLLM
  signal?: AbortSignal
  deadlineMs?: number
}): AsyncGenerator<CoachEvent> {
  const { message, history, context, llm } = args
  const userGone = () => !!args.signal?.aborted
  const deadline = AbortSignal.timeout(args.deadlineMs ?? DEADLINE_MS)
  const llmSignal = AbortSignal.any([deadline, ...(args.signal ? [args.signal] : [])])
  const coachAbort = new AbortController()
  const signal = AbortSignal.any([llmSignal, coachAbort.signal])
  const failure = (e: unknown) => (deadline.aborted ? TOO_SLOW : userMessage(e))

  // 1. Start the topic gate and the coach stream together
  const gate = llm.classifyTopic(message, history, { signal: llmSignal }).then(
    (on) => ({ ok: true as const, on }),
    (error: unknown) => ({ ok: false as const, error }),
  )

  const queue: string[] = []
  let coachDone = false
  let coachError: unknown = null
  let wake: (() => void) | null = null
  const notify = () => {
    const w = wake
    wake = null
    w?.()
  }
  const pump = (async () => {
    try {
      for await (const chunk of llm.streamCoachReply({ system: COACH_SYSTEM_PROMPT, context, history, message, signal })) {
        if (signal.aborted) break
        queue.push(chunk)
        notify()
      }
    } catch (e) {
      coachError = e
    } finally {
      coachDone = true
      notify()
    }
  })()

  try {
    // 2. Wait for the gate; coach tokens stay buffered meanwhile
    const result = await gate
    if (userGone()) return
    if ("error" in result) {
      // classifier error: same as before, ask the user to try again
      console.warn("[coach] topic filter failed:", describe(result.error))
      yield { type: "error", message: failure(result.error) }
      return
    }
    if (!("on" in result) || !result.on) {
      yield { type: "replace", text: OFF_TOPIC_REPLY }
      yield { type: "done" }
      return
    }

    // 3. Release coach tokens as they arrive
    let full = ""
    for (;;) {
      if (queue.length) {
        const text = queue.shift()!
        full += text
        yield { type: "token", text }
        continue
      }
      if (coachDone) break
      await new Promise<void>((resolve) => (wake = resolve))
    }
    if (userGone()) return
    if (coachError) {
      // before the first token the fallback model was already tried; mid-stream the partial text is kept
      console.warn("[coach] coach reply failed:", describe(coachError))
      yield { type: "error", message: failure(coachError) }
      return
    }
    if (!full.trim()) {
      yield { type: "error", message: EMPTY_REPLY }
      return
    }

    // 4. Output check on the full reply (lenient verdict; a failed check call still blocks)
    let passed: boolean
    try {
      passed = await llm.checkReply(message, full, { signal: llmSignal })
    } catch (e) {
      console.warn("[coach] output check failed:", describe(e))
      passed = false
    }
    if (userGone()) return
    if (!passed) yield { type: "replace", text: OFF_TOPIC_REPLY }
    yield { type: "done" }
  } finally {
    coachAbort.abort() // stops the coach stream if we left early (redirect, error, client gone)
    void pump // never rejects; not awaited so a stuck provider can't hold the response open
  }
}
