"use client"

import { useState, useTransition } from "react"
import Link from "next/link"
import useSWR from "swr"
import { Check, Vote } from "lucide-react"
import { cn } from "@/lib/utils"
import { votePercent, type ArenaEntrant, type ArenaSide, type ArenaTally } from "@/lib/arena-types"
import { getMyBattleVote, voteInBattle } from "@/app/actions/arena"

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
  onVoted,
}: {
  matchId: number
  a: ArenaEntrant
  b: ArenaEntrant
  tally: ArenaTally | null
  onVoted: () => void
}) {
  const { data: mine, mutate } = useSWR(["my-battle-vote", matchId], () => getMyBattleVote(matchId))
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const pct = votePercent(tally)

  function vote(side: ArenaSide) {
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
        <span className="text-xs font-bold text-muted-foreground tabular-nums" aria-live="polite">
          {pct.total} {pct.total === 1 ? "vote" : "votes"} · chat types A or B
        </span>
      </div>

      <div className="grid gap-3 sm:grid-cols-2">
        {sides.map(({ side, e, n, p, tone }) => {
          const chosen = mine === side
          return (
            <button
              key={side}
              type="button"
              disabled={pending}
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
      ) : (
        <p className="text-xs text-muted-foreground">One vote per person. Tap the other side to switch.</p>
      )}
    </section>
  )
}
