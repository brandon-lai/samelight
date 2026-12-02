import postgres from "postgres"

import { hasDatabase } from "@/lib/env"

export type Sql = postgres.Sql

const store = globalThis as unknown as { __samelightSql?: { url: string; sql: Sql } }

// Connect lazily: a module-level postgres(url) would throw at import time with no DATABASE_URL and take the
// no-database mode down with it. The handle lives on globalThis so dev reloads don't exhaust the pool.
export function db(): Sql {
  const url = process.env.DATABASE_URL
  if (!url || !hasDatabase()) throw new Error("No database is configured")
  if (store.__samelightSql?.url === url) return store.__samelightSql.sql
  // Transaction poolers (Supabase or Neon on 6543, or any "pooler" host) can't hold prepared statements.
  const pooled = /pooler|:6543\b/.test(url) || process.env.DATABASE_PREPARE === "false"
  const sql = postgres(url, {
    prepare: !pooled,
    max: Number(process.env.DATABASE_POOL_MAX ?? 5),
    idle_timeout: 20,
    connect_timeout: 10,
    onnotice: () => {},
  })
  store.__samelightSql = { url, sql }
  return sql
}

export async function closeDb(): Promise<void> {
  const s = store.__samelightSql
  store.__samelightSql = undefined
  if (s) await s.sql.end({ timeout: 5 })
}

/** pgvector takes a vector as its text form. */
export function toVector(v: ArrayLike<number>): string {
  let out = "["
  for (let i = 0; i < v.length; i++) out += (i ? "," : "") + (Math.round(v[i] * 1e7) / 1e7).toString()
  return out + "]"
}

export function fromVector(text: string): number[] {
  return text.slice(1, -1).split(",").map(Number)
}
