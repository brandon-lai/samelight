import type { Sql } from "@/lib/server/db"

export type LimitKind = "entries" | "attempts"

/** Takes one unit from a daily bucket. Returns the new count, or null when the bucket is already full. */
export async function reserve(sql: Sql, key: Buffer, day: string, kind: string, limit: number): Promise<number | null> {
  if (limit <= 0) return null
  const rows = await sql<{ count: number }[]>`
    insert into rate_limits (key_hash, day, kind, count) values (${key}, ${day}, ${kind}, 1)
    on conflict (key_hash, day, kind) do update set count = rate_limits.count + 1
    where rate_limits.count < ${limit}
    returning count`
  return rows.length ? rows[0].count : null
}

export async function release(sql: Sql, key: Buffer, day: string, kind: string): Promise<void> {
  await sql`
    update rate_limits set count = greatest(count - 1, 0)
    where key_hash = ${key} and day = ${day} and kind = ${kind}`
}

export async function used(sql: Sql, key: Buffer, day: string, kind: string): Promise<number> {
  const rows = await sql<{ count: number }[]>`
    select count from rate_limits where key_hash = ${key} and day = ${day} and kind = ${kind}`
  return rows[0]?.count ?? 0
}
