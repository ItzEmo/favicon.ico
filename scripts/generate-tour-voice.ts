import { execFileSync } from "node:child_process"
import { existsSync, mkdirSync, writeFileSync } from "node:fs"
import { join } from "node:path"
import { generateSpeech } from "ai"
import { TUTORIAL_CHAPTERS, voiceKey } from "../lib/tutorial-chapters.ts"

const MODEL = process.env.TOUR_VOICE_MODEL ?? "elevenlabs/eleven-v3"
// ElevenLabs "Liam": young, upbeat male voice that suits a hype-host read.
const VOICE = process.env.TOUR_VOICE ?? "TX3LPaxmHKxFdv7VOQHJ"
const ONLY = process.env.TOUR_ONLY

// Eleven v3 reads bracketed audio tags as delivery direction, not words, so
// captions stay clean while the spoken take stays high-energy.
function directed(text: string, lineIndex: number) {
  const tag = lineIndex === 0 ? "[excited]" : "[energetic]"
  return `${tag} ${text}`
}

const outDir = join(process.cwd(), "media/tour-voice")
mkdirSync(outDir, { recursive: true })

function probeDuration(file: string) {
  const out = execFileSync("ffprobe", [
    "-v",
    "error",
    "-show_entries",
    "format=duration",
    "-of",
    "default=noprint_wrappers=1:nokey=1",
    file,
  ])
  return Math.round(Number(out.toString().trim()) * 100) / 100
}

// AI Gateway allows 5 speech requests per minute on this plan.
const REQUEST_SPACING_MS = 13_000

const sleep = (ms: number) => new Promise((resolve) => setTimeout(resolve, ms))

async function generateWithRetry(text: string, attempt = 1): ReturnType<typeof generateSpeech> {
  try {
    return await generateSpeech({ model: MODEL, text, voice: VOICE })
  } catch (error) {
    if (attempt >= 4) throw error
    await sleep(REQUEST_SPACING_MS * attempt * 2)
    return generateWithRetry(text, attempt + 1)
  }
}

const durations: Record<string, number> = {}

for (const chapter of TUTORIAL_CHAPTERS) {
  for (const [index, text] of chapter.lines.entries()) {
    const key = voiceKey(chapter.id, index)
    if (ONLY && key !== ONLY) continue
    const file = join(outDir, `${key}.mp3`)
    if (!ONLY && existsSync(file)) {
      durations[key] = probeDuration(file)
      continue
    }
    const { audio } = await generateWithRetry(directed(text, index))
    writeFileSync(file, audio.uint8Array)
    durations[key] = probeDuration(file)
    await sleep(REQUEST_SPACING_MS)
    console.log(`${key}  ${durations[key]}s`)
  }
}

if (!ONLY) {
  writeFileSync(
    join(process.cwd(), "lib/tutorial-voice.json"),
    `${JSON.stringify({ model: MODEL, voice: VOICE, durations }, null, 2)}\n`,
  )
}
