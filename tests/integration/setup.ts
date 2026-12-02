import { randomBytes } from "node:crypto"

import { assertLocalDatabase } from "@/scripts/migrate"

// Every file truncates the tables, so refuse any database that isn't plainly a throwaway local test one.
const url = process.env.TEST_DATABASE_URL ?? "postgres://localhost/samelight_test"
const name = assertLocalDatabase(url, "Integration tests")
if (!name.endsWith("_test")) {
  throw new Error(`Integration tests truncate tables, so they only run against a database named *_test, not "${name}".`)
}

Object.assign(process.env, {
  DATABASE_URL: url,
  MODEL_PROVIDER: "stub",
  RAW_TEXT_KEY: randomBytes(32).toString("base64"),
  DEVICE_HASH_SECRET: "integration-device-secret",
  IP_HASH_SECRET: "integration-ip-secret",
  CRON_SECRET: "integration-cron-secret",
  MATCH_THRESHOLD: "0.85",
  SCORE_UNLOCK_N: "10000",
})
delete process.env.TURNSTILE_SECRET_KEY
delete process.env.VERCEL_ENV
