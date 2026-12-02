// Cloudflare Turnstile, behind a flag: it loads only when NEXT_PUBLIC_TURNSTILE_SITE_KEY is set, renders
// invisibly, and runs once per entry while the words collapse.
type TurnstileApi = {
  render: (el: HTMLElement, opts: Record<string, unknown>) => string
  execute: (id: string) => void
  reset: (id: string) => void
  remove: (id: string) => void
}

declare global {
  interface Window {
    turnstile?: TurnstileApi
  }
}

export const TURNSTILE_SITE_KEY = process.env.NEXT_PUBLIC_TURNSTILE_SITE_KEY ?? ""

let loader: Promise<TurnstileApi> | null = null

function load(): Promise<TurnstileApi> {
  if (window.turnstile) return Promise.resolve(window.turnstile)
  loader ??= new Promise<TurnstileApi>((resolve, reject) => {
    const s = document.createElement("script")
    s.src = "https://challenges.cloudflare.com/turnstile/v0/api.js?render=explicit"
    s.async = true
    s.onload = () => (window.turnstile ? resolve(window.turnstile) : reject(new Error("turnstile missing")))
    s.onerror = () => {
      loader = null
      reject(new Error("turnstile failed to load"))
    }
    document.head.appendChild(s)
  })
  return loader
}

/** Runs the check in `container` and resolves with a one-time token, or null if it can't finish. */
export async function turnstileToken(container: HTMLElement, timeoutMs = 10_000): Promise<string | null> {
  if (!TURNSTILE_SITE_KEY) return null
  let api: TurnstileApi
  try {
    api = await load()
  } catch {
    return null
  }
  return new Promise((resolve) => {
    let id = ""
    const finish = (token: string | null) => {
      window.clearTimeout(timer)
      try {
        api.remove(id)
      } catch {
        // Already gone (the widget removes itself on some errors).
      }
      resolve(token)
    }
    const timer = window.setTimeout(() => finish(null), timeoutMs)
    id = api.render(container, {
      sitekey: TURNSTILE_SITE_KEY,
      appearance: "interaction-only",
      callback: (token: string) => finish(token),
      "error-callback": () => finish(null),
      "expired-callback": () => finish(null),
    })
  })
}
