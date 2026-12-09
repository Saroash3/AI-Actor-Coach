// Quick Gemini connection check for the AI Coach (no Python needed).
//   npm run test:gemini            says "hello" to LLM_MODEL and LLM_CLASSIFIER_MODEL
//   npm run test:gemini -- --list  lists the models this key can use
//   npm run test:gemini -- gemini-3.1-flash-lite   tries specific models
// Reads GEMINI_API_KEY from the environment or .env.local. Never prints the key.
import { readFileSync, existsSync } from "node:fs"
import { GoogleGenAI } from "@google/genai"

if (existsSync(".env.local")) {
  for (const line of readFileSync(".env.local", "utf8").split(/\r?\n/)) {
    const m = line.match(/^\s*([A-Z0-9_]+)\s*=\s*(.*)\s*$/)
    if (m && !process.env[m[1]]) process.env[m[1]] = m[2].replace(/^["']|["']$/g, "")
  }
}
if (!process.env.GEMINI_API_KEY) {
  console.error("GEMINI_API_KEY is not set (environment or .env.local).")
  process.exit(1)
}
const ai = new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY })
const args = process.argv.slice(2)

if (args[0] === "--list") {
  for await (const m of await ai.models.list()) {
    if (m.supportedActions?.includes("generateContent")) console.log(m.name?.replace("models/", ""))
  }
  process.exit(0)
}

const models = args.length ? args : [process.env.LLM_MODEL || "gemini-3.5-flash", process.env.LLM_CLASSIFIER_MODEL || "gemini-3.5-flash-lite"]
let failed = 0
for (const model of models) {
  const t0 = performance.now()
  try {
    const res = await ai.models.generateContent({ model, contents: "Say hello in five words.", config: { maxOutputTokens: 200, httpOptions: { retryOptions: { attempts: 1 } } } })
    console.log(`OK    ${model}  ${Math.round(performance.now() - t0)} ms  "${(res.text ?? "").trim()}"`)
  } catch (e) {
    failed++
    const status = e?.status ?? "?"
    const quota = String(e?.message ?? "").match(/"quotaId":\s*"([^"]+)"/)?.[1]
    console.log(`FAIL  ${model}  HTTP ${status}${quota ? `  (quota: ${quota})` : ""}`)
  }
}
process.exit(failed ? 1 : 0)
