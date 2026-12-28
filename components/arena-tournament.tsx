"use client"

import { useCallback, useState, useTransition } from "react"
import useSWR from "swr"
import { Check, Swords } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { ARENA_ENTRY_CENTS, ARENA_POT_PERCENT, formatUsd, type ArenaState } from "@/lib/arena-types"
import { ArenaBracket } from "@/components/arena-bracket"
import { BattleVote } from "@/components/battle-vote"
import { CheckoutDialog, type CheckoutSession } from "@/components/checkout-dialog"
import { ArenaPotTermsDialog } from "@/components/arena-pot-terms-dialog"
import { createArenaEntryCheckout } from "@/app/actions/arena"

const fetcher = (url: string) => fetch(url, { cache: "no-store" }).then((r) => r.json())

const field =
  "min-w-0 rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground"

export function ArenaTournament({ initial }: { initial: ArenaState }) {
  const { data, mutate } = useSWR<ArenaState>("/api/arena", fetcher, { fallbackData: initial, refreshInterval: 5000 })
  const refetch = useCallback(() => void mutate(), [mutate])
  const state = data ?? initial
  const t = state.tournament
  if (!t) return null

  const spotsLeft = t.size - state.entrants.length
  const open = t.status === "signups" && t.signupsOpen && spotsLeft > 0
  const liveMatch = state.matches.find((m) => m.id === t.liveMatchId && m.status === "live")
  const liveA = state.entrants.find((e) => e.id === liveMatch?.aId)
  const liveB = state.entrants.find((e) => e.id === liveMatch?.bId)

  return (
    <section aria-labelledby="arena-tournament" className="flex flex-col gap-5 rounded-3xl border border-border bg-card p-5 sm:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <span className="flex size-10 items-center justify-center rounded-full bg-primary text-primary-foreground">
            <Swords className="size-5" aria-hidden="true" />
          </span>
          <div className="flex flex-col">
            <h2 id="arena-tournament" className="text-balance text-xl font-black uppercase tracking-tight text-foreground">
              {t.name}
            </h2>
            <span className="text-sm text-muted-foreground tabular-nums">
              {`${state.entrants.length} / ${t.size} artists`}
              {t.status === "live" ? " · Battles are live" : t.status === "done" ? " · Finished" : ""}
            </span>
            <span className="text-sm font-bold text-primary tabular-nums">{`Prize pot ${formatUsd(t.potCents)}`}</span>
          </div>
        </div>
        {t.status === "live" ? (
          <span className="flex items-center gap-2 rounded-full bg-destructive px-3 py-1 text-xs font-black uppercase tracking-wider text-primary-foreground">
            <span className="overlay-live size-2 rounded-full bg-primary-foreground" aria-hidden="true" />
            Live
          </span>
        ) : null}
      </div>

      {t.status === "live" && liveA && liveB && liveMatch ? (
        <BattleVote
              matchId={liveMatch.id}
              a={liveA}
              b={liveB}
              tally={state.tally}
              endsAt={liveMatch.voteEndsAt}
              suddenDeath={liveMatch.suddenDeath}
              serverTime={state.serverTime}
              onVoted={refetch}
            />
      ) : null}

      {open ? <SignupForm spotsLeft={spotsLeft} onDone={() => mutate()} /> : null}
      {t.status === "signups" && !open ? (
        <p className="rounded-xl border border-dashed border-border px-4 py-3 text-sm text-muted-foreground">
          {spotsLeft <= 0 ? "The bracket is full. Watch the stream to see who makes it out." : "Sign-ups are closed for now. Check back soon."}
        </p>
      ) : null}

      {state.matches.length > 0 ? (
        <ArenaBracket
          size={t.size}
          matches={state.matches}
          entrants={state.entrants}
          liveMatchId={t.liveMatchId}
          championId={t.championId}
          className="pb-2"
        />
      ) : state.entrants.length > 0 ? (
        <div className="flex flex-col gap-2">
          <h3 className="text-xs font-black uppercase tracking-widest text-muted-foreground">Signed up</h3>
          <ul className="flex flex-wrap gap-2">
            {state.entrants.map((e) => (
              <li key={e.id} className="rounded-full border border-border px-3 py-1 text-sm font-bold text-foreground">
                {e.artistName}
              </li>
            ))}
          </ul>
        </div>
      ) : null}
    </section>
  )
}

function SignupForm({ spotsLeft, onDone }: { spotsLeft: number; onDone: () => void }) {
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [joined, setJoined] = useState(false)
  const [draft, setDraft] = useState<{
    artistName: FormDataEntryValue | null
    songTitle: FormDataEntryValue | null
    songUrl: FormDataEntryValue | null
    contact: FormDataEntryValue | null
  } | null>(null)
  const [checkout, setCheckout] = useState<CheckoutSession | null>(null)

  const closeCheckout = useCallback(() => {
    setCheckout(null)
    onDone()
  }, [onDone])

  const paid = useCallback(() => {
    setCheckout(null)
    setJoined(true)
    onDone()
  }, [onDone])

  function startCheckout() {
    if (!draft) return
    const fields = draft
    setDraft(null)
    setError(null)
    startTransition(async () => {
      const res = await createArenaEntryCheckout({ ...fields, acceptedPotTerms: true })
      if (res.ok) {
        setCheckout({
          clientSecret: res.clientSecret,
          sessionId: res.sessionId,
          publishableKey: res.publishableKey,
          title: `Arena entry · ${formatUsd(ARENA_ENTRY_CENTS)}`,
        })
      } else {
        setError(res.error)
        onDone()
      }
    })
  }

  if (joined) {
    return (
      <p role="status" className="flex items-center gap-2 rounded-xl bg-primary/15 px-4 py-3 text-sm font-bold text-foreground">
        <Check className="size-4 text-primary" aria-hidden="true" />
        {"You're in. Watch the stream to see who you face."}
      </p>
    )
  }

  return (
    <>
    <form
      className="flex flex-col gap-3"
      onSubmit={(ev) => {
        ev.preventDefault()
        const fd = new FormData(ev.currentTarget)
        setError(null)
        setDraft({
          artistName: fd.get("artistName"),
          songTitle: fd.get("songTitle"),
          songUrl: fd.get("songUrl"),
          contact: fd.get("contact"),
        })
      }}
    >
      <div className="flex items-baseline justify-between gap-2">
        <h3 className="text-sm font-black uppercase tracking-widest text-foreground">Sign up to battle</h3>
        <span className="text-xs font-bold text-primary tabular-nums">
          {spotsLeft} {spotsLeft === 1 ? "spot" : "spots"} left
        </span>
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <label className="flex flex-col gap-1.5 text-sm font-bold text-foreground">
          Artist name
          <input name="artistName" required maxLength={80} className={field} autoComplete="nickname" />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-bold text-foreground">
          Song you&apos;ll battle with
          <input name="songTitle" required maxLength={120} className={field} />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-bold text-foreground">
          Song link <span className="font-normal text-muted-foreground">(optional)</span>
          <input name="songUrl" type="url" maxLength={500} placeholder="https://" className={field} />
        </label>
        <label className="flex flex-col gap-1.5 text-sm font-bold text-foreground">
          Email or socials <span className="font-normal text-muted-foreground">(only the host sees this)</span>
          <input name="contact" maxLength={120} className={field} />
        </label>
      </div>
      {error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
      <div className="flex flex-wrap items-center gap-3">
        <Button type="submit" disabled={pending} className={cn("w-fit")}>
          <Swords aria-hidden="true" />
          {pending ? "Starting checkout..." : `Pay ${formatUsd(ARENA_ENTRY_CENTS)} & enter`}
        </Button>
        <span className="text-xs text-muted-foreground">
          {`${ARENA_POT_PERCENT}% of every entry goes to the champion's prize pot.`}
        </span>
      </div>
    </form>
    <ArenaPotTermsDialog open={draft !== null} onCancel={() => setDraft(null)} onAgree={startCheckout} />
    <CheckoutDialog session={checkout} onClose={closeCheckout} onSuccess={paid} />
    </>
  )
}
