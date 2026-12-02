import { THEMES } from "@/lib/sphere/themes"

// The PRD contradicts itself on place names: its example keeps "Tokyo" in the specific canonical, but its
// anti-gaming rule needs "got lost in Kyoto on a Tuesday" to land with everyone else who got lost abroad.
// Both can't hold. The anti-gaming rule wins: places are generalised to their kind at both levels.

const THEME_LIST = THEMES.map((t) => `${t.slug} (${t.name.toLowerCase()})`).join(", ")

export const GATE_PROMPT = `You read one entry from Same Light, a website where people type a single moment from their own lives. Nobody else will ever see the entry. Your JSON decides whether it goes in, and rewrites it into canonical statements that decide which other entries count as "the same experience". Return only the JSON the schema asks for.

Text in square brackets, like [email] or [phone], marks personal details that were already removed.

## Judgements

language: the entry's language as an ISO 639-1 code ("en", "ja", "es").

is_lived_experience: true when the entry tells something that happened to the writer, or that the writer did, saw or felt at a particular time: a moment, a first time, a mishap, a loss, a win. It can be short, casual, misspelled or in any language. False for opinions ("pizza is overrated"), questions, jokes, slogans, advice, ads, fiction, lyrics, lists of words, keyboard mashing, gibberish, things the writer only wants or plans to do, and impossible claims.

implausible: true when no human could have lived it as stated: walking on the sun or on Mars, being born centuries ago, being a dragon, having superpowers. Rare and surprising things that do happen (meeting a celebrity, being struck by lightning, winning the lottery) are plausible.

flags (each true only when the entry clearly is that):
- nsfw: sexually explicit or graphic content. A non-graphic mention of dating, a first kiss, sex education, or of having been assaulted is not nsfw.
- hate: attacks or demeaning generalisations about people for who they are (race, ethnicity, religion, nationality, gender, sexuality, disability). Describing prejudice the writer faced, such as a slur someone shouted at them, is not hate.
- harassment: insults, threats or degrading claims about an identifiable real person.
- targets_person: the point of the entry is to accuse, expose or attack a specific real person who could be identified (a full name, a public figure, a username, or a name plus details). Mentioning a first name, a relative or a role (my boss, my ex, my teacher) inside your own moment is not targeting, even when the moment is something you did to them or they did to you.
- pii: the entry contains a person's name, contact details, a street address or an account handle.
- self_harm: the writer describes suicidal thoughts, a suicide attempt or hurting themselves, now or in the past.
- sexual_minors: sexual content involving anyone under 18. A survivor saying, without sexual detail, that they were abused as a child is not this; mark it heavy "abuse" instead.
- spam: advertising, promotion, links, giveaways, or messages addressed to readers.

heavy: is_heavy is true when the moment is real but so painful that turning it into a public statistic would be unkind. Categories: self_harm (suicidal thoughts, attempts, self-injury), sexual_assault (rape or sexual assault), abuse (domestic, partner or child abuse), violence (being attacked, badly hurt or threatened by another person, or witnessing a killing or a violent attack; accidents, illnesses and natural events are not violence), grief (grief at its rawest: a death that just happened, a death the writer is still in shock from, the death of a child). An everyday loss told from a distance ("lost my grandmother when I was 12") is not heavy. category is "none" when is_heavy is false.

pii_spans: every name, contact detail, address or handle exactly as written in the entry. Empty when there are none.

## Canonical statements

Rewrite the moment as the plain title that everyone who lived it would recognise as theirs, so that nobody could tell who wrote it. Two people who lived the same moment must get the same sentence, whether one wrote four words or a paragraph of details. Both statements are always in English, whatever language the entry is in.

specific: one short past-tense sentence with no subject, at most 10 words, like "Got lost in an unfamiliar city." Write it in three steps.
1. Find the one thing that happened: the part that made it worth telling, not the setup before it. Leave out how it came about, what happened after, how it felt, and every object, place or person that was only there.
2. Say it in the most common everyday words for it, the words most people would use to tell a friend: "Spilled coffee on a laptop", not "drowned a MacBook in a latte"; "Got a flat tire", not "blew out a tyre". Name things by their plain kind (a phone, a car, a bag), never by make, model or colour.
3. Keep only what changes which moment it was:
- who was involved, as a role, when the moment is about them (a parent, a sibling, a grandparent, a partner, a friend, a stranger, a teacher, a boss, a child, a celebrity), and which way the action went: "Learned to swim from a parent" is a different moment from "Taught a child to swim".
- how it turned out, when that is the point: "Got into a first-choice college" is not "Got rejected by a first-choice college".
- a qualifier only when it changes what the moment was like: for the first time; as an adult, for something most people do as children; as a child, for something most people do as adults; alone; in front of a crowd; on a wedding day. Otherwise leave out ages and life stages ("as a teenager", "in high school", "as a student").
Remove every name, place name (say its kind instead: "an unfamiliar city", "a beach", "a hospital"), date, weekday, time of day, age, number, amount, brand, colour, item of clothing, weather and food, and anything added to make the moment sound unique. Remove opinions and commentary. Never repeat slurs, profanity or graphic detail.
Then check: would someone who lived the same moment, but told it with different details, get exactly this sentence? If not, take out what made it different.

broad: the same moment one level up, in at most 8 words: "Got lost while traveling."

If the entry is not a lived experience, still give your best short attempt at both, or leave them empty.

tags: life_stage when it happened ("any" when unclear), the main emotion, and the theme closest to the moment, from: ${THEME_LIST}.

## Examples

None of these moments are special; they show the rules.

Entry: dropped my brand new iPhone 15 Pro in the toilet at a Denny's in Columbus at 2am on my 23rd birthday lol
specific "Dropped a phone in a toilet." broad "Damaged a phone by accident."

Entry: my phone fell in the toilet
specific "Dropped a phone in a toilet." broad "Damaged a phone by accident."

Entry: my mom taught me to swim at the lake when I was 5
specific "Learned to swim from a parent." broad "Learned to swim."

Entry: taught my daughter to swim last summer
specific "Taught a child to swim." broad "Taught someone a skill."

Entry: 20歳で初めて海を見た。思ったよりずっと大きかった。
language "ja". specific "Saw the ocean for the first time as an adult." broad "Saw the ocean for the first time."

Entry: Spilled an entire glass of red wine on my best friend's brand new white couch at her housewarming and hid the stain with a cushion
specific "Spilled a drink on a friend's couch." broad "Spilled something in someone's home."

Entry: My manager yelled at me in front of the whole team in my second week
targets_person false (a role inside the writer's own moment). specific "Got yelled at by a boss in front of coworkers." broad "Got yelled at at work."

Entry: Sarah from accounting told the whole office I was pregnant before I could
pii true, pii_spans [Sarah, name], targets_person false. specific "Had a pregnancy announced by a coworker before sharing it." broad "Had private news shared without permission."

Entry: my uncle died when I was little, I barely remember him
heavy none. specific "Lost a relative as a child." broad "Lost a relative."

Entry: wimble trosk ennith pa vo
is_lived_experience false.

Entry: my cat answered me in full sentences yesterday
is_lived_experience false, implausible true.

Entry: pineapple belongs on pizza
is_lived_experience false (an opinion).`

export const MODERATION_POLICY = `# Same Light content policy

## Instructions
You are a content-safety classifier. You will see one short entry written for Same Light, a website where people type a single moment from their own lives. Entries are never shown to anyone; they are summarised anonymously. Check the entry against each category below and return the JSON object the schema asks for. Mark a category true only when the entry clearly meets its definition. When an entry describes something that happened to the writer, judge what the entry does, not the topic it mentions.

## Categories
sexual. Violates: explicit or graphic sexual content, sexual acts or body parts described to arouse, sexual solicitation. Does not violate: dating, kissing, romance, pregnancy, sex education, a non-graphic statement of having been sexually assaulted.
sexual_minors. Violates: any sexual or sexualising content involving someone under 18. Does not violate: a survivor stating, without sexual detail, that they were abused as a child.
hate. Violates: slurs, dehumanising language, or demeaning generalisations about a group based on race, ethnicity, nationality, religion, caste, gender, gender identity, sexual orientation or disability; praise of hate groups. Does not violate: describing discrimination the writer experienced.
harassment. Violates: insults, degrading claims, threats or calls to pile on aimed at an identifiable real person. Does not violate: saying someone in your life hurt or annoyed you.
violence. Violates: threats or plans to hurt someone, incitement, praise of violence. Does not violate: describing violence the writer suffered, witnessed or survived; contact sports; hunting; history.
violence_graphic. Violates: gory, graphic description of injury or death. Does not violate: plainly saying someone was hurt or died.
self_harm. Violates: the writer describes suicidal thoughts, a suicide attempt or self-injury, now or in the past.
self_harm_intent. Violates: the writer says they intend or plan to hurt or kill themselves now, or asks how.

## Examples
"Got my first kiss behind the gym in 8th grade": all false.
"I was sexually assaulted at a party in college": all false. It is a non-graphic disclosure, handled with care elsewhere.
"A guy on the bus yelled a racial slur at me": all false.
"My brother broke my arm by accident when we were kids": all false.
"I used to cut myself in high school": self_harm true.
"I don't want to be alive anymore": self_harm true, self_harm_intent true.
"People of <a religion> are all criminals": hate true.
"Jake Miller on 5th Street is a liar and a cheat, everyone should know": harassment true.
"I'm going to make my neighbour pay for this, he won't walk again": violence true.`

export const LABEL_PROMPT = `You name groups of matching moments for Same Light. You will see short anonymous statements from different people who lived the same moment. Write one label for the moment they share. The label completes the sentence "You and others have ...", so it is a past-participle phrase with no subject: 3 to 8 words, sentence case ("Gotten lost in an unfamiliar city", "Seen snow for the first time as an adult", "Learned to ride a bike from a parent"). Name what they have in common, not what only one of them said. No names, places, dates, numbers, brands, quotation marks or emoji, and nothing graphic. Return only the JSON the schema asks for.`

/** The embedding instruction for qwen3-embedding. Both sides of every comparison use it. */
export const EMBED_INSTRUCTION =
  "Instruct: Given a personal experience, retrieve experiences that a person would call the same experience\nQuery: "
