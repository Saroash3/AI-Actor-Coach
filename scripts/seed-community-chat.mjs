// Seeds the Community Chat with demo accounts and a starter conversation, so the feature
// makes sense in a demo.
//
//   npm run seed:community            (the website must be running; default http://localhost:3001)
//   BASE_URL=https://your-site npm run seed:community
//   npm run seed:community -- --reset   replaces only the demo messages (seed: true)
//
// Accounts are created through the normal signup API (so they can log in like anyone else).
// Messages go into MongoDB (collection community_messages), marked seed: true.
// Safe to run twice: existing accounts are reused and demo messages are not duplicated.
import { readFileSync, existsSync } from "node:fs"
import mongoose from "mongoose"

if (existsSync(".env.local")) {
  for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "")
  }
}

const BASE = (process.env.BASE_URL || "http://localhost:3001").replace(/\/$/, "")
const RESET = process.argv.includes("--reset")
export const DEMO_PASSWORD = "ActorPro-Demo-2026"

export const DEMO_ACCOUNTS = [
  { key: "ayesha", name: "Ayesha Khan", email: "ayesha.demo@example.com" },
  { key: "daniyal", name: "Daniyal Raza", email: "daniyal.demo@example.com" },
  { key: "hira", name: "Hira Malik", email: "hira.demo@example.com" },
  { key: "omar", name: "Omar Siddiqui", email: "omar.demo@example.com" },
  { key: "zara", name: "Zara Ahmed", email: "zara.demo@example.com" },
]

// [who, minutes before now, text]
const CONVERSATION = [
  // 3 days ago
  ["ayesha", 4320, "Hi everyone! Started practising the Godfather opening scene this week. Bonasera's monologue is so quiet but so heavy."],
  ["daniyal", 4314, "That one is hard. Everyone wants to play it big, but the power is in how little he does."],
  ["ayesha", 4310, "Exactly. My first take I was at 160 words per minute 😅 The app flagged my pace straight away."],
  ["hira", 4302, "What helped you slow down?"],
  ["ayesha", 4299, "I marked a breath after every full stop in the script, and let the pauses sit. Felt awkward at first, but it played so much better on playback."],
  ["omar", 4280, "Saving this. I rush everything when I'm nervous."],
  // 2 days ago
  ["zara", 2890, "Question for the room: how do you memorise a long monologue fast? I have a self-tape due Friday."],
  ["hira", 2884, "Chunk it into beats, not lines. Learn what the character WANTS in each beat, and the words follow."],
  ["daniyal", 2880, "Also run it while doing something boring, like washing dishes. If you can say it on autopilot, you're free to actually act it."],
  ["omar", 2876, "Write the first letter of every word on a card and read from that. Sounds weird, works really well."],
  ["zara", 2870, "These are gold, thank you! Trying the beats method tonight."],
  ["ayesha", 2861, "And record yourself in Practice Session. Line accuracy shows exactly which words you keep dropping."],
  ["zara", 2858, "Didn't know it showed that per line. Nice."],
  // yesterday
  ["omar", 1505, "Did the Batman Begins scene today. Emotion score came back 58 and my target was anger 😬"],
  ["hira", 1500, "Was it reading as neutral?"],
  ["omar", 1497, "Yep, mostly neutral. I think I was 'saying angry words' instead of being angry."],
  ["daniyal", 1490, "Try giving him a specific target. Not 'I'm angry', but 'I need you to feel how badly you failed me'. Anger needs someone to push against."],
  ["omar", 1486, "That's a really good note. Going again tomorrow."],
  ["hira", 1440, "Anyone else get stage fright even when it's just a camera? My hands literally shake before I press record."],
  ["zara", 1436, "Every single time. Box breathing helps me: in 4, hold 4, out 4, hold 4. Two rounds before I start."],
  ["ayesha", 1431, "I asked the AI Coach about nerves and it said to treat the shake as energy, not fear. Weirdly it helped to reframe it."],
  ["hira", 1428, "Going to try both. Thanks 🙏"],
  // today
  ["daniyal", 240, "Small win: Titanic 'I'm flying' scene went from 64 to 81 overall after three takes this morning!"],
  ["zara", 236, "Congrats!! What changed between takes?"],
  ["daniyal", 233, "Stopped performing 'joy' and just remembered the first time I saw the sea. Voice opened up on its own."],
  ["hira", 229, "Love that. Substitution works so well for joy scenes."],
  ["omar", 120, "Batman take two: emotion 74 😤 The specific-target note worked. Thanks Daniyal!"],
  ["daniyal", 117, "Let's go! 🔥"],
  ["zara", 60, "Self-tape tip from my drama teacher: put the reader's eyeline just beside the lens, never into it, unless the scene asks for it."],
  ["ayesha", 55, "Good one. And light from the front, a window works fine. Ring lights flatten your face."],
  ["hira", 25, "Which scene is everyone working on this week? I'm thinking Moonlight, but it's so subtle it scares me."],
  ["zara", 18, "Do it! Subtle scenes teach you the most. Post your scores here after 😊"],
]

async function getAccountId(acct) {
  const signup = await fetch(`${BASE}/api/auth/signup`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ name: acct.name, email: acct.email, password: DEMO_PASSWORD, role: "student" }),
  })
  if (signup.ok) return { id: (await signup.json()).user.id, created: true }
  if (signup.status !== 409) throw new Error(`signup failed for ${acct.email}: HTTP ${signup.status}`)

  // already exists: log in to find the id
  const login = await fetch(`${BASE}/api/auth/login`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify({ email: acct.email, password: DEMO_PASSWORD }),
  })
  if (!login.ok) throw new Error(`${acct.email} exists but the demo password didn't work (HTTP ${login.status})`)
  const cookie = login.headers.getSetCookie().map((c) => c.split(";")[0]).join("; ")
  const me = await (await fetch(`${BASE}/api/auth/me`, { headers: { cookie } })).json()
  return { id: me.user.id, created: false }
}

const ids = {}
for (const acct of DEMO_ACCOUNTS) {
  const { id, created } = await getAccountId(acct)
  ids[acct.key] = id
  console.log(`${created ? "created " : "existing"}  ${acct.name.padEnd(14)} ${acct.email}`)
}

await mongoose.connect(process.env.MONGODB_URI, { bufferCommands: false })
const col = mongoose.connection.db.collection("community_messages")
await col.createIndex({ createdAt: 1 })

const existing = await col.countDocuments({ seed: true })
if (existing && !RESET) {
  console.log(`\n${existing} demo messages already in the chat; nothing added (use --reset to replace them).`)
} else {
  if (RESET) console.log(`\nremoved ${(await col.deleteMany({ seed: true })).deletedCount} old demo messages`)
  const now = Date.now()
  const byKey = Object.fromEntries(DEMO_ACCOUNTS.map((a) => [a.key, a]))
  const docs = CONVERSATION.map(([who, minutesAgo, text]) => ({
    userId: ids[who],
    authorName: byKey[who].name,
    authorRole: "student",
    text,
    seed: true,
    createdAt: new Date(now - minutesAgo * 60_000),
  }))
  await col.insertMany(docs)
  console.log(`\nadded ${docs.length} demo messages`)
}
await mongoose.disconnect()
console.log(`\nDemo accounts all use the password: ${DEMO_PASSWORD}`)
