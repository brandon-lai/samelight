import type { Config } from "@/lib/env"
import { gatewayModels } from "@/lib/server/models/gateway"
import { ollamaModels } from "@/lib/server/models/ollama"
import { stubModels } from "@/lib/server/models/stub"
import type { Models } from "@/lib/server/models/types"

/** The configured models, or null when none are usable here. The stub is never usable in production. */
export function getModels(cfg: Config): Models | null {
  switch (cfg.provider) {
    case "ollama":
      return ollamaModels(cfg.ollama)
    case "gateway":
      return gatewayModels(cfg.gateway)
    case "stub":
      return cfg.production ? null : stubModels(Number(process.env.STUB_DELAY_MS ?? 0))
    default:
      return null
  }
}
