"use client"

import { useEffect, useRef, useState, useTransition } from "react"
import Link from "next/link"
import useSWR from "swr"
import { Check, Timer, Vote, Zap } from "lucide-react"
import { cn } from "@/lib/utils"
import { formatClock, votePercent, type ArenaEntrant, type ArenaSide, type ArenaTally } from "@/lib/arena-types"
import { getMyBattleVote, voteInBattle } from "@/app/actions/arena"
import { SILENT, SUDDEN_DEATH_SFX_MS, playSuddenDeathSfx, primeArenaAudio } from "@/lib/arena-sfx"

// Seconds left on a battle's vote timer, corrected for clock drift against the
// server. Fires onExpire once when it hits zero so the caller can refetch and
// pick up the auto-advanced winner right away.
export function useVoteCountdown(endsAt: string | null | undefined, serverTime: string, onExpire?: () => void) {
  const [skew] = useState(() => Date.parse(serverTime) - Date.now())
  const [now, setNow] = useState(() => Date.now())
  const fired = useRef<string | null>(null)

  useEffect(() => {
    if (!endsAt) return
    setNow(Date.now())
    const id = setInterval(() => setNow(Date.now()), 250)
    return () => clearInterval(id)
  }, [endsAt])

  const left = endsAt ? Math.max(0, (Date.parse(endsAt) - (now + skew)) / 1000) : null

  useEffect(() => {
    if (!endsAt || left === null || left > 0 || fired.current === endsAt) return
    fired.current = endsAt
    onExpire?.()
  }, [endsAt, left, onExpire])

  return left
}

// Plays the sudden-death sting when a match flips into sudden death while
// we're watching. A match that's already in sudden death on load stays quiet,
// so reloading the page doesn't replay it. Returns true while the sting rings.
export function useSuddenDeathSting(matchId: number | null | undefined, active: boolean, volume: number) {
  const prev = useRef<{ id: number | null; active: boolean } | null>(null)
  const stopRef = useRef<() => void>(SILENT)
  const [ringAt, setRingAt] = useState<number | null>(null)
  const id = matchId ?? null

  useEffect(() => {
    const before = prev.current
    prev.current = { id, active }
    if (!before || !active || before.active || before.id !== id || volume <= 0) return
    const stop = playSuddenDeathSfx(volume)
    if (stop === SILENT) return
    stopRef.current = stop
    setRingAt(Date.now())
  }, [id, active, volume])

  useEffect(() => {
    if (ringAt === null) return
    const timer = setTimeout(() => setRingAt(null), SUDDEN_DEATH_SFX_MS)
    return () => clearTimeout(timer)
  }, [ringAt])

  useEffect(() => () => stopRef.current(), [])

  return ringAt !== null
}

export function VoteSplit({ tally, className }: { tally: ArenaTally | null; className?: string }) {
  const { a, b } = votePercent(tally)
  return (
    <div className={cn("flex h-3 w-full overflow-hidden rounded-full bg-muted", className)} aria-hidden="true">
      <div className="h-full bg-primary transition-[width] duration-700 ease-out" style={{ width: `${a}%` }} />
      <div className="h-full bg-accent transition-[width] duration-700 ease-out" style={{ width: `${b}%` }} />
    </div>
  )
}

export function BattleVote({
  matchId,
  a,
  b,
  tally,
  endsAt,
  suddenDeath,
  serverTime,
  onVoted,
}: {
  matchId: number
  a: ArenaEntrant
  b: ArenaEntrant
  tally: ArenaTally | null
  endsAt: string | null
  suddenDeath: boolean
  serverTime: string
  onVoted: () => void
}) {
  const { data: mine, mutate } = useSWR(["my-battle-vote", matchId], () => getMyBattleVote(matchId))
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const pct = votePercent(tally)
  const left = useVoteCountdown(endsAt, serverTime, onVoted)
  const closed = left !== null && left <= 0
  const tied = (tally?.a ?? 0) === (tally?.b ?? 0)
  useSuddenDeathSting(matchId, suddenDeath, 0.6)

  function vote(side: ArenaSide) {
    // Browsers only allow audio after a gesture; voting unlocks the sting.
    primeArenaAudio()
    setError(null)
    startTransition(async () => {
      const res = await voteInBattle(matchId, side)
      if (!res.ok) setError(res.error ?? "Couldn't count your vote.")
      else await mutate(side, { revalidate: false })
      onVoted()
    })
  }

  const sides = [
    { side: "a" as const, e: a, n: tally?.a ?? 0, p: pct.a, tone: "bg-primary text-primary-foreground" },
    { side: "b" as const, e: b, n: tally?.b ?? 0, p: pct.b, tone: "bg-accent text-accent-foreground" },
  ]

  return (
    <section aria-labelledby="battle-vote" className="flex flex-col gap-4 rounded-2xl bg-muted/40 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id="battle-vote" className="flex items-center gap-2 text-sm font-black uppercase tracking-widest text-foreground">
          <Vote className="size-4 text-primary" aria-hidden="true" />
          Vote for the winner
        </h3>
        <div className="flex items-center gap-2">
          <span className="text-xs font-bold text-muted-foreground tabular-nums">
            {pct.total} {pct.total === 1 ? "vote" : "votes"} · chat types A or B
          </span>
          {suddenDeath ? (
            <span className="flex items-center gap-1 rounded-full bg-destructive px-2 py-0.5 text-xs font-black uppercase tracking-wider text-primary-foreground">
              <Zap className="size-3" aria-hidden="true" />
              Sudden death
            </span>
          ) : left !== null ? (
            <span
              suppressHydrationWarning
              className={cn(
                "flex items-center gap-1 rounded-full px-2 py-0.5 text-xs font-black tabular-nums",
                closed ? "bg-muted text-muted-foreground" : left <= 10 ? "bg-destructive text-primary-foreground" : "bg-primary text-primary-foreground",
              )}
            >
              <Timer className="size-3" aria-hidden="true" />
              {closed ? "Closed" : formatClock(left)}
              <span className="sr-only">{closed ? "Voting closed" : "left to vote"}</span>
            </span>
          ) : null}
        </div>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {sides.map(({ side, e, n, p, tone }) => {
          const chosen = mine === side
          return (
            <button
              key={side}
              type="button"
              disabled={pending || closed}
              aria-pressed={chosen}
              onClick={() => vote(side)}
              className={cn(
                "flex items-center gap-3 rounded-xl border-2 border-transparent bg-card p-3 text-left transition-colors hover:border-border disabled:opacity-70",
                chosen && "border-primary",
              )}
            >
              <span className={cn("flex size-9 shrink-0 items-center justify-center rounded-full text-sm font-black uppercase", tone)}>
                {chosen ? <Check className="size-4" aria-label="Your vote" /> : side}
              </span>
              <span className="flex min-w-0 flex-1 flex-col">
                <span className="truncate font-black uppercase text-foreground">{e.artistName}</span>
                <span className="truncate text-xs text-muted-foreground">{e.songTitle}</span>
              </span>
              <span className="flex flex-col items-end tabular-nums">
                <span className="text-lg font-black text-foreground">{p}%</span>
                <span className="text-xs text-muted-foreground">{n}</span>
              </span>
            </button>
          )
        })}
      </div>

      <VoteSplit tally={tally} />

      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}{" "}
          {error.startsWith("Sign in") ? (
            <Link href="/sign-in" className="font-semibold text-primary underline-offset-4 hover:underline">
              Sign in
            </Link>
          ) : null}
        </p>
      ) : suddenDeath ? (
        <p className="text-xs font-semibold text-foreground" aria-live="polite">
          {"Tied at the buzzer. Sudden death: the next vote that breaks the tie wins."}
        </p>
      ) : closed ? (
        <p className="text-xs font-semibold text-foreground" aria-live="polite">
          {tied ? "Tied at the buzzer. Sudden death is starting…" : "Time's up. The vote leader advances."}
        </p>
      ) : (
        <p className="text-xs text-muted-foreground">
          {left !== null ? "When the timer runs out, the vote leader advances. " : ""}One vote per person. Tap the other
          side to switch.
        </p>
      )}
    </section>
  )
}
