// Server configuration, read from the environment on every call so tests can change it.
// Server-only: never import this from a client component.

export type ModelProvider = "ollama" | "gateway" | "stub" | "none"

function num(name: string, fallback: number): number {
  const v = process.env[name]
  if (v === undefined || v === "") return fallback
  const n = Number(v)
  return Number.isFinite(n) ? n : fallback
}

function str(name: string): string | null {
  const v = process.env[name]
  return v === undefined || v === "" ? null : v
}

export function config() {
  const provider = (str("MODEL_PROVIDER") ?? "none") as ModelProvider
  return {
    production: process.env.VERCEL_ENV === "production",
    databaseUrl: str("DATABASE_URL"),
    rawTextKey: str("RAW_TEXT_KEY"),
    deviceHashSecret: str("DEVICE_HASH_SECRET"),
    ipHashSecret: str("IP_HASH_SECRET"),
    cronSecret: str("CRON_SECRET"),
    turnstileSecret: str("TURNSTILE_SECRET_KEY"),
    provider: (["ollama", "gateway", "stub"].includes(provider) ? provider : "none") as ModelProvider,
    ollama: {
      baseUrl: str("OLLAMA_BASE_URL") ?? "http://127.0.0.1:11434",
      gateModel: str("OLLAMA_GATE_MODEL") ?? "gpt-oss:20b",
      moderationModel: str("OLLAMA_MODERATION_MODEL") ?? "gpt-oss:20b",
      embedModel: str("OLLAMA_EMBED_MODEL") ?? "qwen3-embedding:0.6b",
    },
    gateway: {
      gateModel: str("GATEWAY_GATE_MODEL") ?? "openai/gpt-oss-20b",
      moderationModel: str("GATEWAY_MODERATION_MODEL") ?? "openai/gpt-oss-safeguard-20b",
      embedModel: str("GATEWAY_EMBED_MODEL") ?? "alibaba/qwen3-embedding-0.6b",
    },
    /** Cosine similarity at or above which an entry joins the nearest cluster. Tuned on the golden set. */
    matchThreshold: num("MATCH_THRESHOLD", 0.7),
    /** Cold start: scores stay hidden, with the Early light badge, until N reaches this. */
    scoreUnlockN: num("SCORE_UNLOCK_N", 10_000),
    limits: {
      entriesPerDevice: num("LIMIT_ENTRIES_DEVICE", 3),
      entriesPerIp: num("LIMIT_ENTRIES_IP", 30),
      attemptsPerDevice: num("LIMIT_ATTEMPTS_DEVICE", 10),
      attemptsPerIp: num("LIMIT_ATTEMPTS_IP", 60),
    },
    /** The orb never waits longer than this for the pipeline. */
    pipelineTimeoutMs: num("PIPELINE_TIMEOUT_MS", 25_000),
  }
}

export type Config = ReturnType<typeof config>

export function hasDatabase(): boolean {
  return Boolean(process.env.DATABASE_URL)
}
