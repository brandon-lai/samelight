// Cloudflare Turnstile, behind a flag: it runs only when TURNSTILE_SECRET_KEY is set. Cloudflare publishes
// test keys that always pass or always fail, which the integration tests use.
const VERIFY_URL = "https://challenges.cloudflare.com/turnstile/v0/siteverify"

export async function verifyTurnstile(token: string | undefined, secret: string): Promise<boolean> {
  if (!token || token.length > 2048) return false
  try {
    const res = await fetch(VERIFY_URL, {
      method: "POST",
      body: new URLSearchParams({ secret, response: token }),
      signal: AbortSignal.timeout(5000),
    })
    if (!res.ok) return false
    const data = (await res.json()) as { success?: boolean }
    return data.success === true
  } catch {
    return false
  }
}
