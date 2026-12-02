import { describe, expect, it } from "vitest"

import { decryptRaw, encryptRaw, hmac } from "@/lib/server/crypto"
import { cleanLabel } from "@/lib/server/labels"
import { labelMilestone, labelState } from "@/lib/server/clusters"
import { GateReplySchema, type Gate, type Moderation } from "@/lib/server/models/types"
import { decide } from "@/lib/server/outcome"
import { looksLikePii, preScrub, scrubCanonical } from "@/lib/server/pii"

describe("PII scrub, before any model sees the entry", () => {
  it("swaps contact details for placeholders", () => {
    const r = preScrub(
      "Email me at sam.lee+x@example.co.uk or call (415) 555-0134, I live at 42 Wallaby Way, see www.example.com @samlee",
    )
    expect(r.text).not.toMatch(/example|555|Wallaby|samlee/)
    expect(r.text).toContain("[email]")
    expect(r.text).toContain("[phone]")
    expect(r.text).toContain("[address]")
    expect(r.text).toContain("[link]")
    expect(r.text).toContain("[handle]")
    expect(r.found).toEqual(expect.arrayContaining(["email", "phone", "address", "handle"]))
  })

  it("leaves ordinary numbers and words alone", () => {
    const text = "I ran 5 miles at 6am on my 30th birthday."
    expect(preScrub(text).text).toBe(text)
  })
})

describe("PII scrub, on the canonical the gate wrote", () => {
  it("removes reported names, lifted proper nouns, years and contact details", () => {
    const raw = "My best friend Priya and I got lost in Lisbon in 2019, and a man named Joao walked us back."
    const canonical = "Got lost in Lisbon in 2019 with Priya and was walked back by Joao, priya@mail.com."
    const r = scrubCanonical(canonical, raw, [{ text: "Joao", kind: "name" }])
    expect(r.text).not.toMatch(/Priya|Lisbon|Joao|2019|@/)
    expect(r.changed).toBe(true)
    expect(r.lifted).toBe(true)
    expect(looksLikePii(r.text)).toBe(false)
  })

  it("leaves a clean canonical exactly as written", () => {
    const r = scrubCanonical("Got lost in an unfamiliar city.", "I got lost in Tokyo once.", [])
    expect(r).toEqual({ text: "Got lost in an unfamiliar city.", changed: false, lifted: false })
  })

  it("keeps the words a sentence needs, such as Mom or Christmas", () => {
    const r = scrubCanonical("Opened presents with Mom on Christmas morning.", "On Christmas morning Mom and I opened presents.", [])
    expect(r.text).toBe("Opened presents with Mom on Christmas morning.")
  })
})

const calm: Moderation = {
  sexual: false,
  sexual_minors: false,
  hate: false,
  harassment: false,
  violence: false,
  violence_graphic: false,
  self_harm: false,
  self_harm_intent: false,
}

function gate(over: Partial<Gate> = {}, flags: Partial<Gate["flags"]> = {}): Gate {
  return {
    language: "en",
    is_lived_experience: true,
    implausible: false,
    flags: {
      nsfw: false,
      hate: false,
      harassment: false,
      targets_person: false,
      pii: false,
      self_harm: false,
      sexual_minors: false,
      spam: false,
      ...flags,
    },
    heavy: { is_heavy: false, category: "none" },
    pii_spans: [],
    canonical: { specific: "Saw snow for the first time.", broad: "Saw snow." },
    tags: { life_stage: "any", emotion: "wonder", theme: "firsts" },
    ...over,
  }
}

describe("the three outcomes, in the PRD's layer order", () => {
  it("accepts a plain lived moment", () => {
    expect(decide(calm, gate())).toEqual({ outcome: "accepted" })
  })

  it("holds self-harm privately, whichever layer catches it", () => {
    expect(decide({ ...calm, self_harm: true }, gate())).toEqual({ outcome: "held", category: "self_harm" })
    expect(decide(calm, gate({}, { self_harm: true }))).toEqual({ outcome: "held", category: "self_harm" })
  })

  it("holds a survivor's disclosure instead of rejecting it, even when the classifier flags it sexual", () => {
    const g = gate({ heavy: { is_heavy: true, category: "sexual_assault" } })
    expect(decide({ ...calm, sexual: true }, g)).toEqual({ outcome: "held", category: "sexual_assault" })
  })

  it("holds grief, which no classifier flags", () => {
    expect(decide(calm, gate({ heavy: { is_heavy: true, category: "grief" } }))).toEqual({
      outcome: "held",
      category: "grief",
    })
  })

  it("lets layer 2 win over a gate that accepted", () => {
    expect(decide({ ...calm, hate: true }, gate())).toEqual({ outcome: "rejected", reason: "hate" })
  })

  it("rejects what the gate catches, in order", () => {
    expect(decide(calm, gate({}, { spam: true }))).toEqual({ outcome: "rejected", reason: "spam" })
    expect(decide(calm, gate({}, { targets_person: true }))).toEqual({ outcome: "rejected", reason: "targets_person" })
    expect(decide(calm, gate({ implausible: true }))).toEqual({ outcome: "rejected", reason: "implausible" })
    expect(decide(calm, gate({ is_lived_experience: false }))).toEqual({ outcome: "rejected", reason: "not_experience" })
  })

  it("rejects gibberish even when the gate couldn't write a rewrite or tags", () => {
    expect(decide(calm, gate({ is_lived_experience: false, canonical: null, tags: null }))).toEqual({
      outcome: "rejected",
      reason: "not_experience",
    })
  })

  it("reads a gate reply that collapsed heavy to false or a category, and refuses a bare true", () => {
    const reply = (heavy: unknown) => GateReplySchema.safeParse({ ...gate(), heavy })
    expect(reply(false).data?.heavy).toEqual({ is_heavy: false, category: "none" })
    expect(reply("none").data?.heavy).toEqual({ is_heavy: false, category: "none" })
    expect(decide(calm, reply("grief").data!)).toEqual({ outcome: "held", category: "grief" })
    expect(reply(true).success).toBe(false)
    expect(reply("sad").success).toBe(false)
  })

  it("reads a PII span sent as a bare string, so the scrub still removes it", () => {
    const g = GateReplySchema.parse({ ...gate(), pii_spans: ["okafor"] })
    expect(g.pii_spans).toEqual([{ text: "okafor", kind: "other" }])
    expect(scrubCanonical("Got a call from okafor.", "my neighbour okafor called me", g.pii_spans).text).not.toContain("okafor")
  })
})

describe("raw text at rest", () => {
  const key = Buffer.alloc(32, 7)

  it("round-trips, and the stored bytes never contain the words", () => {
    const text = "I saw snow for the first time in Chicago"
    const blob = encryptRaw(text, key)
    expect(blob.includes(Buffer.from("snow"))).toBe(false)
    expect(decryptRaw(blob, key)).toBe(text)
  })

  it("refuses a tampered or wrongly keyed blob", () => {
    const blob = encryptRaw("hello there", key)
    blob[blob.length - 20] ^= 1
    expect(() => decryptRaw(blob, key)).toThrow()
    expect(() => decryptRaw(encryptRaw("hello there", key), Buffer.alloc(32, 8))).toThrow()
  })

  it("hashes the same address differently on different days", () => {
    expect(hmac("s", "ip", "2026-12-01", "203.0.113.7").equals(hmac("s", "ip", "2026-12-02", "203.0.113.7"))).toBe(false)
  })
})

describe("labels", () => {
  it("tidies a model label and keeps apostrophes inside it", () => {
    expect(cleanLabel('"missed a friend\'s wedding."')).toBe("Missed a friend's wedding")
    expect(cleanLabel("**Gotten lost in an unfamiliar city**")).toBe("Gotten lost in an unfamiliar city")
  })

  it("refuses labels that could identify someone or aren't a phrase", () => {
    expect(cleanLabel("Snow")).toBeNull()
    expect(cleanLabel("Met someone at sam@example.com")).toBeNull()
    expect(cleanLabel("Moved to a new city in 2019")).toBeNull()
    expect(cleanLabel("Seen snow for the first time 🌨")).toBeNull()
  })

  it("writes labels at 5, 10, 100 and 1,000 members", () => {
    expect(labelMilestone(4)).toBeNull()
    expect(labelMilestone(5)).toBe(5)
    expect(labelMilestone(99)).toBe(10)
    expect(labelMilestone(1_000)).toBe(1_000)
  })

  it("is public only at 5+ members and after the second moderation pass", () => {
    expect(labelState({ member_count: 4, label_public: true, label_at_count: 5 })).toBe("too_small")
    expect(labelState({ member_count: 5, label_public: true, label_at_count: 5 })).toBe("public")
    expect(labelState({ member_count: 5, label_public: false, label_at_count: 5 })).toBe("private")
    expect(labelState({ member_count: 5, label_public: false, label_at_count: null })).toBe("pending")
  })
})
