"use client"

import { Fragment, useCallback, useEffect, useRef, useState, type ReactNode } from "react"
import { AlertCircle, Loader2, RotateCcw, Send, Sparkles, Square, Trash2 } from "lucide-react"
import { cn } from "@/lib/utils"

type Role = "user" | "assistant"
interface Message { id: string; role: Role; content: string }
type StreamEvent = { type: "token" | "replace"; text: string } | { type: "done" } | { type: "error"; message: string }

const OPENING_MESSAGE =
  "Hi, I'm your ActorPro AI Coach. I'm here to answer all your acting-related questions: auditions, nerves, technique, careers and the industry. You'll get the most out of me for feedback on your performances, how to improve, staying motivated, and planning your acting future. What would you like to start with?"

const QUICK_ACTIONS = [
  "How did I do in my last session?",
  "How can I improve?",
  "Motivate me",
  "What should I practice next and where am I headed?",
]

const MAX_CHARS = 1000
const newId = () => Math.random().toString(36).slice(2)

// ── Minimal formatting for coach replies: paragraphs, "- " / "* " bullets, **bold**, *italic* ──
function inline(text: string): ReactNode[] {
  return text.split(/(\*\*[^*]+\*\*|\*[^*\s][^*]*\*)/g).map((part, i) => {
    if (part.length > 4 && part.startsWith("**") && part.endsWith("**")) return <strong key={i} className="font-semibold text-bone">{part.slice(2, -2)}</strong>
    if (part.length > 2 && part.startsWith("*") && part.endsWith("*")) return <em key={i} className="text-bone">{part.slice(1, -1)}</em>
    return <Fragment key={i}>{part}</Fragment>
  })
}

// While a reply is still arriving, close an unfinished **bold** / *italic* and hide a bullet
// marker that has no text yet, so the half-written markdown never flashes as raw symbols.
function settlePartialMarkdown(text: string): string {
  const lines = text.split("\n")
  const last = lines[lines.length - 1]
  if (/^\s*(?:[-*•]|\d+\.?)\s*$/.test(last)) lines[lines.length - 1] = ""
  let out = lines.join("\n")
  if (out.endsWith("*") && !out.endsWith("**")) out = out.slice(0, -1) // a lone "*" may be the start of "**"
  if ((out.match(/\*\*/g) ?? []).length % 2 === 1) out += "**"
  const tail = out.slice(out.lastIndexOf("\n") + 1).replace(/^\s*\*\s+/, "").replace(/\*\*/g, "")
  if ((tail.match(/\*/g) ?? []).length % 2 === 1) out += "*"
  return out
}

function FormattedReply({ text, streaming = false }: Readonly<{ text: string; streaming?: boolean }>) {
  if (streaming) text = settlePartialMarkdown(text)
  const blocks: ReactNode[] = []
  let bullets: string[] = []
  const flush = () => {
    if (bullets.length) {
      blocks.push(
        <ul key={`ul-${blocks.length}`} className="my-2 list-disc space-y-1 pl-5 marker:text-spot-400">
          {bullets.map((b, i) => <li key={i}>{inline(b)}</li>)}
        </ul>,
      )
      bullets = []
    }
  }
  for (const raw of text.split("\n")) {
    const line = raw.trim()
    const bullet = line.match(/^(?:[-*•]|\d+\.)\s+(.*)$/)
    if (bullet) { bullets.push(bullet[1]); continue }
    flush()
    if (line) blocks.push(<p key={`p-${blocks.length}`} className="my-1.5 first:mt-0 last:mb-0">{inline(line)}</p>)
  }
  flush()
  if (streaming) blocks.push(<span key="cursor" aria-hidden className="ml-0.5 inline-block h-4 w-[2px] translate-y-[3px] animate-pulse bg-spot-300" />)
  return <>{blocks}</>
}

// ── Bubbles ──
function CoachAvatar() {
  return (
    <div className="flex h-8 w-8 shrink-0 items-center justify-center rounded-xl bg-gradient-to-br from-spot-300 to-velvet-500 text-stage-950 shadow-[0_0_16px_-4px_rgba(235,185,74,0.7)]">
      <Sparkles className="h-4 w-4" />
    </div>
  )
}

function Bubble({ message, streaming = false }: Readonly<{ message: Message; streaming?: boolean }>) {
  const isUser = message.role === "user"
  return (
    <div className={cn("flex gap-3", isUser && "flex-row-reverse")}>
      {!isUser && <CoachAvatar />}
      <div
        data-testid={isUser ? "user-message" : "coach-reply"}
        data-streaming={streaming ? "true" : undefined}
        className={cn(
          "max-w-[85%] rounded-2xl px-4 py-3 text-sm leading-relaxed sm:max-w-[75%]",
          isUser
            ? "rounded-tr-md bg-gradient-to-b from-spot-300 to-spot-500 text-stage-950"
            : "rounded-tl-md border border-white/[0.08] bg-white/[0.04] text-bone/85",
        )}
      >
        {isUser ? <p className="whitespace-pre-wrap">{message.content}</p> : <FormattedReply text={message.content} streaming={streaming} />}
      </div>
    </div>
  )
}

function TypingIndicator() {
  return (
    <div className="flex gap-3" aria-live="polite" aria-label="AI Coach is typing">
      <CoachAvatar />
      <div className="flex items-center gap-1.5 rounded-2xl rounded-tl-md border border-white/[0.08] bg-white/[0.04] px-4 py-3.5">
        {[0, 150, 300].map((d) => (
          <span key={d} className="h-2 w-2 animate-bounce rounded-full bg-spot-300/80" style={{ animationDelay: `${d}ms` }} />
        ))}
      </div>
    </div>
  )
}

// ── Page ──
export default function AICoachPage() {
  const [messages, setMessages] = useState<Message[]>([])
  const [input, setInput] = useState("")
  const [sending, setSending] = useState(false)
  const [loadingHistory, setLoadingHistory] = useState(true)
  const [clearing, setClearing] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [failedText, setFailedText] = useState<string | null>(null)
  const [streamingId, setStreamingId] = useState<string | null>(null)
  const scrollRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const abortRef = useRef<AbortController | null>(null)
  const stickToBottom = useRef(true) // false once the user scrolls up to read

  // Load saved conversation
  useEffect(() => {
    fetch("/api/coach/history")
      .then((r) => (r.ok ? r.json() : { messages: [] }))
      .then((d) => {
        const rows: { id: string; role: string; content: string }[] = d.messages ?? []
        setMessages(rows.map((m) => ({ id: m.id, role: m.role === "assistant" ? "assistant" : "user", content: m.content })))
      })
      .catch(() => {})
      .finally(() => setLoadingHistory(false))
  }, [])

  // Auto-scroll to the newest text, unless the user has scrolled up
  useEffect(() => {
    const el = scrollRef.current
    if (el && stickToBottom.current) el.scrollTo({ top: el.scrollHeight, behavior: streamingId ? "auto" : "smooth" })
  }, [messages, sending, error, streamingId])

  const onScroll = () => {
    const el = scrollRef.current
    if (el) stickToBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80
  }

  const send = useCallback(async (text: string) => {
    const message = text.trim()
    if (!message || sending) return
    if (message.length > MAX_CHARS) { setError(`Messages can be at most ${MAX_CHARS} characters.`); return }

    setError(null)
    setFailedText(null)
    setInput("")
    stickToBottom.current = true
    const history = messages.slice(-20).map(({ role, content }) => ({ role, content }))
    const userMsg: Message = { id: newId(), role: "user", content: message }
    const replyId = newId()
    let reply = ""
    let replyShown = false
    // shows the coach bubble on the first token, then keeps it updated
    const showReply = (content: string) => {
      reply = content
      if (!replyShown) {
        replyShown = true
        setStreamingId(replyId)
        setMessages((prev) => [...prev, { id: replyId, role: "assistant", content }])
      } else {
        setMessages((prev) => prev.map((m) => (m.id === replyId ? { ...m, content } : m)))
      }
    }
    const fail = (msg: string) => {
      if (!reply) setMessages((prev) => prev.filter((m) => m.id !== userMsg.id && m.id !== replyId)) // nothing kept: take the question back out
      setFailedText(message)
      setError(msg)
    }

    setMessages((prev) => [...prev, userMsg])
    setSending(true)
    const controller = new AbortController()
    abortRef.current = controller
    try {
      const res = await fetch("/api/coach/chat", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ message, history }),
        signal: controller.signal,
      })
      if (!res.ok || !res.body) {
        const data = await res.json().catch(() => ({}))
        throw new Error(data.error || "The AI Coach couldn't answer. Please try again.")
      }

      // Read the Server-Sent Events stream; an event may be split across chunks, so buffer until "\n\n"
      const reader = res.body.getReader()
      const decoder = new TextDecoder()
      let buffer = ""
      let finished = false
      while (!finished) {
        const { value, done } = await reader.read()
        if (done) break
        buffer += decoder.decode(value, { stream: true })
        let sep: number
        while ((sep = buffer.indexOf("\n\n")) !== -1) {
          const raw = buffer.slice(0, sep)
          buffer = buffer.slice(sep + 2)
          const data = raw.split("\n").filter((l) => l.startsWith("data:")).map((l) => l.slice(5).trimStart()).join("\n")
          if (!data) continue
          let event: StreamEvent
          try { event = JSON.parse(data) } catch { continue }
          if (event.type === "token") showReply(reply + event.text)
          else if (event.type === "replace") showReply(event.text)
          else if (event.type === "error") { fail(event.message); finished = true; break }
          else if (event.type === "done") { finished = true; break }
        }
      }
      if (!finished) fail("The connection was interrupted. Please try again.")
    } catch (e) {
      if (controller.signal.aborted) {
        // Stopped by the user: keep what arrived; if nothing did, put the question back in the box
        if (!reply) {
          setMessages((prev) => prev.filter((m) => m.id !== userMsg.id))
          setInput(message)
        }
      } else {
        fail(e instanceof Error && e.message !== "Failed to fetch" ? e.message : "Couldn't reach the AI Coach. Check your connection and try again.")
      }
    } finally {
      abortRef.current = null
      setStreamingId(null)
      setSending(false)
      inputRef.current?.focus()
    }
  }, [messages, sending])

  const stop = () => abortRef.current?.abort()

  const clearChat = async () => {
    setClearing(true)
    setError(null)
    try {
      const res = await fetch("/api/coach/history", { method: "DELETE" })
      if (!res.ok) throw new Error()
      setMessages([])
      setFailedText(null)
    } catch {
      setError("Couldn't clear the chat. Please try again.")
    } finally {
      setClearing(false)
    }
  }

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      send(input)
    }
  }

  const tooLong = input.length > MAX_CHARS

  return (
    <div className="mx-auto flex h-[calc(100dvh-9.5rem)] max-w-4xl flex-col">
      {/* Header */}
      <div className="mb-4 flex flex-wrap items-end justify-between gap-3">
        <div>
          <div className="flex items-center gap-2">
            <h1 className="font-display text-3xl text-bone md:text-4xl">AI Coach</h1>
            <span className="inline-flex items-center gap-0.5 rounded-full bg-gradient-to-r from-spot-300 to-velvet-400 px-2 py-0.5 text-[10px] font-bold uppercase tracking-wider text-stage-950">
              <Sparkles className="h-3 w-3" /> AI
            </span>
          </div>
          <p className="mt-1 text-sm text-bone/50">Feedback, practice plans and motivation, based on your own sessions.</p>
        </div>
        <button
          onClick={clearChat}
          disabled={clearing || sending || messages.length === 0}
          className="inline-flex items-center gap-2 rounded-full border border-white/10 px-4 py-2 text-xs text-bone/70 transition-colors hover:border-velvet-400/40 hover:text-velvet-300 disabled:pointer-events-none disabled:opacity-40"
        >
          {clearing ? <Loader2 className="h-3.5 w-3.5 animate-spin" /> : <Trash2 className="h-3.5 w-3.5" />}
          Clear chat
        </button>
      </div>

      {/* Conversation */}
      <div className="panel relative flex min-h-0 flex-1 flex-col overflow-hidden">
        <div ref={scrollRef} onScroll={onScroll} className="flex-1 space-y-5 overflow-y-auto p-4 sm:p-6" data-testid="coach-messages">
          {/* Opening message: always shown first, before anything is typed */}
          <div className="flex gap-3">
            <CoachAvatar />
            <div className="max-w-[85%] rounded-2xl rounded-tl-md border border-spot-400/20 bg-gradient-to-br from-spot-400/[0.08] to-white/[0.02] px-4 py-3 text-sm leading-relaxed text-bone/85 sm:max-w-[75%]">
              <p data-testid="coach-opening">{OPENING_MESSAGE}</p>
              {messages.length === 0 && !loadingHistory && (
                <div className="mt-3 flex flex-wrap gap-2">
                  {QUICK_ACTIONS.map((q) => (
                    <button
                      key={q}
                      onClick={() => send(q)}
                      disabled={sending}
                      className="rounded-full border border-spot-400/30 bg-stage-900/60 px-3 py-1.5 text-xs text-spot-200 transition-all hover:-translate-y-px hover:border-spot-300/60 hover:bg-spot-400/10 disabled:opacity-50"
                    >
                      {q}
                    </button>
                  ))}
                </div>
              )}
            </div>
          </div>

          {loadingHistory && (
            <div className="flex items-center gap-2 pl-11 text-xs text-bone/40">
              <Loader2 className="h-3.5 w-3.5 animate-spin" /> Loading your conversation…
            </div>
          )}

          {messages.map((m) => <Bubble key={m.id} message={m} streaming={m.id === streamingId} />)}
          {sending && !streamingId && <TypingIndicator />}

          {error && (
            <div role="alert" data-testid="coach-error" className="ml-11 flex flex-wrap items-center gap-3 rounded-xl border border-velvet-500/30 bg-velvet-600/10 px-4 py-3 text-sm text-velvet-200">
              <AlertCircle className="h-4 w-4 shrink-0" />
              <span className="flex-1">{error}</span>
              {failedText && (
                <button onClick={() => send(failedText)} className="inline-flex items-center gap-1.5 rounded-full border border-velvet-400/40 px-3 py-1 text-xs hover:bg-velvet-500/15">
                  <RotateCcw className="h-3 w-3" /> Try again
                </button>
              )}
            </div>
          )}
        </div>

        {/* Input */}
        <div className="border-t border-white/[0.06] p-3 sm:p-4">
          <div className="flex items-end gap-2">
            <textarea
              ref={inputRef}
              value={input}
              onChange={(e) => setInput(e.target.value)}
              onKeyDown={onKeyDown}
              disabled={sending}
              rows={1}
              placeholder="Ask your coach about your acting…"
              aria-label="Message the AI Coach"
              className="max-h-40 min-h-[46px] flex-1 resize-none rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm text-bone placeholder:text-bone/30 focus:border-spot-400/50 focus:outline-none focus:ring-2 focus:ring-spot-400/20 disabled:opacity-50"
              style={{ fieldSizing: "content" } as React.CSSProperties}
            />
            {sending ? (
              <button
                onClick={stop}
                aria-label="Stop"
                title="Stop"
                className="inline-flex h-[46px] w-[46px] shrink-0 items-center justify-center rounded-2xl border border-white/15 bg-white/[0.06] text-bone transition-colors hover:border-velvet-400/50 hover:text-velvet-200"
              >
                <Square className="h-4 w-4 fill-current" />
              </button>
            ) : (
              <button
                onClick={() => send(input)}
                disabled={!input.trim() || tooLong}
                aria-label="Send message"
                className="btn-spotlight h-[46px] w-[46px] shrink-0 !rounded-2xl"
              >
                <Send className="h-4 w-4" />
              </button>
            )}
          </div>
          <div className="mt-2 flex items-center justify-between gap-3 px-1 text-[11px]">
            <p className="text-bone/35">AI Coach only answers acting-related questions. Feedback is based on your session data.</p>
            <span className={cn("shrink-0 tabular-nums", tooLong ? "text-velvet-300" : "text-bone/25")}>
              {input.length}/{MAX_CHARS}
            </span>
          </div>
        </div>
      </div>
    </div>
  )
}
