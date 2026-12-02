// Every string a person reads, in one place. The held and rejected copy follows safe-messaging norms
// (no method talk, no alarm, help is available, hope without promises) and is flagged in the README
// for review by someone with crisis-support experience before launch.
import type { TierId } from "@/lib/score"
import type { SphereState } from "@/lib/sphere/snapshot"

export const SITE = {
  name: "Same Light",
  description:
    "Type one moment from your life and watch it land in a sphere of light, beside everyone who has lived it too, or out on the edge where only you have.",
} as const

export const PLACEHOLDERS = [
  "I got lost in a city where I didn't speak the language",
  "Someone let go of my bike and I kept riding",
  "My voice cracked in front of the whole class",
  "I saw snow for the first time as an adult",
  "I locked my keys in the car with the engine running",
  "A stranger paid for my coffee on a bad day",
  "I laughed so hard at a funeral I had to leave the room",
] as const

export const BOX = {
  label: "Share one experience from your life",
  hint: "One moment, in a sentence. Enter sends.",
  hintTouch: "One moment, in a sentence. Tap Send on your keyboard.",
  deepLinkPlaceholder: "Lived this too? Add yours, or any moment of your own",
  tooShort: (min: number) =>
    `A little more, please: at least ${min} characters.`,
  tooLong: (max: number) =>
    `That's over ${max} characters. One moment is enough.`,
  link: "Links can't go in. Tell it in your own words.",
  noise: "That looks like a held-down key. Try a moment from your life.",
  blocked: "That can't go in the sphere. Try a different moment.",
  busy: "Your last one is still landing.",
  hintPreview:
    "Preview: your words stay on this screen. Enter shows where it would land.",
  hintPreviewTouch:
    "Preview: your words stay on this screen. Tap Send to see where it would land.",
  loading: "The sphere is still loading. Try again in a moment.",
} as const

export const HEADER = {
  about: "About",
  home: "Same Light, back to the sphere",
} as const

/** The panel a share link opens with, above the box. */
export const DEEP = {
  untitled: "A moment someone shared with you",
  lived: (n: number) =>
    n === 1
      ? "1 person has lived this"
      : `${n.toLocaleString("en-US")} people have lived this`,
  /** "1,234 people have seen snow for the first time as an adult." Labels exist only at 5+ members. */
  have: (n: number, label: string) =>
    `${n.toLocaleString("en-US")} people have ${label[0].toLowerCase()}${label.slice(1)}.`,
  theirs: "Their light",
  score: (tier: string, score: number) => `${tier}, ${score} out of 100`,
  early: "Early light",
} as const

/** The share images. They never carry anyone's words; see SHARE.showWords for the on-device variant. */
export const CARD = {
  outOf: "out of 100",
  early: "Early light",
  earlyLine: "Scores switch on once enough people are in.",
  invite: "Where does yours land?",
} as const

export const NOT_FOUND = {
  title: "No light here",
  body: "This link doesn't point to anything in the sphere. It may be mistyped, or the moment it pointed to is gone.",
  home: "Back to the sphere",
} as const

export function othersLine(n: number): string {
  if (n <= 1) return "Only you, so far"
  if (n === 2) return "You and 1 other"
  return `You and ${(n - 1).toLocaleString("en-US")} others`
}

/**
 * The PRD's common card: "You and N others have [label]." Labels are written as past-participle phrases
 * so they complete it; without a public label the sentence ends on "lived this".
 */
export function haveLine(n: number, label: string | null): string {
  const what = label ? label[0].toLowerCase() + label.slice(1) : "lived this"
  if (n <= 1)
    return label ? `Only you, so far, have ${what}.` : "Only you, so far."
  return `${othersLine(n)} have ${what}.`
}

export function countLine(total: number, state: SphereState): string {
  const n = total.toLocaleString("en-US")
  if (state === "simulated") return `${n} simulated experiences`
  // The invitation only stands while entries are open.
  if (total === 0)
    return state === "open" ? "No lights yet. Yours can be the first." : "No lights yet"
  return total === 1 ? "1 experience shared" : `${n} experiences shared`
}

/** Warm copy per tier: a common result is company, not a low grade. */
export const TIER_LINES: Record<TierId, string> = {
  daylight:
    "Nearly everyone has lived this. You landed in the brightest part of the sky.",
  lamplight: "Very common. A lot of lights are on for this one.",
  candlelight: "Shared by many. Plenty of people know exactly what you mean.",
  firefly: "Uncommon. Out there, a few people would nod.",
  aurora: "Rare. Few people have seen this one.",
  supernova: "Only a few, or only you.",
}

export const RESULT = {
  heardAs: "Heard as",
  labelPending: (min: number) =>
    `Its shared name appears once ${min} people have lived it.`,
  labelPrivate: "This group's name is kept private.",
  scoreLabel: "Uniqueness",
  scoreFrozen: "Your score, as it was when you sent it.",
  earlyLight: "Early light",
  earlyLightLine: (unlockN: number) =>
    `Scores switch on once ${unlockN.toLocaleString("en-US")} experiences are in. Until then, every light is early.`,
  share: "Share",
  another: "Write another",
  remaining: (n: number) =>
    n <= 0
      ? "That was your last one today."
      : n === 1
        ? "1 more today"
        : `${n} more today`,
} as const

export const PREVIEW = {
  badge: "Preview",
  title: "This was a preview",
  body: "Same Light isn't taking entries yet, so your words never left this screen. They weren't sent, saved, matched or scored.",
  bodySimulated:
    "Same Light isn't taking entries yet, so your words never left this screen. They weren't sent, saved, matched or scored, and the lights around you are simulated.",
  again: "Try another",
} as const

export const SIMULATED = {
  badge: "Simulated",
  cluster: "Simulated cluster",
  sphere: "Simulated sphere",
} as const

export type HeldCategory =
  "self_harm" | "sexual_assault" | "abuse" | "violence" | "grief"

export const HELD = {
  title: "Held privately",
  body: "Thank you for trusting the sphere with this. It's here now, quietly, with no label and no score. Nobody else will see your words, and we don't keep them.",
  supportLead:
    "If this is weighing on you right now, you don't have to carry it alone.",
  lifeline:
    "In the US, call or text 988 any time to reach the 988 Suicide & Crisis Lifeline.",
  lifelineChat: "Chat at 988lifeline.org",
  elsewhere:
    "Outside the US, findahelpline.com lists free, confidential lines near you.",
  danger: "If you're in danger right now, call 911.",
  call: "Call 988",
  text: "Text 988",
  extra: {
    sexual_assault: {
      text: "RAINN's National Sexual Assault Hotline: 800-656-4673.",
      href: "tel:+18006564673",
    },
    abuse: {
      text: "National Domestic Violence Hotline: 800-799-7233, or text START to 88788.",
      href: "tel:+18007997233",
    },
  } as Partial<Record<HeldCategory, { text: string; href: string }>>,
  close: "Close",
} as const

export type RejectReason =
  | "nsfw"
  | "hate"
  | "targets_person"
  | "spam"
  | "not_experience"
  | "implausible"
  | "not_allowed"

export const REJECTED: { title: string } & Record<RejectReason, string> = {
  title: "This one didn't go in",
  nsfw: "The sphere stays safe for everyone to look at, so this one can't go in. If there's another way to tell the moment, try that.",
  hate: "Same Light is for moments you lived, not views about groups of people.",
  targets_person:
    "This one is about a specific person, so it can't go in. Try it without who it was. The moment is what matters here.",
  spam: "This looks like an ad or a link. Tell us something that happened to you.",
  not_experience:
    "We couldn't find a moment in that. Try one thing that happened to you, like getting lost somewhere you didn't speak the language.",
  implausible:
    "That one is hard to place as something that happened. Try a moment from your own life.",
  not_allowed: "This one can't go in the sphere.",
}

export const LIMITED = {
  title: "That's three for today",
  body: "Each one counts for more when there are only a few. Your words are still in the box.",
  resetsAt: (time: string) => `You can add another after ${time}.`,
  /** Replaces the box's "Enter sends" hint while the limit applies. */
  hint: (time: string) => `You can send this after ${time}.`,
} as const

export const ERRORS = {
  title: "That didn't go through",
  timeout:
    "That took too long to land. Your words are back in the box, so try again in a moment.",
  unavailable:
    "We couldn't check this one just now. Your words are back in the box, so try again in a moment.",
  botCheck: "The browser check didn't pass. Reload the page and try again.",
  network: "You seem to be offline. Your words are back in the box.",
  /** The server refused because entries are closed or paused (no models, or the model credit ran out). */
  pausedTitle: "Entries are paused",
  paused:
    "Same Light isn't taking new entries right now, so yours wasn't saved or scored. Your words are back in the box.",
} as const

export const SHARE = {
  title: "Share your light",
  description: "Pick a card. The link opens the sphere at your cluster.",
  styleLabel: "Card style",
  common: "Common",
  rare: "Rare",
  showWords: "Show my words on the image",
  showWordsNote:
    "Drawn on this device only. Your words are never in the link or on our server.",
  showWordsGone:
    "Your words were only kept on this screen, so they can't be added after a reload.",
  nativeShare: "Share image",
  download: "Download",
  copyLink: "Copy link",
  copied: "Link copied",
  cardAltCommon: (label: string) => `Same Light card: ${label}`,
  cardAltRare: (tier: string) => `Same Light card: ${tier}`,
} as const

export const SPHERE = {
  name: "Sphere of shared experiences",
  instructions:
    "Drag to turn it. With the sphere focused, the arrow keys turn it and name the light in front.",
  instructionsKeys:
    "With the sphere focused, the arrow keys turn it and name the light in front.",
  pause: "Pause motion",
  play: "Play motion",
  labelUnder: (min: number) =>
    `Its name stays private until ${min} people share it`,
  people: (n: number) =>
    n === 1 ? "1 person" : `${n.toLocaleString("en-US")} people`,
  noWebgl:
    "A still picture of the sphere. Your browser can't draw the live one.",
  loadFailed:
    "The sphere didn't load. Check your connection, then reload the page.",
  unavailable: "The sphere isn't available right now. Try again in a little while.",
} as const

// Labels and canonicals may end in a full stop; an announcement adds its own punctuation.
const clause = (s: string) => s.replace(/[.!?]+$/, "")

export const ANNOUNCE = {
  sending: "Sending your moment.",
  landedScore: (label: string, others: string, score: number, tier: string) =>
    `Landed. ${clause(label)}. ${others}. Uniqueness ${score}, ${tier}.`,
  landedEarly: (label: string, others: string) =>
    `Landed. ${clause(label)}. ${others}. Early light: scores aren't on yet.`,
  held: "Held privately. No label and no score. Support lines are listed below.",
  rejected: (msg: string) =>
    `Not added. ${msg} Your words are back in the box.`,
  limited: (time: string) =>
    `Daily limit reached. You can add another after ${time}.`,
  preview: "Preview only. Your words weren't sent, saved, matched or scored.",
  front: (label: string, people: string) =>
    `In front: ${clause(label)}, ${people}.`,
} as const

/** The About page (Read mode). Every claim here matches what the code does; keep them in step. */
export const ABOUT = {
  title: "About Same Light",
  description:
    "How a moment finds its place in the sphere, what the score means, and what is kept.",
  /** The banner while entries aren't open, per SphereState. */
  preview: {
    simulated:
      "Right now Same Light is a preview. The sphere is simulated, and nothing you type is sent anywhere, saved or scored.",
    preview:
      "Right now Same Light is a preview. Entries aren't open yet, so nothing you type is sent anywhere, saved or scored.",
  },
  intro:
    "Same Light is a sphere of light made of moments people have lived. Type one moment from your life, press Enter, and watch it land: deep in the bright core if a lot of people have lived it too, out near the rim if only a few have.",
  sections: [
    {
      title: "How a moment finds its place",
      body: [
        "Your words are checked for safety, then rewritten into a short, anonymous statement in English. Names, places, dates and the other details that make a story yours are taken out, so that everyone who lived the same moment ends up with the same statement. Moments whose statements mean the same thing share a light.",
        "Direction on the sphere is the kind of moment: travel, family, firsts, work and so on. Depth is how common it is. Brightness is how many people are in it, so a single person's moment is one faint point.",
      ],
    },
    {
      title: "The score",
      body: [
        "Uniqueness is 100 × (1 − ln n ÷ ln N), where n is how many people share your moment, you included, and N is everyone. Only you scores 100. It is fixed when you send your moment, while the count of people beside you keeps growing.",
        "With only a few entries, every moment looks rare, so scores stay off until 10,000 experiences are in. Until then every result is marked Early light, and depth and colour still show where it landed.",
      ],
      tiers: [
        ["Daylight", "0 to 19", "Nearly everyone has lived this"],
        ["Lamplight", "20 to 39", "Very common"],
        ["Candlelight", "40 to 59", "Shared by many"],
        ["Firefly", "60 to 79", "Uncommon"],
        ["Aurora", "80 to 94", "Rare"],
        ["Supernova", "95 to 100", "Only a few, or only you"],
      ] as [string, string, string][],
    },
    {
      title: "What other people can see",
      body: [
        "Nobody sees anyone else's words. A group of matching moments gets a short public name only once 5 people share it, and only after that name passes a second safety check.",
        "Share links and their images show that name, the count and your score. They never show your words unless you switch on Show my words, and that version is drawn on your own device, never on our server or in the link.",
        "There are no accounts, comments or likes.",
      ],
    },
    {
      title: "Moments held privately",
      body: [
        "Some moments are too heavy to turn into a statistic: self-harm, sexual assault, abuse, violence, and grief that is still raw. When the safety check sees one, it is held privately. It gets no public name and no score, it isn't counted, and its words are not stored. The result lists free support lines, including 988 in the US.",
      ],
    },
    {
      title: "What is kept, and for how long",
      body: [
        "Your words are encrypted and kept for 30 days in case abuse needs reviewing, then deleted. The anonymous statement and where it landed stay. Words held privately are never stored.",
        "Your words are sent to an AI model to be checked, rewritten and matched.",
        "We don't store IP addresses. The daily limit uses a scrambled version of your IP that changes every day, and a random device ID kept in a cookie, which we store only in scrambled form.",
      ],
    },
    {
      title: "Limits",
      body: [
        "Three moments a day per device, so each one counts. Each moment is 10 to 280 characters.",
      ],
    },
  ],
  turnstile:
    "An invisible check from Cloudflare Turnstile keeps automated traffic out.",
  contactTitle: "Contact",
  contactSlot:
    "[Slot: a contact address for questions and removal requests, waiting for the real one]",
  back: "Back to the sphere",
} as const
