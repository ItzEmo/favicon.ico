"use client"

import { useEffect, useState } from "react"
import { ArrowUpRight, Disc3 } from "lucide-react"
import { cn } from "@/lib/utils"
import { isReleaseDayOver } from "@/lib/release-day"

type Props = {
  title: string
  endsAt: string
  link: string | null
  linkLabel: string
  cover: string | null
  compact?: boolean
}

const UNITS = [
  { label: "Days", ms: 86_400_000 },
  { label: "Hours", ms: 3_600_000 },
  { label: "Minutes", ms: 60_000 },
  { label: "Seconds", ms: 1_000 },
] as const

function split(remaining: number) {
  let rest = Math.max(0, remaining)
  return UNITS.map(({ label, ms }) => {
    const value = Math.floor(rest / ms)
    rest -= value * ms
    return { label, value }
  })
}

export function ReleaseCountdown({ title, endsAt, link, linkLabel, cover, compact = false }: Props) {
  const target = new Date(endsAt).getTime()
  const [now, setNow] = useState<number | null>(null)

  useEffect(() => {
    let id: ReturnType<typeof setTimeout>
    // Schedule each tick on the exact boundary where the seconds digit changes,
    // so the glow pulse (restarted per tick) lands with the number flip.
    const tick = () => {
      const current = Date.now()
      setNow(current)
      const untilNextSecond = (target - current) % 1000
      id = setTimeout(tick, (untilNextSecond > 0 ? untilNextSecond : 1000) + 5)
    }
    tick()
    return () => clearTimeout(id)
  }, [target])

  const released = now !== null && now >= target
  const parts = now === null ? null : split(target - now)
  const tickKey = now === null ? "pending" : Math.floor((target - now) / 1000)
  // Server and first client render share a fixed UTC string; local time is shown once mounted.
  const releaseDate = new Date(endsAt).toLocaleString(now === null ? "en-US" : undefined, {
  dateStyle: "medium",
  timeStyle: "short",
  ...(now === null ? { timeZone: "UTC" } : {}),
  })
  const releaseDateLabel = now === null ? `${releaseDate} UTC` : releaseDate

  if (now !== null && isReleaseDayOver(endsAt, now)) return null

  const displayParts = parts ?? UNITS.map(({ label }) => ({ label, value: null as number | null }))

  if (compact) {
    return (
      <section aria-labelledby="release-countdown-title" className="mx-auto w-full max-w-sm sm:max-w-lg">
        <div className="flex w-full items-center gap-3 rounded-2xl border border-foreground/20 bg-background/40 p-2 backdrop-blur-md sm:gap-4 sm:p-2.5 sm:pr-5">
          <div className="relative size-16 shrink-0 overflow-hidden rounded-xl border border-border bg-background sm:size-20">
            {cover ? (
              <img src={cover} alt={`Cover art for ${title}`} className="size-full object-cover" />
            ) : (
              <div className="flex size-full items-center justify-center">
                <Disc3 className="size-8 text-primary/60" aria-hidden="true" />
              </div>
            )}
          </div>

          <div className="flex min-w-0 flex-1 flex-col gap-1 text-left">
            <div className="flex min-w-0 items-baseline gap-2">
              <p className="shrink-0 text-[11px] font-bold uppercase tracking-[0.18em] text-primary">
                {released ? "Out now" : "New"}
              </p>
              <h2
                id="release-countdown-title"
                className="truncate text-sm font-extrabold uppercase tracking-tight text-foreground sm:text-base"
              >
                {title}
              </h2>
            </div>

            {released ? (
              <p className="truncate text-xs text-muted-foreground">Released {releaseDateLabel}</p>
            ) : (
              <>
                <div
                  role="timer"
                  aria-live="off"
                  aria-label={`Time until ${title} releases`}
                  className="flex w-full items-baseline justify-between gap-1 font-mono tabular-nums sm:justify-start sm:gap-6"
                >
                  {displayParts.map(({ label, value }) => (
                    <span key={label} className="flex items-baseline gap-0.5">
                      <span key={tickKey} className="text-lg font-bold text-foreground countdown-glow sm:text-xl md:text-2xl">
                        {value === null ? "--" : String(value).padStart(2, "0")}
                      </span>
                      <span className="text-[11px] font-bold uppercase text-muted-foreground">
                        {label.charAt(0)}
                        <span className="sr-only">{label.slice(1)}</span>
                      </span>
                    </span>
                  ))}
                </div>
                <p className="truncate text-xs text-muted-foreground">Drops {releaseDateLabel}</p>
              </>
            )}
          </div>

          {link && (
            <a
              href={link}
              target="_blank"
              rel="noopener noreferrer"
              aria-label={released ? `Listen to ${title}` : linkLabel}
              className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground transition-opacity hover:opacity-90"
            >
              <ArrowUpRight className="size-4" aria-hidden="true" />
            </a>
          )}
        </div>
      </section>
    )
  }

  return (
    <section
      aria-labelledby="release-countdown-title"
      className={cn(
        "mx-auto w-full",
        compact ? "max-w-72 sm:max-w-sm" : "max-w-4xl px-4 py-12 sm:px-6",
      )}
    >
      <div
        className={cn(
          "flex flex-col items-center",
          compact
            ? "w-full gap-3 rounded-2xl border border-foreground/20 bg-background/40 p-3 backdrop-blur-md sm:gap-5 sm:rounded-3xl sm:p-5"
            : "gap-6 rounded-3xl border border-border bg-card p-5 sm:flex-row sm:items-stretch sm:gap-8 sm:p-6",
        )}
      >
        <div
          className={cn(
            "relative aspect-square shrink-0 overflow-hidden rounded-2xl border border-border bg-background",
            compact ? "w-32 rounded-xl sm:w-44 sm:rounded-2xl" : "w-full max-w-64 sm:w-56",
          )}
        >
          {cover ? (
            <img src={cover} alt={`Cover art for ${title}`} className="size-full object-cover" />
          ) : (
            <div className="flex size-full items-center justify-center">
              <Disc3 className="size-16 text-primary/60" aria-hidden="true" />
            </div>
          )}
        </div>

        <div
          className={cn(
            "flex w-full flex-col items-center justify-center text-center sm:gap-5",
            compact ? "max-w-full gap-3" : "gap-4",
            !compact && "sm:items-start sm:text-left",
          )}
        >
          <div className="flex flex-col gap-1.5">
            <p className="text-xs font-bold uppercase tracking-[0.2em] text-primary">
              {released ? "Out now" : "New release"}
            </p>
            <h2
              id="release-countdown-title"
              className={cn(
                "text-balance font-extrabold uppercase tracking-tight",
                compact ? "text-xl text-foreground sm:text-2xl" : "text-3xl text-card-foreground sm:text-4xl",
              )}
            >
              {title}
            </h2>
            <p className="text-sm text-muted-foreground">
              {released ? `Released ${releaseDateLabel}` : `Drops ${releaseDateLabel}`}
            </p>
          </div>

          {!released && (
            <div role="timer" aria-live="off" aria-label={`Time until ${title} releases`} className="grid w-full grid-cols-4 gap-2 sm:max-w-md">
              {(parts ?? UNITS.map(({ label }) => ({ label, value: null as number | null }))).map(({ label, value }) => (
                <div
                  key={label}
                  className={cn(
                    "flex flex-col items-center gap-1 rounded-xl border border-border bg-background/60",
                    compact ? "px-1 py-2 sm:px-2 sm:py-3" : "px-2 py-3",
                  )}
                >
                  <span
                    key={tickKey}
                    className={cn(
                      "font-mono font-bold tabular-nums text-foreground countdown-glow",
                      compact ? "text-xl sm:text-2xl" : "text-2xl sm:text-3xl",
                    )}
                  >
                    {value === null ? "--" : String(value).padStart(2, "0")}
                  </span>
                  <span className="text-[11px] font-bold uppercase tracking-wider text-muted-foreground">{label}</span>
                </div>
              ))}
            </div>
          )}

          {link && (
            <a
              href={link}
              target="_blank"
              rel="noopener noreferrer"
              className="inline-flex h-11 items-center gap-2 rounded-full bg-primary px-6 text-sm font-bold uppercase tracking-wider text-primary-foreground shadow-lg shadow-primary/25 transition-opacity hover:opacity-90"
            >
              {released ? "Listen now" : linkLabel}
              <ArrowUpRight className="size-4" aria-hidden="true" />
            </a>
          )}
        </div>
      </div>
    </section>
  )
}
