import type { AcceptedBody, HeldBody, RejectedBody } from "@/lib/server/pipeline"
import type { ShareView } from "@/lib/server/share"

export type Outcome =
  | { kind: "accepted"; body: AcceptedBody }
  | { kind: "held"; body: HeldBody }
  | { kind: "rejected"; body: RejectedBody }
  | { kind: "limited"; resetAt: string }
  | { kind: "preview"; simulated: boolean }
  | { kind: "error"; message: string; title?: string }

/** What a share link opens with. Only the public parts of a ShareView, never anyone's words. */
export type DeepLink = Pick<ShareView, "shareId" | "clusterId" | "dir" | "theme" | "n" | "N" | "label" | "score" | "tier" | "earlyLight">
