"use client"

import { useCallback, useEffect, useMemo, useRef, useState } from "react"
import Image from "next/image"
import Link from "next/link"
import {
  Captions,
  CaptionsOff,
  Maximize,
  Minimize,
  Pause,
  Play,
  RotateCcw,
  SkipBack,
  SkipForward,
  Volume2,
  VolumeX,
} from "lucide-react"
import { cn } from "@/lib/utils"
import { MASCOT_HEIGHT, MASCOT_POSES, buildTimeline, formatTime } from "@/lib/tutorial-chapters"

const MOTION_CLASS: Record<string, string> = {
  wave: "mascot-wave",
  dj: "mascot-dj",
  submit: "mascot-submit",
  vault: "mascot-vault",
  tools: "mascot-tools",
  blog: "mascot-blog",
  arena: "mascot-arena",
  ranks: "mascot-ranks",
  feed: "mascot-feed",
  point: "mascot-point",
  dance: "mascot-dance",
  thumbs: "mascot-thumbs",
}

export function TutorialPlayer() {
  const { lines, chapters, total } = useMemo(buildTimeline, [])
  const containerRef = useRef<HTMLDivElement>(null)
  const [time, setTime] = useState(0)
  const [playing, setPlaying] = useState(false)
  const [started, setStarted] = useState(false)
  const [narration, setNarration] = useState(true)
  const [captions, setCaptions] = useState(true)
  const [fullscreen, setFullscreen] = useState(false)

  const lineIndex = Math.max(
    0,
    lines.findIndex((l) => time >= l.start && time < l.end),
  )
  const ended = time >= total
  const line = ended ? lines[lines.length - 1] : lines[lineIndex]
  const chapterIndex = line.chapterIndex
  const chapter = chapters[chapterIndex]
  const pose = MASCOT_POSES[chapter.pose]

  useEffect(() => {
    if (!playing) return
    let raf = 0
    let last = performance.now()
    const tick = (now: number) => {
      const dt = (now - last) / 1000
      last = now
      setTime((t) => Math.min(total, t + dt))
      raf = requestAnimationFrame(tick)
    }
    raf = requestAnimationFrame(tick)
    return () => cancelAnimationFrame(raf)
  }, [playing, total])

  useEffect(() => {
    if (ended) setPlaying(false)
  }, [ended])

  useEffect(() => {
    const synth = typeof window !== "undefined" ? window.speechSynthesis : undefined
    if (!synth) return
    synth.cancel()
    if (!playing || !narration) return
    const utterance = new SpeechSynthesisUtterance(lines[lineIndex].text)
    utterance.lang = "en-US"
    utterance.rate = 1.05
    const voice = synth.getVoices().find((v) => v.lang.startsWith("en") && /male|david|daniel|guy/i.test(v.name))
    if (voice) utterance.voice = voice
    synth.speak(utterance)
  }, [lineIndex, playing, narration, lines])

  useEffect(() => () => window.speechSynthesis?.cancel(), [])

  useEffect(() => {
    const onChange = () => setFullscreen(document.fullscreenElement === containerRef.current)
    document.addEventListener("fullscreenchange", onChange)
    return () => document.removeEventListener("fullscreenchange", onChange)
  }, [])

  const togglePlay = useCallback(() => {
    setStarted(true)
    if (ended) {
      setTime(0)
      setPlaying(true)
      return
    }
    setPlaying((p) => !p)
  }, [ended])

  const seek = useCallback(
    (t: number) => {
      setStarted(true)
      setTime(Math.min(Math.max(0, t), total - 0.01))
    },
    [total],
  )

  const jumpChapter = useCallback(
    (index: number) => {
      const target = chapters[Math.min(Math.max(0, index), chapters.length - 1)]
      seek(target.start)
      setPlaying(true)
    },
    [chapters, seek],
  )

  const toggleFullscreen = useCallback(() => {
    if (document.fullscreenElement) document.exitFullscreen()
    else containerRef.current?.requestFullscreen?.()
  }, [])

  function onKeyDown(e: React.KeyboardEvent) {
    if (e.target instanceof HTMLInputElement) return
    if (e.key === " " || e.key === "k") {
      e.preventDefault()
      togglePlay()
    } else if (e.key === "ArrowRight") {
      e.preventDefault()
      seek(time + 5)
    } else if (e.key === "ArrowLeft") {
      e.preventDefault()
      seek(time - 5)
    } else if (e.key === "f") {
      toggleFullscreen()
    } else if (e.key === "n") {
      jumpChapter(chapterIndex + 1)
    }
  }

  const progress = (time / total) * 100
  const chapterProgress = Math.min(1, (time - chapter.start) / (chapter.end - chapter.start))

  return (
    <div className="flex flex-col gap-6">
      <div
        ref={containerRef}
        tabIndex={0}
        onKeyDown={onKeyDown}
        aria-label="Emo's Radio site tour video player"
        role="region"
        className={cn(
          "group relative flex w-full flex-col overflow-hidden border border-border bg-background outline-none focus-visible:ring-2 focus-visible:ring-primary",
          fullscreen ? "h-full justify-center" : "rounded-2xl shadow-2xl shadow-primary/20",
        )}
      >
        <div className="relative aspect-video w-full overflow-hidden bg-background">
          <div key={chapter.id} className="tutorial-fade absolute inset-0">
            <Image
              src={chapter.screen || "/placeholder.svg"}
              alt={`Screenshot of the ${chapter.title} page`}
              fill
              sizes="(min-width: 1024px) 1024px, 100vw"
              priority={chapterIndex === 0}
              className={cn(
                "object-cover object-top motion-safe:tutorial-pan",
                chapter.side === "left" ? "origin-top-right" : "origin-top-left",
              )}
              style={{ animationPlayState: playing ? "running" : "paused" }}
            />
            <div className="absolute inset-0 bg-gradient-to-t from-background via-background/30 to-transparent" />
          </div>

          <div className="absolute left-3 top-3 flex items-center gap-2 sm:left-5 sm:top-5">
            <span className="rounded-full bg-primary px-2.5 py-1 font-mono text-[10px] font-bold uppercase tracking-widest text-primary-foreground sm:text-xs">
              {String(chapterIndex + 1).padStart(2, "0")} / {String(chapters.length).padStart(2, "0")}
            </span>
            <span
              key={`t-${chapter.id}`}
              className="tutorial-fade rounded-full border border-border bg-background/80 px-3 py-1 text-xs font-bold uppercase tracking-wider text-foreground backdrop-blur sm:text-sm"
            >
              {chapter.title}
            </span>
          </div>

          {started && (
            <div
              className={cn(
                "pointer-events-none absolute bottom-0 flex items-end gap-2 sm:gap-4",
                chapter.side === "left" ? "left-2 flex-row sm:left-6" : "right-2 flex-row-reverse sm:right-6",
              )}
            >
              <div key={`m-${chapter.id}`} className="h-28 shrink-0 sm:h-44 lg:h-56" style={{ aspectRatio: `${pose.width} / ${MASCOT_HEIGHT}` }}>
                <Image
                  src={pose.src || "/placeholder.svg"}
                  alt=""
                  width={pose.width}
                  height={MASCOT_HEIGHT}
                  className={cn("h-full w-full object-contain drop-shadow-2xl", MOTION_CLASS[chapter.pose])}
                />
              </div>
              {captions && !ended && (
                <p
                  key={`l-${lineIndex}`}
                  aria-live="polite"
                  className={cn(
                    "mascot-bubble mb-16 max-w-[60%] rounded-2xl border border-primary/40 bg-card/95 px-3 py-2 text-xs font-medium leading-relaxed text-card-foreground shadow-lg backdrop-blur sm:mb-28 sm:max-w-md sm:px-5 sm:py-3 sm:text-base lg:mb-36",
                    chapter.side === "left" ? "rounded-bl-sm" : "rounded-br-sm",
                  )}
                >
                  {line.text}
                </p>
              )}
            </div>
          )}

          {!started && (
            <button
              type="button"
              onClick={togglePlay}
              className="absolute inset-0 flex flex-col items-center justify-center gap-4 bg-background/60 text-foreground backdrop-blur-sm"
            >
              <span className="flex size-16 items-center justify-center rounded-full bg-primary text-primary-foreground shadow-xl shadow-primary/40 transition-transform hover:scale-110 sm:size-20">
                <Play className="size-7 translate-x-0.5 fill-current sm:size-9" aria-hidden="true" />
              </span>
              <span className="text-balance px-6 text-center text-lg font-black uppercase tracking-tight sm:text-3xl">
                Take the tour with Emo
              </span>
              <span className="font-mono text-xs text-muted-foreground sm:text-sm">
                {chapters.length} chapters · {formatTime(total)}
              </span>
            </button>
          )}

          {ended && (
            <div className="tutorial-fade absolute inset-0 flex flex-col items-center justify-center gap-4 bg-background/75 px-6 text-center backdrop-blur-sm">
              <p className="text-balance text-xl font-black uppercase tracking-tight text-foreground sm:text-4xl">
                {"Now go drop that heat."}
              </p>
              <div className="flex flex-wrap justify-center gap-3">
                <Link
                  href="/submit"
                  className="rounded-full bg-primary px-5 py-2.5 text-sm font-bold uppercase tracking-wide text-primary-foreground transition-opacity hover:opacity-90"
                >
                  Submit a track
                </Link>
                <Link
                  href="/sign-up"
                  className="rounded-full border border-border bg-card px-5 py-2.5 text-sm font-bold uppercase tracking-wide text-card-foreground transition-colors hover:bg-secondary"
                >
                  Create account
                </Link>
                <button
                  type="button"
                  onClick={togglePlay}
                  className="flex items-center gap-2 rounded-full px-5 py-2.5 text-sm font-bold uppercase tracking-wide text-muted-foreground transition-colors hover:text-foreground"
                >
                  <RotateCcw className="size-4" aria-hidden="true" />
                  Replay
                </button>
              </div>
            </div>
          )}
        </div>

        <div className="flex flex-col gap-2 border-t border-border bg-card px-3 py-3 sm:px-5">
          <div className="relative h-4">
            <div className="pointer-events-none absolute inset-x-0 top-1/2 flex h-1.5 -translate-y-1/2 gap-0.5 overflow-hidden rounded-full">
              {chapters.map((c, i) => (
                <div key={c.id} className="h-full bg-muted" style={{ flexGrow: c.end - c.start }}>
                  <div
                    className="h-full bg-primary"
                    style={{
                      width: `${i < chapterIndex || ended ? 100 : i === chapterIndex ? chapterProgress * 100 : 0}%`,
                    }}
                  />
                </div>
              ))}
            </div>
            <input
              type="range"
              min={0}
              max={total}
              step={0.1}
              value={time}
              onChange={(e) => seek(Number(e.target.value))}
              aria-label="Seek"
              aria-valuetext={`${formatTime(time)} of ${formatTime(total)}, ${chapter.title}`}
              className="tutorial-seek absolute inset-0 w-full cursor-pointer"
              style={{ "--progress": `${progress}%` } as React.CSSProperties}
            />
          </div>

          <div className="flex items-center gap-1 sm:gap-2">
            <ControlButton label="Previous chapter" onClick={() => jumpChapter(time - chapter.start > 2 ? chapterIndex : chapterIndex - 1)}>
              <SkipBack className="size-4" />
            </ControlButton>
            <ControlButton label={playing ? "Pause" : ended ? "Replay" : "Play"} onClick={togglePlay} primary>
              {playing ? (
                <Pause className="size-4 fill-current" />
              ) : ended ? (
                <RotateCcw className="size-4" />
              ) : (
                <Play className="size-4 translate-x-px fill-current" />
              )}
            </ControlButton>
            <ControlButton label="Next chapter" onClick={() => jumpChapter(chapterIndex + 1)} disabled={chapterIndex >= chapters.length - 1}>
              <SkipForward className="size-4" />
            </ControlButton>
            <span className="ml-1 font-mono text-xs tabular-nums text-muted-foreground">
              {formatTime(time)} / {formatTime(total)}
            </span>
            <div className="ml-auto flex items-center gap-1 sm:gap-2">
              <ControlButton
                label={narration ? "Mute narration" : "Turn on narration"}
                pressed={narration}
                onClick={() => setNarration((n) => !n)}
              >
                {narration ? <Volume2 className="size-4" /> : <VolumeX className="size-4" />}
              </ControlButton>
              <ControlButton
                label={captions ? "Hide captions" : "Show captions"}
                pressed={captions}
                onClick={() => setCaptions((c) => !c)}
              >
                {captions ? <Captions className="size-4" /> : <CaptionsOff className="size-4" />}
              </ControlButton>
              <ControlButton label={fullscreen ? "Exit fullscreen" : "Fullscreen"} onClick={toggleFullscreen}>
                {fullscreen ? <Minimize className="size-4" /> : <Maximize className="size-4" />}
              </ControlButton>
            </div>
          </div>
        </div>
      </div>

      <nav aria-label="Tour chapters">
        <ol className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-4">
          {chapters.map((c, i) => {
            const active = i === chapterIndex && started
            const p = MASCOT_POSES[c.pose]
            return (
              <li key={c.id}>
                <button
                  type="button"
                  onClick={() => jumpChapter(i)}
                  aria-current={active ? "step" : undefined}
                  className={cn(
                    "flex w-full items-center gap-3 rounded-xl border p-2 text-left transition-colors",
                    active
                      ? "border-primary bg-primary/15"
                      : "border-border bg-card hover:border-primary/50 hover:bg-secondary",
                  )}
                >
                  <span className="flex size-11 shrink-0 items-end justify-center overflow-hidden rounded-lg bg-muted">
                    <Image src={p.src || "/placeholder.svg"} alt="" width={p.width} height={MASCOT_HEIGHT} className="h-11 w-auto object-contain" />
                  </span>
                  <span className="flex min-w-0 flex-col">
                    <span className={cn("truncate text-sm font-bold", active ? "text-primary" : "text-foreground")}>
                      {c.title}
                    </span>
                    <span className="font-mono text-xs text-muted-foreground">{formatTime(c.start)}</span>
                  </span>
                </button>
              </li>
            )
          })}
        </ol>
      </nav>
    </div>
  )
}

function ControlButton({
  label,
  onClick,
  children,
  primary,
  pressed,
  disabled,
}: {
  label: string
  onClick: () => void
  children: React.ReactNode
  primary?: boolean
  pressed?: boolean
  disabled?: boolean
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      aria-pressed={pressed}
      title={label}
      className={cn(
        "flex size-9 items-center justify-center rounded-full transition-colors disabled:opacity-40",
        primary
          ? "bg-primary text-primary-foreground hover:opacity-90"
          : "text-muted-foreground hover:bg-secondary hover:text-foreground",
      )}
    >
      {children}
    </button>
  )
}
