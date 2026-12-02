import type { DeepLink } from "@/components/experience/types"
import { Badge } from "@/components/ui/badge"
import { DEEP, RESULT, SPHERE } from "@/lib/copy"
import { tierLight } from "@/lib/design"
import { TIERS, tierIndex } from "@/lib/score"
import { MIN_LABEL_MEMBERS } from "@/lib/sphere/snapshot"

/** A share link's cluster: its public name (5+ only), how many have lived it, and the sharer's light. */
export function DeepLinkPanel({ link, liveN }: { link: DeepLink; liveN: number }) {
  const n = Math.max(liveN, link.n)
  const label = link.label && n >= MIN_LABEL_MEMBERS ? link.label : null
  const tier = link.tier ? TIERS[tierIndex(link.tier)] : null
  return (
    <section aria-labelledby="deep-title" className="glass card-enter flex flex-col gap-2 rounded-card px-5 py-4">
      <h2 id="deep-title" className="text-[22px] leading-tight font-normal text-balance">
        {label ? DEEP.have(n, label) : DEEP.untitled}
      </h2>
      {!label && (
        <p className="text-sm text-muted-foreground">
          {n < MIN_LABEL_MEMBERS ? SPHERE.labelUnder(MIN_LABEL_MEMBERS) : RESULT.labelPrivate}
        </p>
      )}
      {!label && <p className="text-[17px] tabular">{DEEP.lived(n)}</p>}
      <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
        {DEEP.theirs}:
        {tier && link.score !== null && !link.earlyLight ? (
          <span className="flex items-center gap-2 text-foreground tabular">
            <span aria-hidden className="size-2.5 rounded-full" style={{ backgroundColor: tierLight[tierIndex(tier.id)] }} />
            {DEEP.score(tier.name, link.score)}
          </span>
        ) : (
          <Badge variant="early">{DEEP.early}</Badge>
        )}
      </p>
    </section>
  )
}
