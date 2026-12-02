// The day's remaining entries, as the server last reported them. The server enforces the limit; this
// copy only spares a fourth entry the flight before a refusal it already knows is coming.
const KEY = "sl-quota"

export type Quota = { remaining: number; resetAt: string }

export function readQuota(now = Date.now()): Quota | null {
  try {
    const raw = window.localStorage.getItem(KEY)
    if (!raw) return null
    const q = JSON.parse(raw) as Quota
    if (typeof q.remaining !== "number" || typeof q.resetAt !== "string") return null
    return Date.parse(q.resetAt) > now ? q : null
  } catch {
    return null
  }
}

export function writeQuota(q: Quota) {
  try {
    window.localStorage.setItem(KEY, JSON.stringify(q))
  } catch {
    // Private mode or a full store: the server's 429 still covers it.
  }
}

export function quotaSpent(now = Date.now()): Quota | null {
  const q = readQuota(now)
  return q && q.remaining <= 0 ? q : null
}

/** "5:00 PM", or "tomorrow at 1:00 AM" when the reset falls on the next local day. */
export function formatReset(iso: string, now = new Date()): string {
  const at = new Date(iso)
  const time = at.toLocaleTimeString(undefined, { hour: "numeric", minute: "2-digit" })
  const sameDay = at.toDateString() === now.toDateString()
  return sameDay ? time : `tomorrow at ${time}`
}
