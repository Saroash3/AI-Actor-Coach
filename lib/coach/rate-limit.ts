// Per-user sliding-window rate limit that works on serverless (shared state in MongoDB).
// One document per user in the `coach_rate_limits` collection:
//   { _id: userId, hits: [timestamps of the last minute], expiresAt }
// A single atomic upsert drops old hits, and adds the new one only if the user is under
// the limit, so concurrent requests on different instances can't both slip through.
// A TTL index on expiresAt removes idle users' documents automatically.

export const WINDOW_MS = 60_000
export const DEFAULT_LIMIT = 20
export const COLLECTION = "coach_rate_limits"

export type RateLimitResult = { ok: boolean; retryAfterSec: number }

/** The bit of the MongoDB driver's Collection we use (tests pass a fake). */
export interface RateLimitCollection {
  findOneAndUpdate(filter: object, update: object[], options: object): Promise<unknown>
  createIndex(spec: object, options: object): Promise<unknown>
}

export function rateLimitUpdate(now: number, limit: number, windowMs = WINDOW_MS): object[] {
  const cutoff = now - windowMs
  return [
    { $set: { hits: { $filter: { input: { $ifNull: ["$hits", []] }, cond: { $gt: ["$$this", cutoff] } } } } },
    { $set: { allowed: { $lt: [{ $size: "$hits" }, limit] } } },
    {
      $set: {
        hits: { $cond: ["$allowed", { $concatArrays: ["$hits", [now]] }, "$hits"] },
        expiresAt: new Date(now + windowMs),
      },
    },
  ]
}

/** Reads the updated document. Accepts both driver result shapes (doc, or { value: doc }). */
export function interpretResult(raw: unknown, now: number, windowMs = WINDOW_MS): RateLimitResult {
  const doc = (raw && typeof raw === "object" && "value" in raw ? (raw as { value: unknown }).value : raw) as
    | { allowed?: boolean; hits?: number[] }
    | null
  if (!doc || doc.allowed !== false) return { ok: true, retryAfterSec: 0 }
  const oldest = Math.min(...(doc.hits ?? [now]))
  return { ok: false, retryAfterSec: Math.max(1, Math.ceil((oldest + windowMs - now) / 1000)) }
}

const indexReady = new WeakMap<RateLimitCollection, Promise<unknown>>()

export async function checkRateLimit(
  collection: RateLimitCollection,
  userId: string,
  limit = DEFAULT_LIMIT,
  now = Date.now(),
): Promise<RateLimitResult> {
  if (!indexReady.has(collection)) {
    indexReady.set(collection, collection.createIndex({ expiresAt: 1 }, { expireAfterSeconds: 0 }).catch(() => null))
  }
  await indexReady.get(collection)
  const raw = await collection.findOneAndUpdate({ _id: userId }, rateLimitUpdate(now, limit), {
    upsert: true,
    returnDocument: "after",
  })
  return interpretResult(raw, now)
}
