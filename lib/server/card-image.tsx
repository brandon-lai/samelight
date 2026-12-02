// The share cards and the site's own preview image, drawn by Satori (next/og). Satori can't read CSS
// variables, so every colour comes from the hex mirror in lib/design.ts. Nothing here ever receives an
// entry's words: the cards are built from CardModel, which holds only public data.
import { readFile } from "node:fs/promises"
import { join } from "node:path"
import { ImageResponse } from "next/og"

import { CARD, haveLine } from "@/lib/copy"
import { lights, tokens } from "@/lib/design"
import { gaussian, hash32, mulberry32 } from "@/lib/prng"
import { CARD_SIZE, WORDS_RECT, type CardModel } from "@/lib/share-card"

type Weight = 200 | 300 | 400
type Font = { name: string; data: Buffer; weight: Weight; style: "normal" }

let fonts: Promise<Font[]> | null = null

export function cardFonts(): Promise<Font[]> {
  fonts ??= Promise.all(
    ([200, 300, 400] as const).map(async (weight) => ({
      name: "Jost",
      data: await readFile(join(process.cwd(), `assets/fonts/jost-latin-${weight}-normal.woff`)),
      weight,
      style: "normal" as const,
    }))
  )
  return fonts
}

export function siteHost(): string {
  try {
    return new URL(process.env.NEXT_PUBLIC_SITE_URL ?? "https://thesamelight.vercel.app").host
  } catch {
    return "thesamelight.vercel.app"
  }
}

function rgba(hex: string, a: number): string {
  const v = parseInt(hex.slice(1), 16)
  return `rgba(${(v >> 16) & 255}, ${(v >> 8) & 255}, ${v & 255}, ${a})`
}

type Orb = { depth: number; color: string }

/**
 * The sphere as the cards draw it: the blue-hour limb, the warm core, and your own light with its
 * diffraction spikes. The only other points are your cluster's members (up to 36), placed around your
 * light, so nothing in the drawing stands for entries that don't exist.
 */
function SphereArt({ cx, cy, r, orb, members, seed }: { cx: number; cy: number; r: number; orb: Orb; members: number; seed: string }) {
  const angle = (-40 * Math.PI) / 180
  const d = Math.min(0.94, Math.max(0.05, orb.depth)) * r
  const ox = cx + Math.cos(angle) * d
  const oy = cy + Math.sin(angle) * d
  const rand = mulberry32(hash32(seed))
  const spread = r * (0.05 + 0.03 * Math.min(1, members / 36))
  const dots = Array.from({ length: Math.min(36, Math.max(0, members)) }, () => ({
    x: ox + gaussian(rand) * spread,
    y: oy + gaussian(rand) * spread,
    s: 2 + rand() * 2,
  }))
  const halo = r * 0.32
  const spike = r * 0.34
  return (
    <div style={{ position: "absolute", left: 0, top: 0, width: CARD_SIZE.width, height: CARD_SIZE.height, display: "flex" }}>
      <div
        style={{
          position: "absolute",
          left: cx - r * 1.25,
          top: cy - r * 1.25,
          width: r * 2.5,
          height: r * 2.5,
          borderRadius: r * 1.25,
          backgroundImage: `radial-gradient(circle, ${rgba(lights.limb, 0)} 62%, ${rgba(lights.limb, 0.16)} 79%, ${rgba(lights.limb, 0)} 100%)`,
        }}
      />
      <div
        style={{
          position: "absolute",
          left: cx - r,
          top: cy - r,
          width: r * 2,
          height: r * 2,
          borderRadius: r,
          border: `1.5px solid ${rgba(lights.limb, 0.75)}`,
          backgroundImage: `radial-gradient(circle, ${rgba(tokens.lamp500, 0.42)} 0%, ${rgba(tokens.sodium900, 0.75)} 34%, ${rgba(tokens.night900, 0.92)} 72%, ${rgba(lights.limb, 0.34)} 100%)`,
        }}
      />
      {dots.map((p, i) => (
        <div
          key={i}
          style={{
            position: "absolute",
            left: p.x - p.s / 2,
            top: p.y - p.s / 2,
            width: p.s,
            height: p.s,
            borderRadius: p.s,
            backgroundColor: rgba(orb.color, 0.55),
          }}
        />
      ))}
      <div
        style={{
          position: "absolute",
          left: ox - halo,
          top: oy - halo,
          width: halo * 2,
          height: halo * 2,
          borderRadius: halo,
          backgroundImage: `radial-gradient(circle, ${rgba(orb.color, 0.5)} 0%, ${rgba(orb.color, 0.14)} 30%, ${rgba(orb.color, 0)} 70%)`,
        }}
      />
      <div
        style={{
          position: "absolute",
          left: ox - spike,
          top: oy - 1,
          width: spike * 2,
          height: 2,
          backgroundImage: `linear-gradient(90deg, ${rgba(orb.color, 0)}, ${rgba(orb.color, 0.85)}, ${rgba(orb.color, 0)})`,
        }}
      />
      <div
        style={{
          position: "absolute",
          left: ox - 1,
          top: oy - spike,
          width: 2,
          height: spike * 2,
          backgroundImage: `linear-gradient(180deg, ${rgba(orb.color, 0)}, ${rgba(orb.color, 0.85)}, ${rgba(orb.color, 0)})`,
        }}
      />
      <div
        style={{
          position: "absolute",
          left: ox - 9,
          top: oy - 9,
          width: 18,
          height: 18,
          borderRadius: 9,
          backgroundImage: `radial-gradient(circle, ${lights.daylight} 0%, ${rgba(orb.color, 0.95)} 45%, ${rgba(orb.color, 0)} 100%)`,
        }}
      />
    </div>
  )
}

const frame = {
  width: CARD_SIZE.width,
  height: CARD_SIZE.height,
  display: "flex",
  position: "relative" as const,
  fontFamily: "Jost",
  color: tokens.day50,
  backgroundColor: tokens.night950,
  backgroundImage: `linear-gradient(165deg, ${tokens.night900} 0%, ${tokens.night950} 55%, ${tokens.sodium900} 135%)`,
}

function Wordmark() {
  return <div style={{ position: "absolute", left: 72, top: 54, fontSize: 30, fontWeight: 300, color: tokens.day100 }}>Same Light</div>
}

function Footer() {
  return (
    <div style={{ position: "absolute", left: 72, top: 548, display: "flex", fontSize: 24, fontWeight: 300 }}>
      <span style={{ color: tokens.night300 }}>{CARD.invite}</span>
      <span style={{ color: tokens.day100, marginLeft: 14 }}>{siteHost()}</span>
    </div>
  )
}

function fit(text: string, sizes: [number, number][]): number {
  for (const [max, size] of sizes) if (text.length <= max) return size
  return sizes[sizes.length - 1][1]
}

/** One share card. With `slot`, the words area is left empty for the person's own device to fill. */
export async function renderCard(model: CardModel, opts: { slot: boolean; n: number; seed: string; cache: string }) {
  const orb = { depth: model.depth, color: model.color }
  const art = <SphereArt cx={940} cy={315} r={226} orb={orb} members={Math.max(0, opts.n - 1)} seed={opts.seed} />
  const scoreText = model.score !== null ? `${model.tierName}, ${model.score} ${CARD.outOf}` : CARD.early
  const rect = WORDS_RECT[model.style]

  const body =
    model.style === "common" ? (
      <div style={frame}>
        {art}
        <Wordmark />
        {!opts.slot && (
          <div
            style={{
              position: "absolute",
              left: rect.x,
              top: rect.y,
              width: rect.width,
              height: rect.height,
              display: "flex",
              alignItems: "center",
              fontSize: fit(model.sentence, [[44, 56], [70, 48], [200, 40]]),
              fontWeight: 300,
              lineHeight: 1.18,
            }}
          >
            {model.sentence}
          </div>
        )}
        {opts.slot && (
          <div style={{ position: "absolute", left: 72, top: rect.y + rect.height + 18, fontSize: 28, fontWeight: 300, color: tokens.lamp200 }}>
            {haveLine(opts.n, null)}
          </div>
        )}
        <div style={{ position: "absolute", left: 72, top: 452, display: "flex", alignItems: "center", fontSize: 28, fontWeight: 400 }}>
          <div style={{ width: 14, height: 14, borderRadius: 7, backgroundColor: model.color, marginRight: 14 }} />
          {scoreText}
        </div>
        <Footer />
      </div>
    ) : (
      <div style={frame}>
        {art}
        <Wordmark />
        <div style={{ position: "absolute", left: 66, top: 104, fontSize: model.score !== null ? 112 : 96, fontWeight: 200, color: model.color, lineHeight: 1.1 }}>
          {model.tierName}
        </div>
        {/* While scores are off, the early line already fills the feel area below; saying it twice read as a glitch. */}
        {model.score !== null && (
          <div style={{ position: "absolute", left: 72, top: 238, width: 588, fontSize: 34, fontWeight: 300, color: tokens.day100 }}>
            {`${model.score} ${CARD.outOf}`}
          </div>
        )}
        {!opts.slot && (
          <div
            style={{
              position: "absolute",
              left: rect.x,
              top: rect.y,
              width: rect.width,
              height: rect.height,
              display: "flex",
              alignItems: "center",
              fontSize: 34,
              fontWeight: 300,
              lineHeight: 1.25,
            }}
          >
            {model.feel}
          </div>
        )}
        <div style={{ position: "absolute", left: 72, top: rect.y + rect.height + 14, fontSize: 28, fontWeight: 300, color: tokens.lamp200 }}>
          {model.company}
        </div>
        <Footer />
      </div>
    )

  return new ImageResponse(body, {
    ...CARD_SIZE,
    fonts: await cardFonts(),
    headers: { "Cache-Control": opts.cache },
  })
}

/** The site's own preview: the sphere with one light in it, and the invitation. */
export async function renderSiteCard(title: string, line: string) {
  return new ImageResponse(
    (
      <div style={frame}>
        <SphereArt cx={900} cy={315} r={236} orb={{ depth: 0.62, color: lights.lamplight }} members={0} seed="site" />
        <div style={{ position: "absolute", left: 72, top: 150, fontSize: 92, fontWeight: 200, color: tokens.day50 }}>{title}</div>
        <div style={{ position: "absolute", left: 76, top: 282, width: 520, fontSize: 34, fontWeight: 300, lineHeight: 1.3, color: tokens.day100 }}>
          {line}
        </div>
        <Footer />
      </div>
    ),
    { ...CARD_SIZE, fonts: await cardFonts() }
  )
}
