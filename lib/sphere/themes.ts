// Seeded theme anchors: the MVP's answer to "direction = topic" (UMAP is Phase 2). Forty themes in
// eight families sit on a Fibonacci sphere, assigned along a nearest-neighbour tour so each family
// holds one contiguous region and neighbouring families border each other (travel beside firsts,
// childhood beside family, as the PRD sketches). Positions are computed, never stored by hand.
export type Theme = { slug: string; name: string; family: string; keywords: string[] }

export const THEMES: Theme[] = [
  // Places
  { slug: "city", name: "City life", family: "places", keywords: ["city", "subway", "commute", "bus", "train", "street", "traffic", "apartment"] },
  { slug: "nature", name: "Nature and weather", family: "places", keywords: ["snow", "rain", "storm", "ocean", "mountain", "forest", "beach", "hike", "camping", "sea"] },
  { slug: "moving", name: "Moving", family: "places", keywords: ["moved", "moving", "new country", "immigrated", "packed", "relocated"] },
  { slug: "lost", name: "Getting lost", family: "places", keywords: ["lost", "wrong way", "directions", "map"] },
  { slug: "travel", name: "Travel", family: "places", keywords: ["travel", "trip", "abroad", "flight", "airport", "passport", "foreign", "vacation", "tokyo", "paris"] },
  // Childhood
  { slug: "firsts", name: "First times", family: "childhood", keywords: ["first time", "first", "never before"] },
  { slug: "learning", name: "Learning", family: "childhood", keywords: ["learned", "taught", "lesson", "bike", "swim", "drive", "driving", "license"] },
  { slug: "school", name: "School", family: "childhood", keywords: ["school", "class", "teacher", "exam", "test", "homework", "gym", "recess", "graduation"] },
  { slug: "teenage", name: "Teenage years", family: "childhood", keywords: ["teen", "teenager", "high school", "prom", "curfew"] },
  { slug: "childhood", name: "Childhood", family: "childhood", keywords: ["child", "kid", "little", "playground", "toy", "monkey bars"] },
  // Family
  { slug: "parents", name: "Parents", family: "family", keywords: ["dad", "mom", "mother", "father", "parent", "parents"] },
  { slug: "siblings", name: "Siblings", family: "family", keywords: ["brother", "sister", "sibling", "twin"] },
  { slug: "grandparents", name: "Grandparents", family: "family", keywords: ["grandma", "grandpa", "grandmother", "grandfather", "grandparent"] },
  { slug: "home", name: "Home", family: "family", keywords: ["home", "house", "kitchen", "bedroom", "keys", "locked out"] },
  { slug: "parenthood", name: "Becoming a parent", family: "family", keywords: ["baby", "pregnant", "ultrasound", "newborn", "daughter", "son", "my kid"] },
  // Love
  { slug: "friendship", name: "Friendship", family: "love", keywords: ["friend", "best friend", "friends"] },
  { slug: "romance", name: "Romance", family: "love", keywords: ["kiss", "date", "crush", "fell in love", "boyfriend", "girlfriend"] },
  { slug: "heartbreak", name: "Heartbreak", family: "love", keywords: ["broke up", "breakup", "dumped", "divorce", "ex"] },
  { slug: "commitment", name: "Commitment", family: "love", keywords: ["wedding", "married", "proposed", "engaged", "ring"] },
  { slug: "kindness", name: "Kindness of strangers", family: "love", keywords: ["stranger", "kind", "helped me", "paid for"] },
  // Change
  { slug: "loss", name: "Loss", family: "change", keywords: ["died", "death", "funeral", "passed away", "grief", "miss"] },
  { slug: "endings", name: "Endings", family: "change", keywords: ["last day", "goodbye", "ended", "quit", "closed"] },
  { slug: "beginnings", name: "New beginnings", family: "change", keywords: ["started", "new job", "fresh start", "began"] },
  { slug: "danger", name: "Close calls", family: "change", keywords: ["accident", "crash", "almost", "nearly", "fire", "robbed"] },
  { slug: "regret", name: "Regret", family: "change", keywords: ["regret", "wish i had", "never told", "should have"] },
  // Body
  { slug: "injury", name: "Injury", family: "body", keywords: ["broke my", "broken", "stitches", "sprained", "fell", "cast"] },
  { slug: "illness", name: "Illness", family: "body", keywords: ["sick", "flu", "hospital", "surgery", "diagnosed", "covid"] },
  { slug: "body", name: "The body", family: "body", keywords: ["hair", "braces", "glasses", "tattoo", "pierced", "haircut"] },
  { slug: "food", name: "Food", family: "body", keywords: ["ate", "pizza", "cooked", "food", "dinner", "coffee", "spicy"] },
  { slug: "sleep", name: "Sleep and dreams", family: "body", keywords: ["dream", "slept", "sleep", "nightmare", "overslept", "insomnia"] },
  // Work
  { slug: "work", name: "Work", family: "work", keywords: ["work", "job", "boss", "coworker", "office", "shift"] },
  { slug: "money", name: "Money", family: "work", keywords: ["money", "rent", "paycheck", "broke", "debt", "saved"] },
  { slug: "achievement", name: "Achievement", family: "work", keywords: ["won", "award", "passed", "promoted", "finished", "marathon"] },
  { slug: "failure", name: "Failure", family: "work", keywords: ["failed", "lost the", "rejected", "didn't get"] },
  { slug: "career", name: "Career turns", family: "work", keywords: ["fired", "laid off", "career", "interview", "hired"] },
  // Joy
  { slug: "music", name: "Music and performing", family: "joy", keywords: ["sang", "concert", "band", "stage", "piano", "guitar", "danced", "voice"] },
  { slug: "wonder", name: "Wonder", family: "joy", keywords: ["aurora", "northern lights", "eclipse", "stars", "meteor", "rainbow", "whale"] },
  { slug: "celebration", name: "Celebrations", family: "joy", keywords: ["birthday", "party", "christmas", "holiday", "new year", "surprise"] },
  { slug: "animals", name: "Animals", family: "joy", keywords: ["dog", "cat", "pet", "puppy", "kitten", "horse", "bird"] },
  { slug: "mishaps", name: "Mishaps", family: "joy", keywords: ["spilled", "tripped", "embarrass", "locked my keys", "wrong", "oops"] },
]

export const THEME_SLUGS = THEMES.map((t) => t.slug) as [string, ...string[]]

function fibonacciSphere(count: number): [number, number, number][] {
  const pts: [number, number, number][] = []
  const golden = Math.PI * (3 - Math.sqrt(5))
  for (let i = 0; i < count; i++) {
    const y = 1 - (2 * (i + 0.5)) / count
    const r = Math.sqrt(1 - y * y)
    const a = golden * i
    pts.push([Math.cos(a) * r, y, Math.sin(a) * r])
  }
  return pts
}

function tour(points: [number, number, number][]): number[] {
  const order = [0]
  const used = new Set(order)
  while (order.length < points.length) {
    const last = points[order[order.length - 1]]
    let best = -1
    let bestD = Infinity
    points.forEach((p, i) => {
      if (used.has(i)) return
      const d = (p[0] - last[0]) ** 2 + (p[1] - last[1]) ** 2 + (p[2] - last[2]) ** 2
      if (d < bestD) {
        bestD = d
        best = i
      }
    })
    order.push(best)
    used.add(best)
  }
  return order
}

const anchorPoints = fibonacciSphere(THEMES.length)
const anchorOrder = tour(anchorPoints)

/** Unit direction of each theme's region, indexed like THEMES. */
export const THEME_ANCHORS: [number, number, number][] = THEMES.map((_, i) => anchorPoints[anchorOrder[i]])

export function themeIndex(slug: string | null | undefined): number {
  const i = THEMES.findIndex((t) => t.slug === slug)
  return i >= 0 ? i : THEMES.findIndex((t) => t.slug === "firsts")
}

/** The theme whose keywords a statement mentions most; "firsts" when none match. */
export function themeByKeywords(text: string): string {
  const lower = ` ${text.toLowerCase()} `
  let best = "firsts"
  let bestScore = 0
  for (const t of THEMES) {
    const score = t.keywords.filter((k) => lower.includes(` ${k}`)).length
    if (score > bestScore) {
      best = t.slug
      bestScore = score
    }
  }
  return best
}
