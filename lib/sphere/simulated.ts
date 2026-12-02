// Seeded simulated data for the no-database mode. Cluster sizes follow a power law (alpha = 2), as
// the PRD expects real sizes to, so the deep core, the long tail of faint singletons and the point
// budget are all exercised before a single real entry exists. Everything built from this is labelled
// "simulated" wherever it shows, and it is never mixed with real entries.
import { mulberry32 } from "@/lib/prng"
import { clusterDirection } from "@/lib/sphere/layout"
import { MIN_LABEL_MEMBERS, type Snapshot } from "@/lib/sphere/snapshot"
import { THEMES, themeIndex } from "@/lib/sphere/themes"

export const SIMULATED_SEED = 20261201
export const SIMULATED_TARGET_TOTAL = 90_000
const MAX_CLUSTER = 5_000

// Example labels for the largest simulated clusters. They are everyday moments, written for the
// simulation; none is a real person's entry.
const EXAMPLE_LABELS: [string, string][] = [
  ["Got lost in a foreign city", "lost"],
  ["Learned to ride a bike from a parent", "learning"],
  ["Spilled coffee on a laptop", "mishaps"],
  ["Locked the keys in the car", "home"],
  ["Saw snow for the first time", "firsts"],
  ["Got picked last for a team", "school"],
  ["Missed a flight", "travel"],
  ["Cried at a friend's wedding", "commitment"],
  ["Had a crush who never knew", "romance"],
  ["Overslept on an important day", "sleep"],
  ["Moved to a new city alone", "moving"],
  ["Fell asleep on a train and missed the stop", "city"],
  ["Got a first paycheck", "money"],
  ["Saw the northern lights", "wonder"],
  ["Threw a surprise party that wasn't a surprise", "celebration"],
  ["Adopted a dog from a shelter", "animals"],
  ["Broke a bone as a kid", "injury"],
  ["Got food poisoning on vacation", "illness"],
  ["Got braces as a teenager", "body"],
  ["Burned dinner for guests", "food"],
  ["Failed a driving test", "failure"],
  ["Got laid off", "career"],
  ["Started a job knowing no one", "beginnings"],
  ["Said goodbye at an airport", "endings"],
  ["A stranger returned a lost wallet", "kindness"],
  ["Stayed up all night talking with a friend", "friendship"],
  ["Had a first kiss", "romance"],
  ["Got dumped by text", "heartbreak"],
  ["Taught a parent to use a phone", "parents"],
  ["Fought a sibling for the front seat", "siblings"],
  ["Learned a family recipe from a grandparent", "grandparents"],
  ["Heard a baby's heartbeat for the first time", "parenthood"],
  ["Was home alone for the first time", "childhood"],
  ["Snuck out at night as a teenager", "teenage"],
  ["Forgot the lines on stage", "music"],
  ["Watched a total solar eclipse", "wonder"],
  ["Ran a first race", "achievement"],
  ["Almost got hit by a car", "danger"],
  ["Never got to say goodbye", "regret"],
  ["Got caught in a downpour", "nature"],
  ["Waved back at someone waving at someone else", "mishaps"],
  ["Sent a text to the wrong person", "mishaps"],
  ["Walked at graduation", "school"],
  ["Lost a tooth at school", "childhood"],
  ["Got a tattoo", "body"],
  ["Ate something too spicy to finish", "food"],
  ["Dreamed that teeth were falling out", "sleep"],
  ["Got promoted", "achievement"],
  ["Worked a holiday shift", "work"],
  ["Took a train across a country", "travel"],
  ["Got stuck in an elevator", "city"],
  ["Swam in the ocean for the first time", "firsts"],
  ["Was the new kid at school", "school"],
  ["Found an old letter from a grandparent", "grandparents"],
  ["Saw a parent cry for the first time", "parents"],
  ["Met a best friend on the first day", "friendship"],
  ["Got a standing ovation", "music"],
  ["Hid a pet from a landlord", "animals"],
  ["Sang in the car until losing my voice", "music"],
  ["Got a perfect score on a test", "school"],
]

let cached: Snapshot | null = null

export function simulatedSnapshot(unlockN: number): Snapshot {
  if (cached && cached.unlockN === unlockN) return cached
  const rand = mulberry32(SIMULATED_SEED)

  const sizes: number[] = []
  let total = 0
  while (total < SIMULATED_TARGET_TOTAL) {
    const u = rand()
    const n = Math.min(MAX_CLUSTER, Math.floor(1 / (1 - u)))
    sizes.push(n)
    total += n
  }
  sizes.sort((a, b) => b - a)

  // Theme popularity is itself uneven: a Zipf weight over a seeded shuffle of the themes.
  const order = THEMES.map((_, i) => i).sort(() => rand() - 0.5)
  const weights = new Array(THEMES.length).fill(0)
  order.forEach((t, rank) => (weights[t] = 1 / Math.pow(rank + 1, 0.6)))
  const wSum = weights.reduce((a, b) => a + b, 0)
  const pickTheme = () => {
    let r = rand() * wSum
    for (let i = 0; i < weights.length; i++) {
      r -= weights[i]
      if (r <= 0) return i
    }
    return weights.length - 1
  }

  const id: number[] = []
  const dir: number[] = []
  const n: number[] = []
  const theme: number[] = []
  const label: (string | null)[] = []
  sizes.forEach((size, i) => {
    const example = EXAMPLE_LABELS[i]
    const t = example ? themeIndex(example[1]) : pickTheme()
    const d = clusterDirection(t, null, `sim-${i}`)
    id.push(i + 1)
    dir.push(+d[0].toFixed(4), +d[1].toFixed(4), +d[2].toFixed(4))
    n.push(size)
    theme.push(t)
    label.push(example && size >= MIN_LABEL_MEMBERS ? example[0] : null)
  })

  cached = {
    v: 1,
    mode: "simulated",
    accepting: false,
    generatedAt: "2026-12-01T00:00:00.000Z",
    total,
    unlockN,
    scoreVisible: total >= unlockN,
    minLabelMembers: MIN_LABEL_MEMBERS,
    clusters: { id, dir, n, theme, label },
  }
  return cached
}
