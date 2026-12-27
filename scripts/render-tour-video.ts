import { execFileSync } from "node:child_process"
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs"
import { tmpdir } from "node:os"
import { join } from "node:path"
import { buildTimeline, voiceKey } from "../lib/tutorial-chapters.ts"

// TOUR_LAYOUT=mobile renders the vertical 9:16 cut from captures of a 360px-wide
// viewport at 3x device scale (so its pixel constants are 3x CSS pixels);
// the default renders the 16:9 desktop cut.
const MOBILE = process.env.TOUR_LAYOUT === "mobile"
const LAYOUT = MOBILE
  ? { width: 1080, height: 1920, footerRoom: 2900, minScroll: 720, maxScrollSpeed: 900, captures: "/tmp/agent-browser/mobile", suffix: "-mobile" }
  : { width: 1280, height: 720, footerRoom: 420, minScroll: 0, maxScrollSpeed: 520, captures: "/tmp/agent-browser", suffix: "" }
const WIDTH = LAYOUT.width
const HEIGHT = LAYOUT.height
const FPS = 30
const FADE = 0.35
// Pixels of footer left unscrolled so chapters end on content, not link lists.
const FOOTER_ROOM = LAYOUT.footerRoom
const MIN_SCROLL = LAYOUT.minScroll
const MAX_SCROLL_SPEED = LAYOUT.maxScrollSpeed

const root = process.cwd()
const captureDir = process.env.TOUR_CAPTURE_DIR ?? LAYOUT.captures
const voiceDir = join(root, "media/tour-voice")
const musicFile = join(root, "media/tour-music.mp3")
const MUSIC_VOLUME = Number(process.env.TOUR_MUSIC_VOLUME ?? 0.22)
const MUSIC_FADE_IN = 1.5
const MUSIC_FADE_OUT = 3
const outVideo = join(root, `public/tutorial/tour${LAYOUT.suffix}.mp4`)
const outPoster = join(root, `public/tutorial/tour${LAYOUT.suffix}-poster.jpg`)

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
    const preferred = Math.max(room - FOOTER_ROOM, Math.min(room, MIN_SCROLL))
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
  if (!existsSync(musicFile)) throw new Error(`Missing music bed: ${musicFile}`)
  const musicIndex = lines.length + 1
  const fadeOutAt = Math.max(0, total - MUSIC_FADE_OUT)

  const delays = lines
    .map((line, i) => `[${i + 1}:a]adelay=delays=${Math.round(line.start * 1000)}:all=1[a${i}]`)
    .join(";")
  const voiceMix = `${lines.map((_, i) => `[a${i}]`).join("")}amix=inputs=${lines.length}:normalize=0,apad,asplit=2[voice][key]`
  // The song is mastered hot, so it sits well under the narrator and ducks
  // further whenever he talks, swelling back up in the gaps between lines.
  const music = [
    `[${musicIndex}:a]atrim=0:${total.toFixed(3)},volume=${MUSIC_VOLUME}`,
    `afade=t=in:d=${MUSIC_FADE_IN}`,
    `afade=t=out:st=${fadeOutAt.toFixed(3)}:d=${MUSIC_FADE_OUT}[bed]`,
  ].join(",")
  const duck = "[bed][key]sidechaincompress=threshold=0.02:ratio=10:attack=15:release=450:makeup=1[ducked]"
  const master = "[voice][ducked]amix=inputs=2:normalize=0,alimiter=limit=0.9[aout]"

  run("ffmpeg", [
    "-v", "error", "-nostdin", "-y",
    "-i", silentVideo,
    ...audioInputs,
    "-i", musicFile,
    "-filter_complex", [delays, voiceMix, music, duck, master].join(";"),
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
