---
version: alpha
name: Same Light
description: Night sky, real light. Every colour is computed from the light source a tier is named after.
colors:
  primary: "#f9aa58"
  on-primary: "#03050c"
  primary-strong: "#ffbe7b"
  background: "#080b14"
  background-zenith: "#03050c"
  skyglow: "#231103"
  surface: "#0e121d"
  surface-raised: "#171b27"
  hairline: "#292d39"
  disabled: "#494d57"
  muted: "#babdc6"
  foreground: "#f7eee9"
  foreground-soft: "#ede2dd"
  light-daylight: "#fef0e9"
  light-lamplight: "#ffb86a"
  light-candlelight: "#f18f40"
  light-firefly: "#cfef46"
  light-aurora: "#8ee327"
  light-aurora-red: "#f2706e"
  light-supernova: "#d4e4ff"
typography:
  wordmark:
    fontFamily: Jost
    fontSize: 22px
    fontWeight: 350
    lineHeight: 1
  input:
    fontFamily: Jost
    fontSize: 19px
    fontWeight: 400
    lineHeight: 1.45
  score:
    fontFamily: Jost
    fontSize: 56px
    fontWeight: 200
    lineHeight: 1
    letterSpacing: -0.02em
    fontFeature: "'tnum' 1"
  title:
    fontFamily: Jost
    fontSize: 22px
    fontWeight: 400
    lineHeight: 1.3
  body:
    fontFamily: Jost
    fontSize: 16px
    fontWeight: 400
    lineHeight: 1.5
  meta:
    fontFamily: Jost
    fontSize: 14px
    fontWeight: 400
    lineHeight: 1.4
    fontFeature: "'tnum' 1"
  hint:
    fontFamily: Jost
    fontSize: 13px
    fontWeight: 400
    lineHeight: 1.35
rounded:
  inner: 12px
  glass: 24px
  card: 32px
  pill: 999px
spacing:
  hairline: 1px
  xs: 4px
  sm: 8px
  md: 12px
  lg: 16px
  xl: 24px
  2xl: 40px
components:
  glass-input:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.glass}"
    typography: "{typography.input}"
    padding: 14px
  result-card:
    backgroundColor: "{colors.surface}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.card}"
    padding: 16px
  button-primary:
    backgroundColor: "{colors.primary}"
    textColor: "{colors.on-primary}"
    rounded: "{rounded.inner}"
    height: 44px
  button-primary-hover:
    backgroundColor: "{colors.primary-strong}"
    textColor: "{colors.on-primary}"
  button-ghost:
    textColor: "{colors.foreground}"
    rounded: "{rounded.inner}"
    height: 44px
  button-ghost-hover:
    backgroundColor: "{colors.surface-raised}"
    textColor: "{colors.foreground}"
  cluster-label:
    backgroundColor: "{colors.surface-raised}"
    textColor: "{colors.foreground}"
    rounded: "{rounded.inner}"
    typography: "{typography.meta}"
  badge-early-light:
    backgroundColor: "{colors.surface-raised}"
    textColor: "{colors.primary-strong}"
    rounded: "{rounded.pill}"
    typography: "{typography.meta}"
---

## Overview

**Mode:** Experience on `/` and `/s/[id]` (the sphere leads, the interface recedes), Read on `/about`.

**Scene sentence.** Someone in bed late at night, phone at arm's length, the screen the only light in the room, taps a friend's share card and has under a minute of attention to give. So: dark, one input, almost no chrome, and type that stays legible at arm's length.

**Mechanism in one sentence.** You add one moment from your life, it becomes a light, and how deep that light sinks into everyone else's shows how many people have lived it too.

**The rut.** Every particle-sphere demo ships the same page: pure black, cyan and magenta points, a purple gradient, Inter or Space Grotesk, a white 10% glass border. A neighbouring PRD ("a globe of shared X") would land there without deciding anything.

**The world: real light at night.** Things from the audience's own life, across material families:

- a city seen from a plane window at night, dense and warm downtown and sparse at the edges (sodium and tungsten on dark ground)
- candles at a vigil (wax and flame)
- fireflies over a summer lawn (bioluminescence)
- the porch light left on for someone (glass and tungsten)
- an aurora seen once on a trip (gas emission in the upper atmosphere)
- the lit windows of an apartment block at dusk (glass, curtains, lamps)

The tier names already point here: Daylight, Lamplight, Candlelight, Firefly, Aurora, Supernova are all real light sources. So the palette is **not picked, it is computed**. `scripts/palette.mjs` integrates each source's real spectrum (a Planck curve, an emission line, a measured bioluminescence band) against the CIE 1931 colour matching functions and converts to OKLCH. `scripts/tokens.mjs` builds the ramps from those hues.

| Source | Physics | Hue (OKLCH) |
| --- | --- | --- |
| Daylight | the Sun's photosphere, 5772 K | 48.8 |
| Lamplight | incandescent bulb, 2700 K | 64.9 |
| Candlelight | paraffin flame, 1900 K | 56.1 |
| Firefly | *Photinus pyralis*, peak 562 nm, 70 nm wide | 120.0 |
| Aurora | atomic oxygen, 557.7 nm green line (630.0 nm red line above it) | 132.1 (23.4) |
| Supernova | young core-collapse photosphere, 20,000 K | 268.8 |
| Night neutrals | blue-hour skylight, 12,000 K | 269.8 |
| Horizon skyglow | high-pressure sodium streetlight, 2100 K | 59.0 |

Common experiences sink to a warm core of daylight and lamplight, like a downtown seen from the air. Rare ones stay out on the cold shell as firefly, aurora and supernova. Depth, colour and temperature all say the same thing.

**Mirror test.** The first instinct was a blue-black ground with cyan and violet points: the rut exactly. Changed: colour now comes from physics, the core is warm instead of electric, and the night carries a faint sodium skyglow on the horizon (everyone else's light, literally lighting the sky). A neighbouring PRD would not compute its palette from the Planck curve of a candle.

**Signature: the flight and the landing depth.** Your words collapse into one point of lamplight, fly back into the sphere, and sink. How far they sink tells you how many people share the moment before a single word of the result appears.

## Colors

**Posture: restrained ground, committed light.** The interface is night neutrals plus one accent (lamplight). Everything else that is coloured is a light in the sphere, and its colour is its tier.

- **Primary (#f9aa58), lamplight 2700 K.** Focus rings, the caret, the selected state, the primary button, your own orb. Text on it is night (10.6:1).
- **Night (#080b14 background, #03050c zenith).** Tinted with the 12,000 K blue-hour hue at chroma 0.02, never pure black.
- **Skyglow (#231103).** The bottom of the page gradient, at very low lightness: sodium light scattered off the low sky.
- **Foreground (#f7eee9).** The Sun at 5772 K at lightness 0.955, never pure white.
- **Muted (#babdc6).** Secondary text. It holds 4.5:1 on the glass in the worst case (see below).
- **Tier lights.** Emissive colours for the shader and for the swatch on the result card. Each tier also has a behaviour taken from its source: candles wander slowly, fireflies flash about 0.3 s every 5.5 s (the male *P. pyralis* courtship interval), aurora clusters take the 630 nm red at their outer edge, supernova points carry a hotter core. Under reduced motion all of it is steady.

**Text over the canvas.** Text never sits on the sphere itself: the header and the notes sit on the dark sky around it, and everything near the sphere (the box, the card, the label) is on glass. The glass carries a tinted fill (`--glass-fill`, night-850 at alpha 0.7) under `backdrop-filter: blur(18px) brightness(0.5) saturate(1.15)`, so even the white-hot core behind it is pulled under the text. Where `backdrop-filter` is missing, the fill goes to alpha 0.94 instead. The worst case (the bloomed core directly behind the card) is checked by sampling pixels in the captures, not by `contrast.mjs`, which cannot see a canvas.

**Lowest measured pair:** 6.45:1, the header count over the zoomed sphere's blue limb at 390px. On glass, the lowest is 8.75:1 (the hover label's count). See *Verification*.

## Typography

**Jost**, a libre revival of Paul Renner's Futura (SIL OFL). Futura is the face on the plaque the Apollo 11 crew left on the Moon, which is the right ancestry for a thin geometric sans about light. Weights 200 to 400 only: 200 for the score numerals and the 40px headings, 350 for the 22px wordmark, and 400 for everything read or typed below that, labels and buttons included. The thin look lives at display sizes: nothing under 28px goes lighter than 350, and nothing under 18px lighter than 400, because thin strokes fade on a phone at arm's length. (The fresh-eyes review caught body text at 350 and the typed line at 300.) The hierarchy comes from weight and size inside one family.

A second family was deliberately not added: the interface has about a dozen strings, and a second Latin face would be decoration. The second "face" is the CJK fallback stack (Hiragino Sans, Yu Gothic, Noto Sans JP), because people type in Japanese from day one.

- Numerals use `tnum` wherever they can change (the live count, the score), so digits never jitter.
- The score is fluid: `clamp(56px, 9vw, 72px)`. The front matter records the maximum.
- Inputs never drop below 16px (iOS zooms the page under that).
- `text-wrap: balance` on the cluster label and card titles, `pretty` on body copy.

## Layout

- The sphere is the page. It is centred a little above the middle so the lower third stays clear for the glass box, which sits in the lower third as the PRD says.
- Header: the wordmark with the live count under it on the left, plus a badge whenever what you see isn't open and real (Simulated with no database, Preview while entries aren't open); About and the pause-motion control on the right. Nothing else. It sits on the dark sky above the sphere, never over it at rest. A deep link's zoom on a phone can bring the limb up behind the count, where it still measures 6.45:1.
- The result card appears above the box, never over the landing cluster.
- At 390px the box spans the width minus 12px margins and rides above the keyboard (`visualViewport`), the card takes the box's place at the bottom, and the sphere sits in the upper half so the landing stays visible. A note about how the sphere is drawn (a still, a failed load) moves from the header to just above the box below 768px, where it can't cover the sphere.
- Spacing scale: 4, 8, 12, 16, 24, 40.

## Elevation & Depth

There is one surface material: **glass**. It is the PRD's: backdrop blur, a 1px light border, a faint inner glow, rounded corners.

- Fill: night-850 at alpha 0.7 (`--glass-fill`), behind a blur that also halves the brightness of whatever is under it. Over the darkest sky it reads as a slightly lifted panel; over the bright core it keeps text legible.
- Border: a real 1px border (the glass box is an input, which is where real borders belong), daylight at 16%.
- Inner glow: `inset 0 0 24px` lamplight at 7%, plus a 1px top highlight at 10%. It is the lamp inside the glass, not a halo around it.
- The tooltip and the share dialog use the raised glass (night-800 at alpha 0.92) because they sit on top of glass or of the sphere's brightest region. The dialog's backdrop is a night scrim at alpha 0.6.
- There are no outer shadows and no glow halos on UI. Glow belongs to light sources, which live in the canvas; the glass separates from the points behind it by blur and dimming, not by a drop shadow.

## Shapes

Concentric radii: outer = inner + padding.

- Card and dialog 32px = button or preview image 12px + 20px padding. Text and buttons share that 20px column, the same inset as the text in the glass box, so a card stacked on the box lines up with it.
- Glass box 24px = 12px inner + 12px padding.
- Pills (the Early light badge, the remaining count) are fully rounded.
- Points of light are round by physics: a Gaussian core plus a faint Moffat halo, like a star through a lens. Decoration (the core haze and the twilight limb on the sphere's rim) is continuous, with no point structure, so it never reads as an entry.

## Light

The sphere is a light model, not a particle effect. Everything in it follows from "each entry is a point source seen through a lens at night".

- **A point** is a Gaussian core (the Airy disk's central lobe) plus a faint Moffat halo (lens and atmospheric scatter), drawn on an instanced camera-facing quad and added to the frame (additive blending), so overlapping light sums the way light does. Bloom (mipmap blur, luminance threshold) spreads only what is brighter than the dark-adapted threshold.
- **Depth is commonness.** Radius = 0.14 + 0.86 × s^1.4, where s is the PRD's uniqueness score / 100, computed in the vertex shader from n and ln N. A singleton sits on the shell; a cluster everyone shares sinks to the warm core. One uniform moves every light as N grows.
- **Direction is topic.** Forty seeded theme anchors in eight families sit on a Fibonacci sphere, ordered so neighbouring families border each other (travel beside firsts, childhood beside family). The gate tags each entry with a theme, and within a theme's cap (0.3 rad) a fixed seeded projection of the embedding places a cluster, so similar moments sit near each other. This is the MVP answer to "direction means topic"; UMAP is Phase 2.
- **Auto-exposure.** Like an eye adapting to a lit city, every light dims with the crowd so the summed disc never clips (target mean 0.22 in linear light, floor 0.04). The highlighted cluster is exempt, which is how a hover or a landing reads.
- **Mesopic colour.** Dim lights lose colour to a dark-adapted eye (the Purkinje shift), so colour follows how much light a point carries. Members, and the leads of small clusters, keep about a third of their tier's chroma; a lead gains the rest as its cluster grows from about 150 to 1,000 people. That is set by the cluster's real size, not by how many points are drawn, so a phone (which draws a single point per cluster when the sky is full) shows the same sky as a laptop. A highlighted cluster (your light, a hover, a deep link) shows its full colour, which is how a rare light reveals its tier. The first renders gave every lead full colour; on a phone every point was a lead and the shell read as lime.
- **Tier behaviours**, each from its namesake: candlelight wanders and flickers softly, fireflies flash 0.3 s every 5.5 s (the male *Photinus pyralis* interval), aurora clusters shimmer and take the 630 nm red line at their edge, supernova points have a hotter, tighter core. All of it freezes when motion is off.
- **Atmosphere is never points.** The twilight limb (blue-hour skylight at chroma 0.10, a thin band where the line of sight grazes the shell) and the warm haze of the core are continuous radial profiles in a separate pass, so decoration can never be mistaken for an entry. The cold-start sky is the limb, the haze and a few real lights, with nothing invented to fill it.
- **Your light** is the only one with diffraction spikes: four thin rays, the way a lens draws the brightest star in a frame. They grow in as it lands, while it takes its tier's colour, and stay while the result is open. A held entry's light is the exception: it stays a quiet, uncoloured point at a fixed depth, with no spikes and no tier, because a held moment gets no public number of any kind.
- **Budget.** Desktop draws up to 40,000 points (48 per cluster) and switches distant clusters to one sprite each above 12,000; mobile draws up to 12,000 (10 per cluster), switches above 3,000, renders at device pixel ratio 1.25 at most, and replaces the 7-level mipmap bloom with a half-resolution Kawase blur. The frame loop stops when the canvas is off-screen or the tab is hidden.
- **The still.** Without WebGL, a 2D canvas draws the same snapshot with the same model, in linear light: each point is splatted with the shader's radial profile into a float buffer, bloomed (bright pass, quarter-resolution blur, added back), clipped and encoded to sRGB once, as the live pass does. The layer carries its own alpha (the brightest channel), so it adds to the sky instead of covering it. It redraws only when the view or the snapshot changes, never on a timer.

## Components

All behaviour comes from shadcn/ui on Base UI, re-themed here; nothing is hand-rolled.

- **Glass input** (textarea): grows from one line to three; Enter sends, Shift+Enter does nothing (one moment, one line). `enterkeyhint="send"`. A visible hint below it says how to send. The accessible name is "Share one experience from your life". While the daily limit applies, the hint says when the words in the box can go instead ("You can send this after 7:00 PM.").
- **Result card** (Card): label, "You and N others", the score in Jost 200 with its tier name and swatch, the live count, Share and Write another. On a short screen the text scrolls inside the card while its actions stay pinned, and the lower edge fades, one line deep (1.5rem), while there's more. The held card:
  - shows no daily count, because a tally right after a disclosure reads as an invitation to go again
  - keeps hotline numbers on one line
  - lists "call 911" first, directly under Call 988 and Text 988, so a short screen cuts the other lines and never this one
  - grows to the viewport less the header (`calc(100dvh - 7rem)`) before it scrolls

  Measured: the 911 line is clear of the fade at 375×667 and 320×568.
- **Cluster label** (Tooltip with a virtual anchor at the cluster's screen position): label and count, or "Its name stays private until 5 people share it" under five.
- **Toast** (Sonner): copy-link confirmation only.
- **Share dialog** (Dialog, ToggleGroup, Switch): Common or Rare card, the "Show my words" toggle (off by default, drawn on this device only), Share, Download, Copy link.
- **Buttons**: 44px tall. Primary is a lamplight fill with night text. Outline (Call 988, Text 988, Back to the sphere) is a 1px input border on whatever glass it sits on. Ghost has no fill of its own, only the raised step on hover, and is only ever a card's quiet last action (Write another, Close); a ghost that leads its row is pulled 16px left so its label sits on the text column. Press scales to 0.96 over 150ms ease-out under `motion-safe`, never when disabled. `buttonVariants` always merges its classes: unmerged, outline links kept both border colours, the transparent one won, and the crisis card's two key actions rendered as captions.
- **Modes.** The site runs in one of four, and the header, the box's hint, the result card and About each say which:
  - *Simulated* (no database): the seeded sphere, a Simulated badge, and "simulated" on the count and on every hover label. A landing is a preview.
  - *Preview* (a database, but entries aren't open, as on production today): the real sphere, which at launch is the empty cold-start sky, so the count reads "No lights yet" beside a Preview badge. The hint says the words stay on this screen, the page sends nothing, and the card after a landing reads "This was a preview". About opens with a one-line banner.
  - *Open*: no badge. Before the first entry the count reads "No lights yet. Yours can be the first."; the invitation appears only when it can be accepted.
  - *Paused* (the model provider refused mid-flight, for example when credit ran out): the orb drifts back toward the box, never the rejected dissolve. The card reads "Entries are paused", the words go back into the focused box, and the status region reads both lines.

  The empty sky is a designed state, not a gap: the twilight limb and the core's haze carry it, and nothing is drawn to fake a crowd.
- **Focus**: a 2px lamplight outline 2px outside the control (4px around the sphere, around the whole glass box for the textarea), shown instantly on keyboard focus. In Tailwind 4, `outline-none` also sets the outline-style variable to `none`, so every `focus-visible:outline-2` names `focus-visible:outline-solid` too; the Tab pass found every ring missing without it.

## Motion

- Curves: `--ease-out: cubic-bezier(0.23, 1, 0.32, 1)` for UI. Never ease-in or bounce on UI.
- Durations: 150ms (press, exits), 200ms (hover, colour), 300ms (enters). UI motion never exceeds 300ms.
- **The one authored moment is the flight**, and it is deliberately slow: 1.5 to 2.5 s, longer only while the server is still thinking. Letters glow and collapse into a point (400ms), the orb flies along a cubic Bézier into the screen with a trail, the sphere turns the target cluster toward you, the orb sinks to its depth, the cluster pulses and its siblings brighten together, and 300ms later the card enters.
- Idle: the sphere turns once every 4 minutes, with slight parallax from the cursor. A pause control stops all of it (WCAG 2.2.2).
- **Reduced motion:** no flight, no rotation, no parallax, no flicker. The orb fades in at its spot and the card cross-fades in. Opacity cross-fades remain; movement, scale and blur go.
- Rejected: the orb flickers twice and dissolves (600ms). Rate-limited and preview never use the dissolve, since it reads as a rejection: the orb simply fades back toward the box.

## Do's and Don'ts

- Do keep every colour on a token; the hex mirror in `lib/design.ts` exists only because Satori cannot read CSS variables.
- Do keep text off the sphere: on glass near it, on the dark sky around it.
- Do let common results feel warm: a big cluster is company, not a low grade.
- Don't add glow halos, gradient text, purple-to-blue, tracked-caps eyebrows or icon-card grids.
- Don't render decorative light as points. Points are entries; decoration is continuous.
- Don't show a score before it means something; "Early light" stands in until the threshold.
- Don't put anyone's raw words anywhere another person can load them.

## Verification

Every number here was measured against a running build. "Fixture" means a local database seeded with 12,377 entries in power-law clusters (scores on). "Preview" means the first deploy's mode: no database, a simulated sphere. "Preview with a database" is production today: real, empty, with entries not open.

**Static lint** (`sloplint.mjs app components lib --scope app`, 30 files): 0 WARN, 1 FAIL, 4 dismissed.

- The FAIL is gate 20 ("no Hallmark stamp"), which is hallmark's own bookkeeping and a known false positive outside its flow.
- Two gate-29 dismissals are the glass itself (backdrop blur on a translucent fill, and the faint inner glow). The PRD specifies both.
- The other two (gate 29 and F24 on `.empty-sphere`) are the 404's empty sphere: the same limb light the live sphere draws, not a halo added to a UI surface. The waiver sits next to the rule in `globals.css`.

**Motion scan** (transitions-agent 0.11.2): 92/100.

- The one "major" finding is the share dialog "popping". That's a false positive: the scanner reads the usage site, while `components/ui/dialog.tsx` fades in over 200ms and out over 150ms, with a 0.97 zoom under `motion-safe`.
- Four info notes:
  - The Switch could use a 350ms toggle recipe. It's kept at 200ms so that no UI motion passes 300ms.
  - The scanner reads the Tooltip and Dialog as dropdown menus. The Tooltip already grows from `--transform-origin`.
- The deliberate slow motion is the flight (1.5–2.5 s), the one authored moment.

**Contrast.** `contrast.mjs` measures only the 404's button (10.59:1). Every other text run sits on the page's gradient sky or over the canvas, which it can't see, so contrast was measured by pixels instead.

The method: hide the glyphs, capture the real GPU render, sample every pixel under each text run's box, and judge the run by its worst pixel against WCAG 2.2.

Results, all at 1440 and 390, 0 failing runs:
- Preview idle and typing: lowest 10.53:1.
- Hover label: lowest **8.75:1**, the count "5,000 people" on the raised glass over the sphere. That's the lowest pair anywhere on glass.
- About: 10.15:1.
- 404: 9.76:1.
- Fixture landed card: 10.05:1. Rejected, limit, under-5 and share dialog: 9.23:1 or more.
- Deep link at 390: **6.45:1**. This is the lowest anywhere: the header count "12,385 experiences shared", where the zoomed sphere's blue limb (#2c3555) passes behind it.
- Held card at 390: the raw worst reading is 4.54:1, an artefact. The sampled "background" is the link's own underline (#494d57), which stays visible when the glyphs are hidden, and a crop confirms it. The fill under those links is 10.6:1.
- Production with the database (the empty sky, Preview badge), idle and the "This was a preview" card: lowest 10.59:1 ("Try another" on lamplight). "No lights yet" is 10.86:1.
- Paused card (a real gateway refusal, local): lowest 10.53:1, the box hint. "Entries are paused" is about 17:1.

**Keyboard.**
- A real-key Tab pass gives every stop a visible ring and a name. The first pass found every ring missing (the Tailwind 4 `outline-none` trap, see Components).
- With focus on Share, Enter opens the dialog and moves focus to the first card style. Escape closes it and returns focus to Share, with its ring visible.
- On the focused sphere, an arrow key turns it and names the cluster in front, in the label and in the status region ("In front: …, 4 people."). Escape closes the label and leaves focus, ring visible, on the sphere.

**Frame time** (GPU=1, real GPU through ANGLE Metal on an M3 Pro, uncapped, at the canvas's real drawing-buffer size):
- Desktop at 1440×900, device pixel ratio 2 (canvas capped at 1.5): 39,834 points drawn, LOD on. Average 2.87 ms, p95 5.1 ms.
- Phone at 390×844, DPR 3 (canvas capped at 1.25): 9,573 points. Average 1.64 ms, p95 3.5 ms.

Both are well inside the 16.7 ms frame at 60 fps. The frame loop stops when the canvas leaves the viewport or the tab hides; the frame counter stays flat while off-screen. The still fallback redraws only on a view or snapshot change: 36–48 ms at 1440 and 9–14 ms at 390.

**Bugs the renders found**, none of which a type check would:
- The cluster label spread its state wrongly and showed stale text.
- The still was overexposed, drew a visible rectangle, and then a black box where it should add light.
- Every lead point on a phone was lime (full tier colour), which led to the mesopic colour rule.
- Focus rings were invisible.
- The result card's text and buttons sat off the glass box's column.
- The gate's JSON schema collapsed under the local model.
- One bad tag dropped all of them.
- Live-region announcements ended in a double period.
- The rare share card for Early light printed "Scores switch on once enough people are in." twice, and the second copy ran into the sphere art.
- The outline buttons (Call 988, Text 988, Back to the sphere) had no border. cva appends `className` without merging, so the base `border-transparent` beat `border-input`. `buttonVariants()` now merges its output.
- The scroll fade showed on the landed card at 390 with nothing to scroll. Jost's font box at the 56px `leading-none` score overhangs its line by about 12px, and Chrome counted that as scrollable overflow. The numeral now clips to its box, and its ink sits inside it.

**Fresh-eyes review** (a subagent with no history, following better-interface).
- Round 1: `ship`, with no HIGH findings. It raised three MEDIUM:
  - Type weights were below the floor.
  - Outline buttons had no border.
  - On the held card, the RAINN number broke across lines, "call 911" wasn't a link, and the daily count showed after a disclosure.
- It also raised four LOW:
  - The limit hint still said "Enter sends".
  - A one-word orphan.
  - The 404 text crossed its circle at 390.
  - The contact line is a marked slot.
- All except the marked slot were fixed in one batch, and the cards were re-measured at 1440, 390, 375×667 and 320×568.
- Round 2: `fix`. Every round-1 fix checked out, but it found one HIGH: at 375×667, the held card's last line, "If you're in danger right now, call 911.", sat just below the scroll edge with no cue.
  - The fix: the 911 line moved to the top of the list, the card's cap became the viewport less the header, and the fade became one line deep. The fade had dimmed the 911 line at 320×568.
  - The cards were re-measured and the Tab order re-checked.
  - The same batch lined the About header up with its column (a LOW finding).
  - This batch was not re-reviewed; the review stops at two rounds.
