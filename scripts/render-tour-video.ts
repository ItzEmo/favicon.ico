import { execFileSync } from "node:child_process"
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { buildTimeline, voiceKey } from "../lib/tutorial-chapters.ts"

const WIDTH = 1280
const HEIGHT = 720
const FPS = 30
const FADE = 0.35
// Pixels of footer left unscrolled so chapters end on content, not link lists.
const FOOTER_ROOM = 420
const MAX_SCROLL_SPEED = 520

const root = process.cwd()
const captureDir = process.env.TOUR_CAPTURE_DIR ?? "/tmp/agent-browser"
const voiceDir = join(root, "media/tour-voice")
const outVideo = join(root, "public/tutorial/tour.mp4")
const outPoster = join(root, "public/tutorial/tour-poster.jpg")

const { durations } = JSON.parse(readFileSync(join(root, "lib/tutorial-voice.json"), "utf8"))
const { lines, chapters, total } = buildTimeline(durations)

function run(command: string, args: string[]) {
  return execFileSync(command, args, { encoding: "utf8", stdio: ["ignore", "pipe", "pipe"] }).trim()
}

function imageHeight(file: string) {
  return Number(
    run("ffprobe", ["-v", "error", "-select_streams", "v", "-show_entries", "stream=height", "-of", "csv=p=0", file]),
  )
}

function scrollExpression(distance: number, hold: number, travel: number, direction: "down" | "up") {
  const eased = `st(0,clip((t-${hold.toFixed(3)})/${travel.toFixed(3)},0,1));ld(0)*ld(0)*(3-2*ld(0))`
  return direction === "down" ? `${distance}*(${eased})` : `${distance}*(1-(${eased}))`
}

const work = mkdtempSync(join(tmpdir(), "tour-video-"))

try {
  const clipList: string[] = []

  for (const [index, chapter] of chapters.entries()) {
    const capture = join(captureDir, `tour-${chapter.capture}.png`)
    if (!existsSync(capture)) throw new Error(`Missing capture: ${capture}`)

    const frames = Math.round(chapter.end * FPS) - Math.round(chapter.start * FPS)
    const seconds = frames / FPS
    const hold = Math.min(1.4, seconds * 0.15)
    const settle = Math.min(1, seconds * 0.1)
    const travel = Math.max(0.5, seconds - hold - settle)

    const room = Math.max(0, imageHeight(capture) - HEIGHT)
    const preferred = Math.max(room - FOOTER_ROOM, Math.min(room, 240))
    const distance = Math.round(Math.min(room, preferred, MAX_SCROLL_SPEED * travel))

    const filter = [
      `crop=w=${WIDTH}:h=${HEIGHT}:x=0:y='${scrollExpression(distance, hold, travel, chapter.scroll ?? "down")}'`,
      `fade=t=in:st=0:d=${FADE}`,
      `fade=t=out:st=${(seconds - FADE).toFixed(3)}:d=${FADE}`,
      "format=yuv420p",
    ].join(",")

    const clip = join(work, `clip-${index}.mp4`)
    run("ffmpeg", [
      "-v", "error", "-nostdin", "-y",
      "-loop", "1", "-framerate", String(FPS), "-i", capture,
      "-vf", filter,
      "-frames:v", String(frames),
      "-c:v", "libx264", "-preset", "medium", "-crf", "24", "-r", String(FPS),
      clip,
    ])
    clipList.push(`file '${clip}'`)
    console.log(`${chapter.id.padEnd(12)} ${seconds.toFixed(2)}s  scroll ${distance}px`)
  }

  const listFile = join(work, "clips.txt")
  writeFileSync(listFile, clipList.join("\n"))
  const silentVideo = join(work, "video.mp4")
  run("ffmpeg", ["-v", "error", "-nostdin", "-y", "-f", "concat", "-safe", "0", "-i", listFile, "-c", "copy", silentVideo])

  const audioInputs = lines.flatMap((line) => {
    const file = join(voiceDir, `${voiceKey(chapters[line.chapterIndex].id, line.lineIndex)}.mp3`)
    if (!existsSync(file)) throw new Error(`Missing voice line: ${file}`)
    return ["-i", file]
  })
  const delays = lines
    .map((line, i) => `[${i + 1}:a]adelay=delays=${Math.round(line.start * 1000)}:all=1[a${i}]`)
    .join(";")
  const mix = `${lines.map((_, i) => `[a${i}]`).join("")}amix=inputs=${lines.length}:normalize=0,apad[aout]`

  run("ffmpeg", [
    "-v", "error", "-nostdin", "-y",
    "-i", silentVideo,
    ...audioInputs,
    "-filter_complex", `${delays};${mix}`,
    "-map", "0:v", "-map", "[aout]",
    "-c:v", "copy", "-c:a", "aac", "-b:a", "128k",
    "-t", total.toFixed(3),
    "-movflags", "+faststart",
    outVideo,
  ])

  run("ffmpeg", ["-v", "error", "-nostdin", "-y", "-ss", "0.8", "-i", outVideo, "-frames:v", "1", "-q:v", "3", outPoster])

  console.log(`\n${outVideo}  ${total.toFixed(2)}s`)
} finally {
  rmSync(work, { recursive: true, force: true })
}
