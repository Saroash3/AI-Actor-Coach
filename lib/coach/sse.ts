// Turns coach events into a Server-Sent Events body and reports the final text when it ends.
// The final text is what the user saw: tokens joined, or the `replace` text if one came.
// `onFinish` runs on normal end, on error, and when the client disconnects early.
import type { CoachEvent } from "./engine"

export const SSE_HEADERS: Record<string, string> = {
  "Content-Type": "text/event-stream; charset=utf-8",
  // no-transform stops Next's gzip (and proxies) from buffering the stream
  "Cache-Control": "no-cache, no-transform",
  Connection: "keep-alive",
  "X-Accel-Buffering": "no",
}

export const encodeEvent = (event: CoachEvent) => `data: ${JSON.stringify(event)}\n\n`

export function applyEvent(text: string, event: CoachEvent): string {
  if (event.type === "token") return text + event.text
  if (event.type === "replace") return event.text
  return text
}

export function eventStream(
  events: AsyncIterable<CoachEvent>,
  opts: { onFinish: (finalText: string) => Promise<void> | void; onCancel?: () => void },
): ReadableStream<Uint8Array> {
  const encoder = new TextEncoder()
  let closed = false

  return new ReadableStream<Uint8Array>({
    start(controller) {
      const send = (event: CoachEvent) => {
        if (closed) return
        try {
          controller.enqueue(encoder.encode(encodeEvent(event)))
        } catch {
          closed = true // client went away
        }
      }
      // an SSE comment straight away: headers go out now, and proxies see the stream is live
      controller.enqueue(encoder.encode(": connected\n\n"))
      // not awaited: start() returns at once so each event is flushed as soon as it is enqueued
      void (async () => {
        let finalText = ""
        try {
          for await (const event of events) {
            finalText = applyEvent(finalText, event)
            send(event)
          }
        } catch {
          send({ type: "error", message: "The AI Coach is temporarily unavailable. Please try again shortly." })
        } finally {
          try {
            await opts.onFinish(finalText)
          } catch {
            /* saving is best effort */
          }
          if (!closed) {
            closed = true
            try {
              controller.close()
            } catch {
              /* already closed */
            }
          }
        }
      })()
    },
    cancel() {
      closed = true
      opts.onCancel?.()
    },
  })
}
