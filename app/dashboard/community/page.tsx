"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import { AlertCircle, ArrowDown, Loader2, MessageCircle, Send, ShieldCheck, Users } from "lucide-react"
import { cn } from "@/lib/utils"

interface ChatMessage {
  id: string
  userId: string
  authorName: string
  authorRole: string
  text: string
  createdAt: string
}

const MAX_CHARS = 500
const POLL_MS = 4000

const STARTERS = [
  "How do you calm your nerves before an audition?",
  "Best way to memorise a long monologue?",
  "Which scene are you practising this week?",
  "Self-tape tips: lighting, framing, reader?",
  "How do you find a character's voice?",
]

const GUIDELINES = [
  "Keep it about acting: craft, auditions, scenes, training and careers.",
  "Be kind. Give feedback the way you'd like to receive it.",
  "Don't share phone numbers, addresses or other private details.",
]

const AVATAR_COLORS = [
  "from-spot-300 to-spot-600",
  "from-velvet-300 to-velvet-600",
  "from-sky-300 to-sky-600",
  "from-emerald-300 to-emerald-600",
  "from-orange-300 to-rose-500",
  "from-violet-300 to-violet-600",
]

const initials = (name: string) =>
  name.split(/\s+/).filter(Boolean).slice(0, 2).map((p) => p[0]!.toUpperCase()).join("") || "?"

function colorFor(userId: string) {
  let h = 0
  for (const ch of userId) h = (h * 31 + ch.charCodeAt(0)) >>> 0
  return AVATAR_COLORS[h % AVATAR_COLORS.length]
}

function dayLabel(d: Date) {
  const today = new Date()
  const yesterday = new Date()
  yesterday.setDate(today.getDate() - 1)
  if (d.toDateString() === today.toDateString()) return "Today"
  if (d.toDateString() === yesterday.toDateString()) return "Yesterday"
  return d.toLocaleDateString(undefined, { weekday: "long", day: "numeric", month: "short" })
}

const timeLabel = (d: Date) => d.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })

function mergeMessages(current: ChatMessage[], incoming: ChatMessage[]) {
  if (!incoming.length) return current
  const byId = new Map(current.map((m) => [m.id, m]))
  for (const m of incoming) byId.set(m.id, m)
  return [...byId.values()].sort((a, b) => +new Date(a.createdAt) - +new Date(b.createdAt))
}

function Avatar({ name, userId, small = false }: Readonly<{ name: string; userId: string; small?: boolean }>) {
  return (
    <div
      className={cn(
        "flex shrink-0 items-center justify-center rounded-full bg-gradient-to-br font-semibold text-stage-950",
        colorFor(userId),
        small ? "h-7 w-7 text-[10px]" : "h-9 w-9 text-xs",
      )}
      aria-hidden
    >
      {initials(name)}
    </div>
  )
}

function RoleBadge({ role }: Readonly<{ role: string }>) {
  if (role !== "teacher") return null
  return (
    <span className="inline-flex items-center gap-1 rounded-full border border-velvet-400/30 bg-velvet-500/15 px-1.5 py-px text-[9px] font-bold uppercase tracking-wider text-velvet-200">
      <ShieldCheck className="h-2.5 w-2.5" /> Teacher
    </span>
  )
}

export default function CommunityChatPage() {
  const [messages, setMessages] = useState<ChatMessage[]>([])
  const [me, setMe] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadingOlder, setLoadingOlder] = useState(false)
  const [hasMore, setHasMore] = useState(false)
  const [input, setInput] = useState("")
  const [sending, setSending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [unseen, setUnseen] = useState(0)
  const scrollRef = useRef<HTMLDivElement>(null)
  const inputRef = useRef<HTMLTextAreaElement>(null)
  const atBottom = useRef(true)
  const lastCount = useRef(0)
  const messagesRef = useRef<ChatMessage[]>([])
  messagesRef.current = messages

  const scrollToBottom = (smooth = true) => {
    const el = scrollRef.current
    if (el) el.scrollTo({ top: el.scrollHeight, behavior: smooth ? "smooth" : "auto" })
    setUnseen(0)
  }

  // First load
  useEffect(() => {
    fetch("/api/community/messages")
      .then(async (r) => {
        const d = await r.json().catch(() => ({}))
        if (!r.ok) throw new Error(d.error || "Couldn't load the chat.")
        setMessages(d.messages ?? [])
        setMe(d.me ?? null)
        setHasMore(!!d.hasMore)
      })
      .catch((e: Error) => setError(e.message))
      .finally(() => setLoading(false))
  }, [])

  // Poll for new messages while the tab is visible
  useEffect(() => {
    if (loading) return
    const tick = async () => {
      if (document.visibilityState !== "visible") return
      const last = messagesRef.current.at(-1)
      const url = last ? `/api/community/messages?after=${encodeURIComponent(last.createdAt)}` : "/api/community/messages"
      try {
        const r = await fetch(url)
        if (!r.ok) return
        const d = await r.json()
        setMessages((prev) => mergeMessages(prev, d.messages ?? []))
      } catch {
        /* next tick will retry */
      }
    }
    const id = setInterval(tick, POLL_MS)
    return () => clearInterval(id)
  }, [loading])

  // Stick to the bottom when new messages arrive, unless the user scrolled up to read
  useEffect(() => {
    const added = messages.length - lastCount.current
    const wasEmpty = lastCount.current === 0
    lastCount.current = messages.length
    if (added <= 0) return
    if (wasEmpty || atBottom.current) requestAnimationFrame(() => scrollToBottom(!wasEmpty))
    else setUnseen((n) => n + added)
  }, [messages])

  const onScroll = () => {
    const el = scrollRef.current
    if (!el) return
    atBottom.current = el.scrollHeight - el.scrollTop - el.clientHeight < 80
    if (atBottom.current) setUnseen(0)
  }

  const loadOlder = async () => {
    const first = messages[0]
    if (!first) return
    setLoadingOlder(true)
    const el = scrollRef.current
    const prevHeight = el?.scrollHeight ?? 0
    try {
      const r = await fetch(`/api/community/messages?before=${encodeURIComponent(first.createdAt)}`)
      const d = await r.json()
      lastCount.current += (d.messages ?? []).length // older messages shouldn't trigger the "new" pill
      setMessages((prev) => mergeMessages(prev, d.messages ?? []))
      setHasMore(!!d.hasMore)
      requestAnimationFrame(() => {
        if (el) el.scrollTop = el.scrollHeight - prevHeight // keep the reading position
      })
    } finally {
      setLoadingOlder(false)
    }
  }

  const send = useCallback(async (raw: string) => {
    const text = raw.trim()
    if (!text || sending) return
    if (text.length > MAX_CHARS) { setError(`Messages can be at most ${MAX_CHARS} characters.`); return }
    setSending(true)
    setError(null)
    try {
      const r = await fetch("/api/community/messages", {
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ text }),
      })
      const d = await r.json().catch(() => ({}))
      if (!r.ok) throw new Error(d.error || "Couldn't send your message.")
      setInput("")
      atBottom.current = true
      setMessages((prev) => mergeMessages(prev, [d.message]))
    } catch (e) {
      setError(e instanceof Error && e.message !== "Failed to fetch" ? e.message : "Couldn't reach the server. Check your connection.")
    } finally {
      setSending(false)
      inputRef.current?.focus()
    }
  }, [sending])

  const onKeyDown = (e: React.KeyboardEvent<HTMLTextAreaElement>) => {
    if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
      e.preventDefault()
      send(input)
    }
  }

  // Members who posted in the last 7 days, most recent first
  const activeMembers = useMemo(() => {
    const weekAgo = Date.now() - 7 * 864e5
    const seen = new Map<string, ChatMessage>()
    for (let i = messages.length - 1; i >= 0; i--) {
      const m = messages[i]
      if (+new Date(m.createdAt) < weekAgo) break
      if (!seen.has(m.userId)) seen.set(m.userId, m)
    }
    return [...seen.values()]
  }, [messages])

  const tooLong = input.length > MAX_CHARS

  return (
    <div className="mx-auto flex h-[calc(100dvh-9.5rem)] max-w-6xl flex-col">
      {/* Header */}
      <div className="mb-4">
        <h1 className="font-display text-3xl text-bone md:text-4xl">Community Chat</h1>
        <p className="mt-1 text-sm text-bone/50">
          One global room for every ActorPro member: talk auditions, scenes, nerves, training and careers.
        </p>
      </div>

      <div className="grid min-h-0 flex-1 gap-5 lg:grid-cols-[1fr_280px]">
        {/* Chat */}
        <div className="panel relative flex min-h-0 flex-col overflow-hidden">
          <div className="flex items-center justify-between border-b border-white/[0.06] px-4 py-3 sm:px-5">
            <div className="flex items-center gap-2.5">
              <div className="flex h-8 w-8 items-center justify-center rounded-xl bg-spot-400/15 text-spot-300">
                <MessageCircle className="h-4 w-4" />
              </div>
              <div>
                <p className="text-sm font-semibold text-bone"># acting-lounge</p>
                <p className="text-[11px] text-bone/40">Global chat · visible to all members</p>
              </div>
            </div>
            <span className="flex items-center gap-1.5 text-[11px] text-bone/40">
              <span className="h-1.5 w-1.5 animate-pulse rounded-full bg-emerald-400" /> Live
            </span>
          </div>

          <div ref={scrollRef} onScroll={onScroll} className="flex-1 overflow-y-auto px-3 py-4 sm:px-5" data-testid="community-messages">
            {loading && (
              <div className="flex h-full items-center justify-center gap-2 text-sm text-bone/40">
                <Loader2 className="h-4 w-4 animate-spin" /> Loading the conversation…
              </div>
            )}

            {!loading && hasMore && (
              <div className="mb-4 flex justify-center">
                <button
                  onClick={loadOlder}
                  disabled={loadingOlder}
                  className="inline-flex items-center gap-1.5 rounded-full border border-white/10 px-3 py-1 text-xs text-bone/60 hover:text-bone disabled:opacity-50"
                >
                  {loadingOlder && <Loader2 className="h-3 w-3 animate-spin" />} Load older messages
                </button>
              </div>
            )}

            {!loading && messages.length === 0 && !error && (
              <div className="flex h-full flex-col items-center justify-center text-center text-sm text-bone/40">
                <MessageCircle className="mb-2 h-8 w-8 text-spot-300/40" />
                No messages yet. Start the conversation!
              </div>
            )}

            {messages.map((m, i) => {
              const date = new Date(m.createdAt)
              const prev = messages[i - 1]
              const prevDate = prev ? new Date(prev.createdAt) : null
              const newDay = !prevDate || prevDate.toDateString() !== date.toDateString()
              // group consecutive messages from the same person within 5 minutes
              const grouped = !newDay && prev?.userId === m.userId && +date - +prevDate! < 5 * 60_000
              const mine = m.userId === me
              return (
                <div key={m.id}>
                  {newDay && (
                    <div className="my-4 flex items-center gap-3 text-[10px] uppercase tracking-widest text-bone/30">
                      <span className="h-px flex-1 bg-white/[0.06]" />
                      {dayLabel(date)}
                      <span className="h-px flex-1 bg-white/[0.06]" />
                    </div>
                  )}
                  <div className={cn("flex gap-2.5", mine && "flex-row-reverse", grouped ? "mt-1" : "mt-4")} data-testid="community-message">
                    <div className="w-9 shrink-0">{!grouped && !mine && <Avatar name={m.authorName} userId={m.userId} />}</div>
                    <div className={cn("flex max-w-[78%] flex-col", mine && "items-end")}>
                      {!grouped && (
                        <div className={cn("mb-1 flex items-center gap-2 text-xs", mine && "flex-row-reverse")}>
                          <span className="font-semibold text-bone/90">{mine ? "You" : m.authorName}</span>
                          <RoleBadge role={m.authorRole} />
                          <span className="text-[10px] text-bone/30">{timeLabel(date)}</span>
                        </div>
                      )}
                      <div
                        title={timeLabel(date)}
                        className={cn(
                          "whitespace-pre-wrap break-words rounded-2xl px-3.5 py-2 text-sm leading-relaxed",
                          mine
                            ? "rounded-tr-md bg-gradient-to-b from-spot-300 to-spot-500 text-stage-950"
                            : "rounded-tl-md border border-white/[0.08] bg-white/[0.04] text-bone/85",
                        )}
                      >
                        {m.text}
                      </div>
                    </div>
                  </div>
                </div>
              )
            })}
          </div>

          {unseen > 0 && (
            <button
              onClick={() => scrollToBottom()}
              className="absolute bottom-28 left-1/2 inline-flex -translate-x-1/2 items-center gap-1.5 rounded-full bg-spot-400 px-3 py-1.5 text-xs font-semibold text-stage-950 shadow-lg"
            >
              <ArrowDown className="h-3.5 w-3.5" /> {unseen} new message{unseen > 1 ? "s" : ""}
            </button>
          )}

          {/* Input */}
          <div className="border-t border-white/[0.06] p-3 sm:p-4">
            {error && (
              <div role="alert" className="mb-2 flex items-center gap-2 rounded-lg border border-velvet-500/30 bg-velvet-600/10 px-3 py-2 text-xs text-velvet-200">
                <AlertCircle className="h-3.5 w-3.5 shrink-0" /> {error}
              </div>
            )}
            <div className="flex items-end gap-2">
              <textarea
                ref={inputRef}
                value={input}
                onChange={(e) => setInput(e.target.value)}
                onKeyDown={onKeyDown}
                rows={1}
                placeholder="Share a tip, ask a question, talk acting…"
                aria-label="Message the community"
                className="max-h-36 min-h-[46px] flex-1 resize-none rounded-2xl border border-white/10 bg-white/[0.03] px-4 py-3 text-sm text-bone placeholder:text-bone/30 focus:border-spot-400/50 focus:outline-none focus:ring-2 focus:ring-spot-400/20"
                style={{ fieldSizing: "content" } as React.CSSProperties}
              />
              <button
                onClick={() => send(input)}
                disabled={sending || !input.trim() || tooLong}
                aria-label="Send message"
                className="btn-spotlight h-[46px] w-[46px] shrink-0 !rounded-2xl"
              >
                {sending ? <Loader2 className="h-4 w-4 animate-spin" /> : <Send className="h-4 w-4" />}
              </button>
            </div>
            <div className="mt-2 flex justify-between gap-3 px-1 text-[11px]">
              <p className="text-bone/35">Enter to send · Shift+Enter for a new line</p>
              <span className={cn("tabular-nums", tooLong ? "text-velvet-300" : "text-bone/25")}>
                {input.length}/{MAX_CHARS}
              </span>
            </div>
          </div>
        </div>

        {/* Side panel */}
        <aside className="hidden min-h-0 flex-col gap-4 overflow-y-auto lg:flex">
          <div className="panel p-4">
            <p className="mb-3 text-[10px] font-bold uppercase tracking-widest text-bone/40">Conversation starters</p>
            <div className="flex flex-col gap-2">
              {STARTERS.map((s) => (
                <button
                  key={s}
                  onClick={() => { setInput(s); inputRef.current?.focus() }}
                  className="rounded-xl border border-spot-400/20 bg-stage-900/60 px-3 py-2 text-left text-xs text-spot-100/80 transition-colors hover:border-spot-300/50 hover:bg-spot-400/10"
                >
                  {s}
                </button>
              ))}
            </div>
          </div>

          <div className="panel p-4">
            <p className="mb-3 flex items-center gap-1.5 text-[10px] font-bold uppercase tracking-widest text-bone/40">
              <Users className="h-3 w-3" /> Active this week
            </p>
            {activeMembers.length === 0 ? (
              <p className="text-xs text-bone/40">No one yet. Be the first!</p>
            ) : (
              <ul className="space-y-2.5">
                {activeMembers.slice(0, 8).map((m) => (
                  <li key={m.userId} className="flex items-center gap-2.5 text-sm text-bone/80">
                    <Avatar name={m.authorName} userId={m.userId} small />
                    <span className="truncate">{m.userId === me ? `${m.authorName} (you)` : m.authorName}</span>
                    <RoleBadge role={m.authorRole} />
                  </li>
                ))}
              </ul>
            )}
          </div>

          <div className="panel p-4">
            <p className="mb-2 text-[10px] font-bold uppercase tracking-widest text-bone/40">Chat guidelines</p>
            <ul className="space-y-1.5 text-xs leading-relaxed text-bone/55">
              {GUIDELINES.map((g) => <li key={g}>• {g}</li>)}
            </ul>
          </div>
        </aside>
      </div>
    </div>
  )
}
