// All Gemini calls for the AI Coach live here (official @google/genai SDK), so the
// provider can be swapped in one place. Server-only: GEMINI_API_KEY never reaches the browser.
//
//   GEMINI_API_KEY        required
//   LLM_MODEL             coach model                    (default gemini-3.5-flash)
//   LLM_CLASSIFIER_MODEL  topic filter and output check  (default gemini-3.5-flash-lite)
//   LLM_FALLBACK_MODEL    used when a model is overloaded, unreachable or rate limited (default gemini-3.1-flash-lite)
import { GoogleGenAI, type Content, type GenerateContentParameters, type GenerateContentResponse } from "@google/genai"
import { CLASSIFIER_SYSTEM_PROMPT, CONTEXT_ACK, CONTEXT_PREAMBLE, OUTPUT_CHECK_SYSTEM_PROMPT } from "./prompts"

export type Turn = { role: "user" | "assistant"; content: string }

export const FILTER_TIMEOUT_MS = 10_000 // topic filter / output check, per attempt
export const COACH_TIMEOUT_MS = 40_000 // whole streamed coach reply, per attempt
export const FIRST_TOKEN_TIMEOUT_MS = 15_000 // no first chunk by then: give up on that model (fallback gets a turn)
const COACH_MAX_TOKENS = 3000 // room for thinking tokens, so replies are never cut off

export type LLMErrorKind = "config" | "rate_limit" | "invalid_key" | "client" | "unavailable" | "network" | "empty" | "aborted"

/** A provider failure with a message that is safe to show the user. */
export class LLMError extends Error {
  kind: LLMErrorKind
  userMessage: string
  constructor(kind: LLMErrorKind, userMessage: string) {
    super(`${kind}: ${userMessage}`)
    this.kind = kind
    this.userMessage = userMessage
  }
}

/** The part of the SDK we use; tests pass a fake with the same shape. */
export interface ModelsApi {
  generateContent(params: GenerateContentParameters): Promise<GenerateContentResponse>
  generateContentStream(params: GenerateContentParameters): Promise<AsyncGenerator<GenerateContentResponse>>
}

export function getModelNames() {
  return {
    coach: process.env.LLM_MODEL || "gemini-3.5-flash",
    classifier: process.env.LLM_CLASSIFIER_MODEL || "gemini-3.5-flash-lite",
    fallback: process.env.LLM_FALLBACK_MODEL || "gemini-3.1-flash-lite",
  }
}

let cachedModels: ModelsApi | null = null
function defaultModels(): ModelsApi {
  if (!cachedModels) {
    const apiKey = process.env.GEMINI_API_KEY
    if (!apiKey) throw new LLMError("config", "The AI Coach is not configured yet (missing GEMINI_API_KEY).")
    cachedModels = new GoogleGenAI({ apiKey }).models
  }
  return cachedModels
}

const RETRYABLE: LLMErrorKind[] = ["unavailable", "network", "rate_limit"]

export function toLLMError(err: unknown, signal?: AbortSignal): LLMError {
  if (err instanceof LLMError) return err
  const e = mapError(err, signal)
  e.cause = err // kept for server logs only
  return e
}

function mapError(err: unknown, signal?: AbortSignal): LLMError {
  if (signal?.aborted) return new LLMError("aborted", "Stopped.")
  const status = typeof (err as { status?: unknown })?.status === "number" ? (err as { status: number }).status : 0
  if (status === 429) return new LLMError("rate_limit", "The AI Coach is busy right now. Please wait a minute and try again.")
  if (status === 401 || status === 403) return new LLMError("invalid_key", "The AI Coach is not configured correctly (API key rejected).")
  if (status >= 400 && status < 500) return new LLMError("client", "The AI Coach couldn't handle that request. Please try again.")
  if (status >= 500) return new LLMError("unavailable", "The AI Coach is temporarily unavailable. Please try again shortly.")
  return new LLMError("network", "Couldn't reach the AI Coach. Check your connection and try again.") // network errors, timeouts
}

function anySignal(signals: (AbortSignal | undefined)[]): AbortSignal {
  return AbortSignal.any(signals.filter((s): s is AbortSignal => !!s))
}

type CallOpts = { model: string; system: string; contents: Content[] | string; temperature: number; maxTokens: number; timeoutMs: number; signal?: AbortSignal }

function params(o: CallOpts): GenerateContentParameters {
  return {
    model: o.model,
    contents: o.contents,
    config: {
      systemInstruction: o.system,
      temperature: o.temperature,
      maxOutputTokens: o.maxTokens,
      // minimal thinking: the first token arrives fast, and short verdicts aren't eaten by thoughts
      thinkingConfig: { thinkingLevel: "MINIMAL" as never },
      abortSignal: anySignal([o.signal, AbortSignal.timeout(o.timeoutMs)]),
      // one attempt per model; our own fallback handles overload, so latency stays bounded
      httpOptions: { retryOptions: { attempts: 1 } },
    },
  }
}

/** Models to try, in order: the requested one, then the fallback (if different). */
function attemptOrder(model: string) {
  const { fallback } = getModelNames()
  return fallback && fallback !== model ? [model, fallback] : [model]
}

/** One-shot call; if the model is overloaded, unreachable or rate limited, try the fallback model once. */
async function call(o: CallOpts, models: ModelsApi): Promise<string> {
  const order = attemptOrder(o.model)
  for (let i = 0; ; i++) {
    try {
      const res = await models.generateContent(params({ ...o, model: order[i] }))
      return (res.text ?? "").trim()
    } catch (e) {
      const err = toLLMError(e, o.signal)
      if (i + 1 >= order.length || !RETRYABLE.includes(err.kind)) throw err
    }
  }
}

/** 'OFF.', ' off ', '**OFF**' -> 'OFF' */
export function verdict(answer: string): string {
  return answer.replace(/[^a-z]/gi, "").toUpperCase()
}

/** false only if the classifier answers OFF; any other answer counts as on-topic (lenient). Throws LLMError on API failure. */
export async function classifyTopic(message: string, history: Turn[], opts: { signal?: AbortSignal; models?: ModelsApi } = {}): Promise<boolean> {
  const transcript = history.slice(-6).map((t) => `${t.role}: ${t.content.slice(0, 400)}`).join("\n")
  const prompt = (transcript ? `Previous messages:\n${transcript}\n\n` : "") + `Latest user message:\n${message}`
  const answer = await call(
    { model: getModelNames().classifier, system: CLASSIFIER_SYSTEM_PROMPT, contents: prompt, temperature: 0, maxTokens: 5, timeoutMs: FILTER_TIMEOUT_MS, signal: opts.signal },
    opts.models ?? defaultModels(),
  )
  return verdict(answer) !== "OFF"
}

/** false only if the checker answers FAIL (lenient). Throws LLMError on API failure; the caller blocks on that. */
export async function checkReply(message: string, reply: string, opts: { signal?: AbortSignal; models?: ModelsApi } = {}): Promise<boolean> {
  const answer = await call(
    { model: getModelNames().classifier, system: OUTPUT_CHECK_SYSTEM_PROMPT, contents: `User message:\n${message}\n\nCoach reply:\n${reply}`, temperature: 0, maxTokens: 5, timeoutMs: FILTER_TIMEOUT_MS, signal: opts.signal },
    opts.models ?? defaultModels(),
  )
  return verdict(answer) !== "FAIL"
}

/** Chat history -> Gemini contents. The actor data goes in its own message pair, before the chat. */
export function buildCoachContents(context: unknown, history: Turn[], message: string): Content[] {
  const contents: Content[] = [
    { role: "user", parts: [{ text: CONTEXT_PREAMBLE + JSON.stringify(context) }] },
    { role: "model", parts: [{ text: CONTEXT_ACK }] },
  ]
  for (const t of history) {
    const text = t.content.trim()
    if (text) contents.push({ role: t.role === "assistant" ? "model" : "user", parts: [{ text }] })
  }
  contents.push({ role: "user", parts: [{ text: message }] })
  return contents
}

/**
 * Streams the coach reply as text chunks. If the main model fails before the first chunk
 * (overloaded, unreachable, rate limited), it retries once on the fallback model.
 * A failure after the first chunk is thrown as-is, so the caller keeps the partial text.
 */
export async function* streamCoachReply(args: {
  system: string
  context: unknown
  history: Turn[]
  message: string
  signal?: AbortSignal
  models?: ModelsApi
  firstTokenTimeoutMs?: number
}): AsyncGenerator<string> {
  const models = args.models ?? defaultModels()
  const contents = buildCoachContents(args.context, args.history, args.message)
  const order = attemptOrder(getModelNames().coach)
  for (let i = 0; ; i++) {
    let started = false
    const firstToken = new AbortController()
    const timer = setTimeout(() => firstToken.abort(), args.firstTokenTimeoutMs ?? FIRST_TOKEN_TIMEOUT_MS)
    const signal = anySignal([args.signal, firstToken.signal])
    try {
      const stream = await models.generateContentStream(
        params({ model: order[i], system: args.system, contents, temperature: 0.6, maxTokens: COACH_MAX_TOKENS, timeoutMs: COACH_TIMEOUT_MS, signal }),
      )
      for await (const chunk of stream) {
        if (signal.aborted) throw new Error("aborted")
        const text = chunk.text
        if (text) {
          started = true
          clearTimeout(timer)
          yield text
        }
      }
      return
    } catch (e) {
      const err = toLLMError(e, args.signal) // a first-token timeout counts as "network": the fallback is tried
      if (started || i + 1 >= order.length || !RETRYABLE.includes(err.kind)) throw err
    } finally {
      clearTimeout(timer)
    }
  }
}
