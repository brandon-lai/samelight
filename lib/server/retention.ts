import type { Sql } from "@/lib/server/db"

export const RAW_TEXT_DAYS = 30

/** Raw text is kept, encrypted, for 30 days (for false-reject review and abuse reports), then deleted. */
export async function runRetention(sql: Sql, now = new Date()) {
  const cutoff = new Date(now.getTime() - RAW_TEXT_DAYS * 86_400_000)
  const raw = await sql`
    update submissions set raw_text = null
    where raw_text is not null and created_at < ${cutoff}`
  const limits = await sql`delete from rate_limits where day < ${new Date(now.getTime() - 2 * 86_400_000)}::date`
  return { rawTextDeleted: raw.count, rateLimitRowsDeleted: limits.count }
}
