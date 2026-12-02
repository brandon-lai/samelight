import { lights, tokens } from "@/lib/design"

/** The sphere's limb with your light up and to the right, where landings come to rest. */
export function Mark({ px }: { px: number }) {
  const u = px / 32
  const line = Math.max(1, 0.75 * u)
  const fade = (deg: number) =>
    `linear-gradient(${deg}deg, ${lights.lamplight}00, ${lights.lamplight}e6, ${lights.lamplight}00)`
  return (
    <div style={{ width: px, height: px, display: "flex", position: "relative", backgroundColor: tokens.night950 }}>
      <div
        style={{
          position: "absolute",
          left: 3 * u,
          top: 3 * u,
          width: 26 * u,
          height: 26 * u,
          borderRadius: 13 * u,
          // Grows slower than the icon, so the 180 px touch icon keeps a fine limb instead of a heavy ring.
          border: `${Math.max(1, Math.min(1.1 * u, 1.5 + 0.3 * u))}px solid ${lights.limb}`,
          backgroundImage: `radial-gradient(circle, ${tokens.sodium900} 0%, ${tokens.night900} 80%)`,
        }}
      />
      <div style={{ position: "absolute", left: 13 * u, top: 12 * u - line / 2, width: 12 * u, height: line, backgroundImage: fade(90) }} />
      <div style={{ position: "absolute", left: 19 * u - line / 2, top: 6 * u, width: line, height: 12 * u, backgroundImage: fade(180) }} />
      <div
        style={{
          position: "absolute",
          left: 16 * u,
          top: 9 * u,
          width: 6 * u,
          height: 6 * u,
          borderRadius: 3 * u,
          backgroundImage: `radial-gradient(circle, ${lights.daylight} 0%, ${lights.lamplight} 45%, ${lights.lamplight}00 100%)`,
        }}
      />
    </div>
  )
}
