export type MascotPose =
  | "wave"
  | "dj"
  | "submit"
  | "vault"
  | "tools"
  | "blog"
  | "arena"
  | "ranks"
  | "feed"
  | "point"
  | "dance"
  | "thumbs"

export const MASCOT_POSES: Record<MascotPose, { src: string; width: number }> = {
  wave: { src: "/mascot/wave.webp", width: 248 },
  dj: { src: "/mascot/dj.webp", width: 302 },
  submit: { src: "/mascot/submit.webp", width: 331 },
  vault: { src: "/mascot/vault.webp", width: 227 },
  tools: { src: "/mascot/tools.webp", width: 309 },
  blog: { src: "/mascot/blog.webp", width: 207 },
  arena: { src: "/mascot/arena.webp", width: 247 },
  ranks: { src: "/mascot/ranks.webp", width: 334 },
  feed: { src: "/mascot/feed.webp", width: 186 },
  point: { src: "/mascot/point.webp", width: 212 },
  dance: { src: "/mascot/dance.webp", width: 381 },
  thumbs: { src: "/mascot/thumbs.webp", width: 240 },
}

export const MASCOT_HEIGHT = 220

export type TutorialChapter = {
  id: string
  title: string
  href: string
  capture: string
  scroll?: "down" | "up"
  pose: MascotPose
  side: "left" | "right"
  lines: string[]
}

export const TUTORIAL_CHAPTERS: TutorialChapter[] = [
  {
    id: "welcome",
    title: "Welcome",
    href: "/",
    capture: "home",
    pose: "wave",
    side: "right",
    lines: [
      "Yo, welcome to Emo's Radio!",
      "This is where I review your music live on stream.",
      "Let me give you the full tour of everything on the site.",
    ],
  },
  {
    id: "queue",
    title: "The Queue",
    href: "/queue",
    capture: "queue",
    pose: "dj",
    side: "left",
    lines: [
      "The Queue is every track lined up for the live session.",
      "Now Playing sits up top. Sign in to rate it and push artists up the Ranks.",
      "The lines go Skip+, then Skip, then Free. A Boost lifts your track to the top of its line.",
    ],
  },
  {
    id: "schedule",
    title: "Schedule",
    href: "/schedule",
    capture: "schedule",
    pose: "point",
    side: "right",
    lines: [
      "Check the Schedule to see when we go live.",
      "Tuesday through Sunday: gaming, booth reactions, and live music reviews. Mondays we recharge.",
    ],
  },
  {
    id: "submit",
    title: "Submit a Track",
    href: "/submit",
    capture: "submit",
    pose: "submit",
    side: "left",
    lines: [
      "Got a track? Head to Submit.",
      "Pick a line, paste a link or upload a file, and you're in the queue.",
      "Stay free and ride the wait, or pay to skip ahead. Submissions open whenever the queue is live.",
    ],
  },
  {
    id: "vault",
    title: "The Vault",
    href: "/vault",
    capture: "vault",
    pose: "vault",
    side: "right",
    lines: [
      "Shhh, this is the Vault.",
      "Every track we've reviewed is archived here. Browse the scores, read the verdicts, and replay the heaters.",
    ],
  },
  {
    id: "tools",
    title: "Producer Tools",
    href: "/tools",
    capture: "tools",
    pose: "tools",
    side: "left",
    lines: [
      "Tools is your producer kit.",
      "Detect your BPM, check your loudness against streaming targets, and run the release checklist before you drop.",
    ],
  },
  {
    id: "mix-master",
    title: "Mix & Mastering",
    href: "/mix-master",
    capture: "mix-master",
    pose: "thumbs",
    side: "right",
    lines: [
      "Want it sounding pro? Book a Mix and Master with me.",
      "Thirty dollars a song, three day turnaround, delivered to your inbox as a high-quality WAV.",
    ],
  },
  {
    id: "arena",
    title: "The Arena",
    href: "/arena",
    capture: "arena",
    pose: "arena",
    side: "left",
    lines: [
      "Step in the ring! The Arena is head to head.",
      "Two tracks enter, the crew votes, and the winner moves on to the next round. Sign up when brackets open.",
    ],
  },
  {
    id: "ranks",
    title: "Ranks",
    href: "/ranks",
    capture: "ranks",
    pose: "ranks",
    side: "right",
    lines: [
      "Ranks is the leaderboard.",
      "Every rating counts. Each one is worth its score times ten points, so score high and keep showing up to climb.",
    ],
  },
  {
    id: "feed",
    title: "The Feed",
    href: "/feed",
    capture: "feed",
    pose: "feed",
    side: "left",
    lines: [
      "Ayy, what's new? The Feed shows everything happening live.",
      "Drops, boosts, ratings, and battles, the second they happen.",
    ],
  },
  {
    id: "blog",
    title: "Blog",
    href: "/blog",
    capture: "blog",
    pose: "blog",
    side: "right",
    lines: ["The Blog has my notes on the scene, the craft, and what we're hearing on air."],
  },
  {
    id: "account",
    title: "Your Account",
    href: "/sign-up",
    capture: "account",
    pose: "point",
    side: "left",
    lines: [
      "Yeah, you! Make an account to track your submissions, scores, and standing.",
      "Sign up with Google or email in seconds.",
    ],
  },
  {
    id: "links",
    title: "Your Link Page",
    href: "/account/profile",
    capture: "links",
    pose: "thumbs",
    side: "right",
    lines: [
      "Once you're in, you get your own link page!",
      "One link for everything: your latest release, streaming links, your Instagram, and up to seven custom links.",
      "Pick a background, an accent color, and effects like rain, snow, or lightning to make it yours.",
    ],
  },
  {
    id: "coming-soon",
    title: "Coming Soon",
    href: "/account/profile",
    capture: "links",
    scroll: "up",
    pose: "wave",
    side: "left",
    lines: [
      "And there's more on the way!",
      "New name fonts like 70s Disco and Air Travelers are dropping soon, plus a whole lot more. Stay tuned!",
    ],
  },
  {
    id: "outro",
    title: "See You Live",
    href: "/submit",
    capture: "home",
    scroll: "up",
    pose: "dance",
    side: "right",
    lines: ["That's the whole tour!", "Now go drop that heat. I'll see you in the queue."],
  },
]

export const LINE_GAP = 0.45
export const CHAPTER_TAIL = 0.6

export type VoiceDurations = Record<string, number>

export function voiceKey(chapterId: string, lineIndex: number) {
  return `${chapterId}-${lineIndex}`
}

function estimatedDuration(text: string) {
  return text.trim().split(/\s+/).length / 2.6 + 0.6
}

export type TimelineLine = {
  chapterIndex: number
  lineIndex: number
  text: string
  start: number
  end: number
}

export type TimelineChapter = TutorialChapter & { start: number; end: number }

export function buildTimeline(durations: VoiceDurations) {
  const lines: TimelineLine[] = []
  const chapters: TimelineChapter[] = []
  let cursor = 0
  TUTORIAL_CHAPTERS.forEach((chapter, chapterIndex) => {
    const start = cursor
    chapter.lines.forEach((text, lineIndex) => {
      const spoken = durations[voiceKey(chapter.id, lineIndex)] ?? estimatedDuration(text)
      const end = cursor + spoken + LINE_GAP
      lines.push({ chapterIndex, lineIndex, text, start: cursor, end })
      cursor = end
    })
    cursor += CHAPTER_TAIL
    lines[lines.length - 1].end = cursor
    chapters.push({ ...chapter, start, end: cursor })
  })
  return { lines, chapters, total: cursor }
}

export function formatTime(seconds: number) {
  const s = Math.max(0, Math.floor(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`
}
