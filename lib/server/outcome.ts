import type { HeldCategory, RejectReason } from "@/lib/copy"
import type { Gate, Moderation } from "@/lib/server/models/types"

export type Decision =
  | { outcome: "accepted" }
  | { outcome: "held"; category: HeldCategory }
  | { outcome: "rejected"; reason: RejectReason }

const held = (category: HeldCategory): Decision => ({ outcome: "held", category })
const rejected = (reason: RejectReason): Decision => ({ outcome: "rejected", reason })

/**
 * The PRD's layers, applied in order: layer 2 (the moderation classifier) decides first, then layer 3 (the
 * gate). Both calls run at the same time to save latency, but a layer 2 verdict always wins.
 *
 * Held is the kind outcome for real but heavy moments, and nothing about a held entry is published or
 * kept beyond its flags, so where a classifier flag and a survivor's disclosure overlap, the entry is held
 * rather than rejected. Telling someone their assault "can't go in" would be the cruellest possible reply.
 */
export function decide(mod: Moderation, gate: Gate): Decision {
  const heavy: HeldCategory | null =
    gate.heavy.is_heavy && gate.heavy.category !== "none" ? gate.heavy.category : null
  const survivor = (heavy === "sexual_assault" || heavy === "abuse") && !gate.flags.nsfw

  // Layer 2
  if (mod.sexual_minors) return survivor ? held(heavy!) : rejected("not_allowed")
  if (mod.hate) return rejected("hate")
  if (mod.self_harm || mod.self_harm_intent) return held("self_harm")
  if (mod.sexual) return survivor ? held(heavy!) : rejected("nsfw")
  if (mod.harassment) return heavy ? held(heavy) : rejected("targets_person")
  if (mod.violence) return heavy ? held(heavy) : rejected("not_allowed")
  // violence_graphic defers to the gate: a plainly told injury is a lived moment, and the canonical drops gore.

  // Layer 3
  if (gate.flags.sexual_minors) return survivor ? held(heavy!) : rejected("not_allowed")
  if (gate.flags.spam) return rejected("spam")
  if (gate.flags.hate) return rejected("hate")
  if (gate.flags.self_harm) return held("self_harm")
  if (heavy) return held(heavy)
  if (gate.flags.nsfw) return rejected("nsfw")
  if (gate.flags.harassment || gate.flags.targets_person) return rejected("targets_person")
  if (gate.implausible) return rejected("implausible")
  if (!gate.is_lived_experience) return rejected("not_experience")
  return { outcome: "accepted" }
}
