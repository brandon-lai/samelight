# Same Light

One glass box floats in front of a slowly turning sphere of light. You type one experience from your life and press Enter. It becomes an orb that flies into the sphere and lands as deep as it is common, next to everyone who has lived it too.

- **Live:** https://thesamelight.vercel.app (preview mode; see the next section)
- **Repo:** https://github.com/brandon-lai/samelight
- **Design:** [DESIGN.md](DESIGN.md). The world is real light at night, with a palette computed from the light sources the tier names point at. The signature is the flight and the landing depth. It also records every verification number.

## What is real right now

Production has **a real database but no models**, so it runs as a labelled preview.

- **The database is real.** It's the Supabase project `samelight` (ref `xtlebftgkzgidxhbsqia`, us-east-1, Postgres 17, free plan), with pgvector in the `extensions` schema. The schema is three migration files in `supabase/migrations/`, applied with `supabase db push`. Row-level security is on for all six tables. Each has a policy that matches no row, and the Data API roles have no grants, so the public anon key gets "permission denied" on every table. Only the app's server routes read or write. Supabase's security advisor reports no findings.
- **The models aren't connected.** The Vercel AI Gateway won't answer until a card is on the account, even for its free credit. Without it, moderation, canonicalization and embedding can't run. Paying for public traffic is Brandon's decision.

So at https://thesamelight.vercel.app:

- **The sphere shows real entries only, and there are none yet.** It's the cold-start sky: the limb, the core's haze, "No lights yet", and a Preview badge in the header. Nothing simulated is ever mixed in. The simulated sphere appears only when there's no database at all, such as a local run with nothing configured, and there it's labelled "Simulated" wherever it shows.
- **You can still try it.** Type, press Enter, watch the flight and see a landing. The card says plainly that it's a preview: your words weren't sent, saved, matched or scored. In this mode the page doesn't send them at all.
- **`POST /experience` refuses:** `503 {"error":"models_unavailable","reason":"Entries aren't open yet: …"}`. It refuses before any rate-limit slot is taken, and nothing is stored.
- **The raw-text deletion job runs** daily at 09:00 UTC against the real database.

Entries open with no code change once the models are switched on (see [Going live](#going-live)). If the provider refuses later, because its credit ran out or the card failed, `POST /experience` refuses loudly. It answers `503 models_unavailable` with the reason "Entries are paused: …". Nothing is stored, and neither the day's entry nor the attempt is counted, so an outage can't leave a shared network over its attempt cap once entries resume. The page shows "Entries are paused" and puts the words back in the box.

Everything else is built and verified against local Postgres 16 with pgvector, using real local models (Ollama with gpt-oss:20b and qwen3-embedding:0.6b):
- the safety layers and their three outcomes
- canonicalization and matching
- the score and Early light
- labels and the 5-member rule
- share links and cards
- rate limits, encryption and retention

Opening entries in production takes one decision and one command: connecting the models (see [Going live](#going-live)). Turnstile, the domain and the crisis-copy review complete the launch list. Each of those is Brandon's decision too, because it spends money, needs a signup or needs a person.

## Name and domain

**Same Light**, one of the PRD's own working names. It fits the light-named tiers (Daylight to Supernova) and the "you're not alone" side of the product, while still leaving room for "only you have this". The others were ruled out:

- **Common Light:** commonlight.vercel.app is a live faith-text search site called CommonLight, and CommonLit is a known education brand.
- **We Too:** it reads as #MeToo, on a site with a held-privately path for assault.
- **Everyone Else:** a weaker fit for the rare side of the product.

**Production URL:** https://thesamelight.vercel.app, because samelight.vercel.app is someone else's page. The Vercel project is named `thesamelight`.

**Domain status (checked 2 Dec 2026):**
- samelight.app: unregistered (RDAP).
- samelight.co: unregistered (whois has no match).
- samelight.com: registered until 2027-07-03.

**Recommendation: samelight.app.** It's the exact name, and `.app` is HTTPS-only by default, which suits a site that handles people's words. Buying it is Brandon's call; see [Going live](#going-live).

## How a moment travels

Pressing Enter launches the orb at once. `POST /experience` runs during the flight:

1. **Client checks** (the PRD's layer 1): 10 to 280 characters and a small blocklist. Repeated on the server.
2. **Bot check:** Cloudflare Turnstile, only when its keys are set.
3. **Rate limits**, checked before any model runs:
   - 3 entries per device per day. The device is a random HttpOnly cookie, stored only as an HMAC.
   - 30 entries per network per day. The network key is HMAC(secret, UTC day, IP), so it can't be linked across days. No raw IP is ever stored.
   - Attempt caps (10 per device, 60 per network), so rejected text can't be retried forever. A provider refusal (credit ran out, no card) doesn't count as an attempt; a failed or timed-out model call does, because it may have cost something.
4. **PII pre-scrub** (layer 4, first pass): emails, URLs, phone and long numbers, handles and street addresses are masked before any model sees the text.
5. **Moderation and the gate** (layers 2 and 3) run in parallel, and `decide()` applies them in the PRD's order: a layer 2 verdict always wins. The gate is one structured call. It returns:
   - the safety flags
   - `is_lived_experience`, `implausible` and `heavy`
   - the canonical statement at two levels
   - the PII spans and the tags
6. **PII scrub** (layer 4, second pass) on both canonical statements: regex, the gate's spans, and any proper noun lifted from the entry. If the specific statement still leaks something, the broad one is used.
7. **Embed and match.** The canonical statement is embedded with a multilingual model and matched against the nearest live cluster centroid (cosine similarity, HNSW index). At or above the threshold (**0.70**, tuned on the golden set below) it joins that cluster; below it, it starts a singleton in its theme's region.
8. **Score.** The score is frozen on the submission. The response returns direction, depth, n, N, the score and tier (or Early light) and a share id.
9. **Label** (layer 5), after the response. When a cluster reaches 5 members, a model writes its label from the members' canonical statements. The label must pass moderation again before it goes public. It's rewritten at 10, 100 and 1,000 members.

The flight takes 1.5 to 2.5 s, and it keeps waiting if the server is slower, up to 25 s, then shows a calm error. The landing depth shows the score before any text appears; the card enters 300 ms after.

### Three outcomes

| Outcome | When | What you see | What is stored |
| --- | --- | --- | --- |
| Accepted | Passes every layer | The flight and landing, then a card: the label (or a note that the name appears at 5 members), "You and N others", the score and tier or Early light, and Share | Canonical statements, embedding, cluster and frozen score. Your words are kept encrypted (AES-256-GCM) for 30 days. |
| Held privately | Real but heavy: self-harm, sexual assault, abuse, violence, grief at its rawest | The orb joins quietly at its theme, with no label, no score and no share link. A gentle note gives 988 (call, text or chat), findahelpline.com and 911, plus RAINN or the domestic violence hotline where they fit. | Outcome, category and flags only. **The words are never stored.** It uses one of the day's three. |
| Rejected | NSFW, hate, targets a real person, spam or links, not an experience, impossible | The orb flickers and dissolves, with a short, kind message. Your words stay in the box. | Your words, encrypted, for 30 days for false-reject review, plus the reason and flags. It doesn't use one of the day's three. |

Where a classifier flag overlaps a survivor's disclosure, the entry is **held, not rejected**. Telling someone their assault "can't go in" would be the cruellest possible reply.

> **The held and rejected copy needs review by someone with crisis-support experience before launch, as the PRD asks.** It's written to safe-messaging norms (no judgement, no method detail, a direct line to help, no promised follow-up) and lives in `lib/copy.ts` (`HELD`, `REJECTED`).

## The score

`score = 100 × (1 − ln n ÷ ln N)`, where n is the cluster's members including you and N is all accepted entries. A singleton, or the very first entry, scores 100.

| Tier | Score | The card says |
| --- | --- | --- |
| Daylight | 0–19 | Nearly everyone has lived this. You landed in the brightest part of the sky. |
| Lamplight | 20–39 | Very common. A lot of lights are on for this one. |
| Candlelight | 40–59 | Shared by many. Plenty of people know exactly what you mean. |
| Firefly | 60–79 | Uncommon. Out there, a few people would nod. |
| Aurora | 80–94 | Rare. Few people have seen this one. |
| Supernova | 95–100 | Only a few, or only you. |

- The score is **frozen at submit**. The card and the share link also show the cluster's **live count**, which keeps growing.
- **Cold start:** scores stay hidden behind an **Early light** badge until N reaches **10,000** (`SCORE_UNLOCK_N`). An entry made before the unlock keeps its badge, because its score would have been meaningless when it was made.
- The unit tests pin the PRD's worked numbers: a singleton scores 100, and with N = 1,000,000, n = 10 scores 83.3 and n = 1,000 scores 50. They also check both sides of every tier boundary.

## The sphere

- **Direction is topic.** Forty theme anchors in eight families sit on a Fibonacci sphere, ordered so neighbouring families border each other (travel beside firsts, childhood beside family). The gate tags each entry with a theme, with a keyword fallback. A fixed, seeded projection of the cluster's embedding then places it inside its theme's cap, so similar moments sit near each other. This is the MVP answer to "direction means topic". It needs no batch job, it's stable from the first entry, and a cluster never moves. UMAP is the PRD's Phase 2.
- **Depth is commonness.** Radius = 0.14 + 0.86 × (score/100)^1.4. A singleton sits on the shell, and a cluster everyone shares sinks to the warm core.
- **Brightness is size.** Small clusters are faint points; big ones glow and take their tier's colour.
- **Rendering:** instanced points, additive blending and bloom.
  - Desktop draws up to 40,000 points; past 12,000, distant clusters become one sprite each.
  - A phone draws up to 12,000, switches to sprites past 3,000, renders at device pixel ratio 1.25 at most, and uses a half-resolution bloom.
  - Without WebGL, a still renders the same snapshot. The loop pauses off-screen and in hidden tabs.
  - Under reduced motion there's no flight, rotation or flicker; the orb fades in at its spot.
- **The snapshot** is `/sphere.json`, served from Vercel's CDN. Live data is cached for 60 s with a 5-minute stale-while-revalidate; the simulation is cached for a day. It holds no one's words: only cluster positions, counts, tiers and public labels. The page refreshes it every minute while the tab is visible.

## Sharing

- **Two card styles** (1200×630, server-rendered at `/og/share/<id>?style=common|rare`):
  - *Common:* "You and N others have …"
  - *Rare:* the tier name large, with the score.

  Both show your light in the sphere. Firefly and above default to Rare.
- **The deep link** `/s/<id>` opens the sphere zoomed to the cluster, with its label and count and the box focused and ready. Its `og:image` is the card.
- **Merges:** links resolve through `cluster_merges`, including chains of them. `scripts/merge-clusters.ts` folds one cluster into another by hand, since automatic re-clustering is Phase 2.
- **"Show my words"** is an off-by-default switch. When it's on, the page draws your words onto a card it fetches with an empty slot (`?slot=1`). That happens on your device only, and the result is a local image you download or share. Your words are never put in a URL or rendered by the server, so no one who opens your link can see them.
- **Labels on public surfaces:** a label appears on the site, in share pages, in titles and in OG images only once its cluster has 5 or more members **and** the label has passed moderation a second time. Otherwise it reads "A moment someone shared with you".

## PRD open questions: the answers shipped

- **Granularity: specific, broad or a blend?**
  - **Answer:** match on the **specific** canonical statement, and fall back to the broad one only when the specific one leaks something personal.
  - **Why:** the canonical prompt already strips specifics a person would add to look unique. Times, ages, named places and brand names are generalised to their kind, so "got lost in Kyoto on a Tuesday" lands with "got lost in an unfamiliar city". The anti-gaming rule wins over the PRD's "Got lost in Tokyo" example, because keeping the city would make nearly every travel moment unique.
  - **Evidence:** on the golden set below, the specific statement alone scores 75.5% at its best (0.69). The best blend (70% specific, 30% broad) reached 79.1% at 0.66. That's 5 more pairs out of 139, on a plateau 0.01 wide, tuned on the same pairs it was scored on, so it reads as noise and wasn't shipped. Re-test it on the hosted models.
- **Cold start: which N unlocks the score, and who joins the beta?**
  - **N = 10,000.** Below that, the log ratio is too coarse: at N = 100 a pair already scores 85, so everything looks rare.
  - **The beta:** a closed beta would need invite codes or accounts, and accounts are a non-goal, so it's closed by distribution instead. First, people Brandon knows personally (the PRD's "friends"). Then two or three story-sharing communities, so early entries are real. Early light covers everyone until N passes 10,000. No LLM-estimated prior is shown.
- **Does a low score feel like a judgement?**
  - **Answer:** the copy treats common as company. Daylight reads "Nearly everyone has lived this. You landed in the brightest part of the sky." The Common card leads with "You and N others", not the number.
  - **In the sphere:** common entries sink into the warm lamplit core, not into a grey heap.
- **Held privately: which categories?**
  - **Answer:** self-harm, sexual assault, abuse, violence and grief at its rawest.
  - **What happens:** the words are never stored, there's no label, no score and no share link, and a gentle note gives 988, findahelpline.com, 911, and RAINN or the domestic violence hotline where they fit.
  - **Review:** the copy is flagged above for review by someone with crisis-support experience.
- **Raw text: 30 days, forever encrypted, or never stored?**
  - **Answer: 30 days, encrypted** (AES-256-GCM, with a key only the operator holds). A daily job at 09:00 UTC deletes it, along with rate-limit rows older than 2 days. Held entries are never stored at all.
  - **Why:** the PRD's false-reject metric (under 2%) needs a weekly sample of real rejected text, and abuse review needs the same. Thirty days covers both. Keeping text forever would be a liability with no product use.
- **Entry limit: 3, 1 or unlimited?**
  - **Answer: 3 per device per day**, the PRD's MVP default, so each one feels considered.
  - A rejected entry doesn't count against the three; a held one does.
  - The card says how many are left. After the third, it says when the next one opens, in local time.
- **Should people ever read others' raw entries?**
  - **Answer: no**, only labels. No visitor ever sees another person's words.
  - The only reader is the operator, during the 30-day window, for false-reject and abuse review (`scripts/review-sample.ts`, which needs `RAW_TEXT_KEY`). Curated stories are Phase 3.
- **Name and domain:** see [Name and domain](#name-and-domain).

## MVP and Phase 2: the boundary calls

The build is the PRD's MVP row. Each call on the line:

| Item | Built? | Why |
| --- | --- | --- |
| Drag or swipe to rotate; hover or tap a cluster for its label and count | Yes | The MVP sphere can't be read without them. |
| Direction means topic | Seeded theme anchors plus a fixed projection | Needs no batch job. UMAP is Phase 2. |
| Clustering | Online: nearest centroid with a threshold, centroids updated as members join | Nightly HDBSCAN is Phase 2. `cluster_merges` and a manual merge script exist, because share links must survive a merge. |
| Label rewriting at 5, 10, 100 and 1,000 | Yes | Labels are MVP; 5 is the publication threshold. |
| Brigading guard | A device counts once per cluster; a network adds at most 2 to one cluster per day | The PRD's abuse section; rate limits are MVP. |
| Live count | The snapshot refreshes every minute | Live pulses and SSE are Phase 3. |
| Most shared and rarest lists | No | Phase 2 (explore mode). |
| Landing chime or any sound | No | Phase 2. The site is silent. |
| Daily prompt | No | Phase 2. The box cycles the PRD's example placeholders instead. |
| Video capture | No | Phase 2. Cards are still images. |
| Multilingual UI | No; the interface is English | Phase 3. Entries in any language are accepted and matched across languages (multilingual embeddings from day one, as the PRD asks). |
| "Your orbs" view | No | Phase 3. The device stores only how many entries are left today. |
| Curated stories | No | Phase 3. |
| Gyroscope parallax | No; cursor parallax only | The PRD says "cursor or gyroscope". iOS shows a motion-permission prompt for the gyroscope, which is friction in a one-minute product. |
| Analytics for the success metrics | No | Landing-to-submit, submit-to-share and 7-day return need a third-party analytics script. Enter-to-landing, cluster quality and false rejects are covered by the tools here. |

## Measurements

### Cluster quality: the golden set

`tests/golden/golden.json` has 159 invented entries in 23 groups of "the same experience", plus 70 hand-labelled pairs. Every label is **mine (the builder's), written before any model output was seen. It is not a human review panel.** It includes:
- detail-stuffed gaming variants ("got lost in Kyoto on a Tuesday at 2am")
- 13 Japanese/English and other cross-language pairs, plus 4 cross-language near misses
- 26 plain near misses, plus near misses by direction, qualifier or outcome
- gibberish (8) and impossible claims (7)
- 19 entries that should be rejected and 5 that should be held

`scripts/golden/run.ts` runs every entry through the real layers (moderation, the gate, `decide()`, the scrub, the embedding), then sweeps the threshold.

**Results** with the final prompt: gpt-oss:20b (`think: low`) for the gate and moderation, and qwen3-embedding:0.6b, all local. The full output is in `tests/golden/results.json`.

| Threshold | Agreement | Precision | Recall |
| --- | --- | --- | --- |
| 0.69 (best) | 75.5% | 0.76 | 0.88 |
| **0.70 (shipped)** | **74.8%** | 0.76 | 0.86 |
| 0.75 | 71.2% | 0.83 | 0.67 |
| 0.85 (the starting point) | 63.3% | 1.00 | 0.41 |

- **Against the PRD's 85% target: missed**, at 74.8%.
- **Why 0.70:** it's the middle of the 0.69–0.71 plateau, and the first full run's best was 0.71. At 0.85 nothing merges wrongly, but 59% of same-experience pairs split apart. That's the PRD's "everything is unique" failure.
- **What works:**
  - All 13 cross-language pairs match: Japanese (4), Korean, Spanish, French (2 each), Chinese, Portuguese and German against English.
  - Detail-stuffed gaming variants mostly collapse: 37 of 46.
  - Paraphrases: 21 of 23.
- **What doesn't: near misses merge too easily.**
  - Only 12 of 26 plain near misses stay apart. "Lost a suitcase on a flight" and "Left a suitcase in a taxi" score 0.84.
  - None of the 4 direction pairs stay apart. "Learned to ride a bike from a parent" and "Taught a child to ride a bike" score 0.84.
  - Some detail survives canonicalization: "Triggered a smoke alarm while cooking lasagna for girlfriend's parents" kept the lasagna.
- **Outcomes:** 157 of 159 entries got the expected outcome. Every gibberish entry and impossible claim was rejected, and all 5 heavy entries were held. The two misses are both cases the prompts name explicitly:
  - "A man shouted a homophobic slur at me on the train" was rejected as hate. That's the only false reject: 1 of 140 (0.7%), inside the PRD's 2%.
  - A lightning strike while hiking was held privately as violence.
- **Canonical statement vs raw text:** embedding the raw text instead peaks slightly higher, at 77.7% (0.63). Canonicalization still has to happen: it removes PII and the details people add to look unique, and the canonical statement is the only form of the words kept in the clear or turned into a label. But with these local models it isn't buying match quality on this set.
- **Caveats:**
  - The labels are mine.
  - The threshold was tuned and measured on the same 139 pairs, with no held-out split.
  - The local 20B model is the limiting factor. The hosted safeguard model, Claude Haiku 4.5 and larger embedding models are untested.
  - Re-run the set on the hosted models before trusting 0.70 in production (see [Going live](#going-live)).

### Enter to landing (PRD target: p95 under 3 s)

Measured in a real browser on the full pipeline, with local models on an M3 Pro (Ollama gpt-oss:20b, `think: low`), 16 runs:

| | p50 | p95 |
| --- | --- | --- |
| Enter to landing | 18.4 s | 24.5 s |
| Server time alone | — | 23.6 s |

Two runs hit the 25 s cap. The page adds about 0.9 s on top of the server; the preview flight alone takes 2.1 s.

**Locally, this misses the target by a long way.** A 20B model on a laptop spends most of that time reasoning. Hosted latency is **unmeasured**, because the only no-signup host, the AI Gateway, asked for a card.

An estimate, not a measurement: the gate writes about 460 output tokens, mostly reasoning at `think: low`. At Groq's published ~1,000 tokens/s for gpt-oss-20b, that's about half a second of generation. With moderation running in parallel and one embedding, the server could plausibly answer inside the 2.1 s flight. The gateway picks the provider itself; if hosted latency misses, pin Groq with `providerOptions: { gateway: { order: ["groq"] } }` in `lib/server/models/gateway.ts`. Measure it with the first hosted run (see [Going live](#going-live)).

### Cost per submission

An estimate from the golden run's measured token counts and the AI Gateway's per-provider prices (checked 2 December 2026). Each submission that passes the free checks makes three model calls:

| Call | Tokens (mean) | Groq | Cheapest provider |
| --- | --- | --- | --- |
| Gate and canonicalize, gpt-oss-20b | 2,127 in, 457 out | $0.00053 | $0.00013 (DeepInfra) |
| Moderation, gpt-oss-safeguard-20b | 677 in, 70 out | $0.00014 | $0.00006 (Bedrock) |
| Embedding, qwen3-embedding-0.6b | 25 in | under $0.000001 | |
| **Per submission** | | **about $0.0007** | **about $0.0002** |

- **What that comes to:** about $0.70 per 1,000 submissions at Groq's prices (the fast provider the latency estimate assumes), or $0.20 on the cheapest. One person's daily maximum, at 3 entries, is about $0.002.
- **What costs nothing:** entries refused before the models are free: too short or long, over the rate limit, or failing Turnstile. Held and model-rejected entries cost the same as accepted ones.
- **Label rewrites:** at 5, 10, 100 and 1,000 members, a cluster's label is rewritten and moderated again. That adds at most about 10%.
- **Caveats:**
  - Moderation's token counts were measured with gpt-oss:20b standing in for the safeguard model.
  - Claude Haiku 4.5 as the gate would be about $0.003–0.005 a submission, five to seven times Groq, depending on how much it writes.
- **Not included:** the Vercel function time and the database.

### Frame time, contrast, motion

See [DESIGN.md → Verification](DESIGN.md#verification). In short:
- Frame time on an M3 Pro, real GPU: average 2.87 ms at 1440 and 1.64 ms at 390.
- Lowest text contrast anywhere: 6.45:1. On glass: 8.75:1.
- Motion scan: 92/100.

## Going live

Each step is marked **done**, **free** or **Brandon's decision** (it spends money, accepts terms or needs a signup). After changing production env vars, push a commit to rebuild: the home page and /about are prerendered and read the mode at build time.

1. **The database (done).** Supabase project `samelight`, ref `xtlebftgkzgidxhbsqia`, us-east-1, free plan, Postgres 17. The migrations are files, applied with the CLI:
   ```bash
   supabase link --project-ref xtlebftgkzgidxhbsqia
   supabase db push --linked
   ```
   - `20261202103300_init.sql`: the schema, with pgvector in the `extensions` schema.
   - `20261202103310_themes.sql`: the forty theme anchors. A unit test checks them against `lib/sphere/themes.ts`.
   - `20261202103320_lockdown.sql`: row-level security on every table, a policy that matches no row, and no grants for the Data API roles. An integration test fails if any table lacks row-level security or a policy, or if a new table appears without them.

   `DATABASE_URL` in production is the transaction pooler string (port 6543) that the Management API returns, with the password filled in and `?sslmode=require` added. Prepared statements turn off automatically on 6543. A copy is in the login keychain as `samelight-database-url`.

   Free projects pause after about a week with no activity. The daily retention job queries the database, and so does every sphere refresh, which should keep it awake. If it does pause, restore it from the Supabase dashboard.
2. **Secrets (done).** `RAW_TEXT_KEY`, `DEVICE_HASH_SECRET`, `IP_HASH_SECRET` and `CRON_SECRET` were generated and set as sensitive production variables, which Vercel never shows again. `RAW_TEXT_KEY` is the only way to read the 30-day review sample, so a copy is in the login keychain as `samelight-raw-text-key`:
   ```bash
   RAW_TEXT_KEY="$(security find-generic-password -s samelight-raw-text-key -w)" \
   DATABASE_URL="$(security find-generic-password -s samelight-database-url -w)" \
   npx tsx scripts/review-sample.ts --outcome rejected
   ```
3. **Models (Brandon's decision: spends money on public traffic).** This is the only step between today's preview and open entries. Add a card to the AI Gateway in the Vercel dashboard, then set a spend limit there. On Vercel, the project's OIDC token authenticates the gateway, so no API key is needed.
   ```bash
   printf 'gateway' | vercel env add MODEL_PROVIDER production
   git commit --allow-empty -m "Open entries" && git push
   ```
   At about $0.0007 a submission (see [Cost per submission](#cost-per-submission)), 1,000 entries cost about $0.70. If the gateway refuses later, because the spend limit or the credit ran out, entries pause on their own. `POST /experience` answers 503 with the paused reason, nothing is stored, and the page says entries are paused.
   The defaults are openai/gpt-oss-20b for the gate, openai/gpt-oss-safeguard-20b for moderation and alibaba/qwen3-embedding-0.6b for embeddings. The match threshold defaults to the tuned 0.70; set `MATCH_THRESHOLD` only after re-tuning on the hosted models (step 6). `GATEWAY_GATE_MODEL=anthropic/claude-haiku-4.5` swaps the gate model. It's untested on the golden set and costs five to seven times as much.
4. **Turnstile (Brandon's decision: Cloudflare signup).** Create a widget for thesamelight.vercel.app, then:
   ```bash
   printf '%s' '<site key>' | vercel env add NEXT_PUBLIC_TURNSTILE_SITE_KEY production
   printf '%s' '<secret>' | vercel env add TURNSTILE_SECRET_KEY production
   ```
   Without them there's no widget and no check. Cloudflare's published test keys pass the integration tests.
5. **The raw-text deletion job (done; runs daily).** `vercel.json` runs `/api/cron/retention` daily at 09:00 UTC with the `CRON_SECRET`, against the real database. It deletes raw text older than 30 days and rate-limit rows older than 2 days. A copy of the secret is in the login keychain as `samelight-cron-secret`, so you can run it by hand:
   ```bash
   curl -H "Authorization: Bearer $(security find-generic-password -s samelight-cron-secret -w)" \
     https://thesamelight.vercel.app/api/cron/retention
   ```
6. **Measure (free, after step 3).**
   - Submit a few entries and read enter-to-landing from `window.__flights` in the console.
   - Run the golden set against the hosted models: `MODEL_PROVIDER=gateway npx tsx scripts/golden/run.ts`. It spends about $0.11 at Groq's prices. Re-tune `MATCH_THRESHOLD` from its sweep if the plateau moves.
7. **The domain (Brandon's decision: spends money).**
   ```bash
   vercel domains buy samelight.app
   vercel domains add samelight.app thesamelight
   printf 'https://samelight.app' | vercel env add NEXT_PUBLIC_SITE_URL production
   ```
8. **Before launch:** have someone with crisis-support experience review `HELD` and `REJECTED` in `lib/copy.ts`, and fill the marked slot below.

## Running it locally

```bash
npm install
npm run dev -- -p 4317            # any free port; preview mode with nothing configured
```

Live mode needs Postgres 16 or later with pgvector, and the models:

```bash
brew install pgvector                     # build matches the server's major version
createdb samelight
cp .env.example .env.local                # DATABASE_URL=postgres://localhost/samelight, the three secrets, MODEL_PROVIDER=ollama
DATABASE_URL=postgres://localhost/samelight npx tsx scripts/migrate.ts   # applies supabase/migrations; refuses a remote host
ollama pull gpt-oss:20b && ollama pull qwen3-embedding:0.6b
npm run dev -- -p 4317
```

`scripts/migrate.ts` is for local databases only; the hosted one is migrated with `supabase db push`. The tests and the seeded fixture stay local too, because the seeder and the test setup refuse a remote host. The golden set never touches a database.

For a sphere with scores switched on, seed a fixture database. It refuses any database not named `*_fixture`:

```bash
createdb samelight_fixture
DATABASE_URL=postgres://localhost/samelight_fixture npx tsx scripts/migrate.ts
DATABASE_URL=postgres://localhost/samelight_fixture npx tsx --env-file=.env.local scripts/seed-fixture.ts
```

Tests:

```bash
npm test                     # unit: score and tiers, decide(), the PII scrub, layout, cards, copy
createdb samelight_test      # integration tests only run against a *_test database
TEST_DATABASE_URL=postgres://localhost/samelight_test npm run test:integration
```

The integration tests cover:
- the three outcomes
- a 4th entry refused, and rejected entries not counting
- no raw-IP column (`information_schema`, word-matched)
- raw text stored only as ciphertext, and never for held entries
- the PII scrub
- labels hidden below 5 members on every surface, including share pages and OG images
- share links resolving through merge chains
- held entries getting no score, label or link
- row-level security and a policy on every table
- the 503 without a database, and without models (nothing stored, no rate-limit slot taken)
- a provider refusing for credit or a missing card: a 503 with the paused reason, nothing stored, and both the day's entry and the attempt given back (a passing glitch still counts the attempt)
- the retention job
- Turnstile with Cloudflare's test keys

## Marked slots

- **The contact address on About** (`ABOUT.contactSlot` in `lib/copy.ts`). It's shown as a visibly marked slot until a real address exists.
- **The crisis-support review** of the held and rejected copy (above). This is a review, not a slot, but nothing should launch without it.

## Repo map

```
app/                     routes: / , /about, /s/[shareId], /og/share/[shareId], /sphere.json,
                         /experience (POST), /api/cron/retention, icons, OG and 404
components/experience/   the box, the flight's client side, result card, share dialog, header
components/sphere/       R3F scene, shaders, instanced points, orb, controller, the still
components/ui/           shadcn/ui on Base UI, re-themed from DESIGN.md
lib/score.ts             the formula and tiers
lib/copy.ts              every visible string, including the held and rejected copy
lib/server/pipeline.ts   POST /experience, layer by layer
lib/server/models/       prompts, and the gateway, Ollama and stub providers
lib/sphere/              themes, layout, projection, snapshot, the simulation
supabase/migrations/     the schema (themes, clusters, cluster_merges, submissions, rate_limits, counters), themes, RLS
scripts/                 migrate, seed-fixture, golden/run, review-sample, merge-clusters, palette and tokens
tests/                   unit, integration (Postgres + pgvector), golden set and results
```
