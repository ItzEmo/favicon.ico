"use client"

import { useRef, useState, useTransition } from "react"
import useSWR from "swr"
import {
  ArrowDown,
  ArrowUp,
  Check,
  Copy,
  Crown,
  ExternalLink,
  Play,
  Plus,
  RotateCcw,
  Shuffle,
  Swords,
  Timer,
  Trash2,
  Undo2,
  Volume2,
  Zap,
} from "lucide-react"
import { Button } from "@/components/ui/button"
import { previewArenaSfx } from "@/lib/arena-sfx"
import { arenaSongUrl } from "@/lib/arena-song"
import { cn } from "@/lib/utils"
import {
  ARENA_SIZES,
  formatClock,
  groupRounds,
  minEntrants,
  roundName,
  type ArenaAdminEntrant,
  type ArenaCue,
  type ArenaResult,
  type ArenaSeedMode,
  type ArenaSide,
  type ArenaState,
  type ArenaTally,
  votePercent,
  VOTE_TIMER_SECONDS,
  formatUsd,
} from "@/lib/arena-types"
import { VoteSplit, useVoteCountdown } from "@/components/battle-vote"
import {
  addEntrantAsAdmin,
  buildBracket,
  castTestBattleVote,
  clearBattleVotes,
  createTournament,
  deleteTournament,
  goLiveMatch,
  moveEntrant,
  pickWinner,
  removeEntrant,
  replayCue,
  resetBracket,
  setSignupsOpen,
  startBattles,
  startVoteTimer,
  stopVoteTimer,
  swapBracketSlots,
  undoWinner,
  updateTournament,
} from "@/app/actions/arena"

type State = ArenaState<ArenaAdminEntrant>

const fetcher = async (url: string) => {
  const r = await fetch(url, { cache: "no-store" })
  if (!r.ok) throw new Error("Failed to load")
  return r.json()
}

const field =
  "min-w-0 rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground"

const STATUS_LABEL = { signups: "Sign-ups", seeded: "Bracket ready", live: "Live", done: "Finished" } as const

export function AdminArenaTournament({
  initial,
  origin,
  voteKey,
}: {
  initial: State
  origin: string
  voteKey: string
}) {
  const { data, mutate } = useSWR<State>("/api/admin/arena", fetcher, { fallbackData: initial, refreshInterval: 4000 })
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)

  function run(action: () => Promise<ArenaResult>) {
    setError(null)
    startTransition(async () => {
      try {
        const res = await action()
        if (!res.ok) setError(res.error ?? "Something went wrong.")
      } catch (e) {
        setError(e instanceof Error ? e.message : "Something went wrong.")
      }
      await mutate()
    })
  }

  const state = data ?? initial
  const t = state.tournament

  return (
    <div className="flex flex-col gap-4" aria-busy={pending}>
      {error ? (
        <p role="alert" className="rounded-lg border border-destructive/50 bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      ) : null}
      {!t || t.status === "done" ? <CreateTournament run={run} hasPrevious={!!t} /> : null}
      {t ? <TournamentPanel state={state} run={run} pending={pending} /> : null}
      <OverlayLink origin={origin} />
      <BattleVoteLinks origin={origin} voteKey={voteKey} state={state} />
    </div>
  )
}

function CopyRow({ label, value }: { label: string; value: string }) {
  const [copied, setCopied] = useState(false)
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">{label}</span>
      <div className="flex gap-2">
        <input
          readOnly
          value={value}
          aria-label={label}
          onFocus={(e) => e.currentTarget.select()}
          className={cn(field, "flex-1 font-mono text-xs")}
        />
        <Button
          type="button"
          size="icon"
          variant="outline"
          aria-label={`Copy ${label}`}
          onClick={async () => {
            await navigator.clipboard.writeText(value)
            setCopied(true)
            setTimeout(() => setCopied(false), 1500)
          }}
        >
          {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
        </Button>
      </div>
    </div>
  )
}

function BattleVoteCount({ state }: { state: State }) {
  const liveId = state.tournament?.status === "live" ? state.tournament.liveMatchId : null
  const match = liveId ? state.matches.find((m) => m.id === liveId) : undefined
  if (!match) {
    return (
      <p className="rounded-lg border border-dashed border-border px-3 py-2 text-sm text-muted-foreground">
        No battle on stage. Vote counts show here once a battle is live.
      </p>
    )
  }
  const tally = state.tally?.matchId === match.id ? state.tally : null
  const pct = votePercent(tally)
  const nameOf = (id: number | null) => state.entrants.find((e) => e.id === id)?.artistName ?? "TBD"
  const sides = [
    { key: "A", name: nameOf(match.aId), count: tally?.a ?? 0, pct: pct.a, tone: "text-primary" },
    { key: "B", name: nameOf(match.bId), count: tally?.b ?? 0, pct: pct.b, tone: "text-accent" },
  ]
  return (
    <div className="flex flex-col gap-2 rounded-lg bg-muted/40 p-3" aria-live="polite">
      <div className="flex items-baseline justify-between gap-2">
        <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">On stage now</span>
        <span className="text-sm font-black tabular-nums text-foreground">
          {`${pct.total} ${pct.total === 1 ? "vote" : "votes"}`}
        </span>
      </div>
      <div className="grid grid-cols-2 gap-2">
        {sides.map((s) => (
          <div key={s.key} className="flex min-w-0 flex-col gap-0.5 rounded-md bg-background px-3 py-2">
            <span className={cn("text-xs font-black", s.tone)}>{`Side ${s.key}`}</span>
            <span className="truncate text-sm font-bold text-foreground">{s.name}</span>
            <span className="text-lg font-black tabular-nums text-foreground">
              {s.count}
              <span className="ml-1 text-xs font-bold text-muted-foreground">{`${s.pct}%`}</span>
            </span>
          </div>
        ))}
      </div>
      <VoteSplit tally={tally} className="h-2" />
      {match.suddenDeath ? (
        <p className="text-xs font-bold uppercase text-destructive">Sudden death · next vote wins</p>
      ) : null}
    </div>
  )
}

function BattleVoteLinks({ origin, voteKey, state }: { origin: string; voteKey: string; state: State }) {
  const webhookUrl = `${origin}/api/arena/vote?key=${voteKey}&user={username}&comment={comment}`
  const postUrl = `${origin}/api/arena/vote?key=${voteKey}`
  return (
    <Card title="Battle chat voting">
      <BattleVoteCount state={state} />
      <CopyRow label="Battle vote webhook (keep private)" value={webhookUrl} />
      <CopyRow label="Battle JSON POST URL (keep private)" value={postUrl} />
      <p className="text-xs leading-relaxed text-muted-foreground">
        Separate from the track poll webhook. Add this as its own action in TikFinity or Streamer.bot so chat
        messages of <code className="font-mono">A</code> or <code className="font-mono">B</code> vote in the battle on
        stage, replacing <code className="font-mono">{"{username}"}</code> and{" "}
        <code className="font-mono">{"{comment}"}</code> with the tool&apos;s placeholders. One vote per viewer, a new
        vote switches sides. Votes are rejected when no battle is live.
      </p>
    </Card>
  )
}

type Run = (action: () => Promise<ArenaResult>) => void

function Card({ title, children, className }: { title: string; children: React.ReactNode; className?: string }) {
  return (
    <section className={cn("flex flex-col gap-3 rounded-2xl border border-border bg-card p-4", className)}>
      <h3 className="text-xs font-black uppercase tracking-widest text-muted-foreground">{title}</h3>
      {children}
    </section>
  )
}

function SizePicker({ value, onChange, disabled }: { value: number; onChange: (n: number) => void; disabled?: boolean }) {
  return (
    <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Number of artists">
      {ARENA_SIZES.map((n) => (
        <button
          key={n}
          type="button"
          role="radio"
          aria-checked={value === n}
          disabled={disabled}
          onClick={() => onChange(n)}
          className="min-w-12 rounded-full border border-border px-3 py-1.5 text-sm font-black tabular-nums text-muted-foreground transition-colors hover:text-foreground disabled:opacity-50 aria-checked:border-primary aria-checked:bg-primary aria-checked:text-primary-foreground"
        >
          {n}
        </button>
      ))}
    </div>
  )
}

function CreateTournament({ run, hasPrevious }: { run: Run; hasPrevious: boolean }) {
  const [name, setName] = useState("Arena Battles")
  const [size, setSize] = useState(8)
  return (
    <Card title={hasPrevious ? "Start a new tournament" : "Create a tournament"}>
      <label className="flex flex-col gap-1.5 text-sm font-bold text-foreground">
        Name
        <input className={field} value={name} maxLength={80} onChange={(e) => setName(e.target.value)} />
      </label>
      <div className="flex flex-col gap-1.5">
        <span className="text-sm font-bold text-foreground">How many artists?</span>
        <SizePicker value={size} onChange={setSize} />
        <p className="text-xs leading-relaxed text-muted-foreground">
          {`${size / 2} first-round battles. Needs at least ${minEntrants(size)} artists; empty spots become byes.`}
        </p>
      </div>
      <Button type="button" className="w-fit" onClick={() => run(() => createTournament(name, size))}>
        <Plus aria-hidden="true" />
        Create and open sign-ups
      </Button>
    </Card>
  )
}

function TournamentPanel({ state, run, pending }: { state: State; run: Run; pending: boolean }) {
  const t = state.tournament!
  const [name, setName] = useState(t.name)
  const editable = t.status === "signups"
  const preBattle = t.status === "signups" || t.status === "seeded"

  return (
    <>
      <Card title="Tournament">
        <div className="flex flex-wrap items-center gap-2">
          <span
            className={cn(
              "rounded-full px-3 py-1 text-xs font-black uppercase tracking-wider",
              t.status === "live" ? "bg-destructive text-primary-foreground" : "bg-primary/15 text-primary",
            )}
          >
            {STATUS_LABEL[t.status]}
          </span>
          <span className="text-sm text-muted-foreground tabular-nums">
  {state.entrants.length} / {t.size} artists
  </span>
  <span className="text-sm font-bold text-primary tabular-nums">
  {`Prize pot ${formatUsd(t.potCents)}`}
  </span>
        </div>
        <div className="flex flex-col gap-2 sm:flex-row">
          <input
            className={cn(field, "flex-1")}
            value={name}
            maxLength={80}
            aria-label="Tournament name"
            onChange={(e) => setName(e.target.value)}
          />
          <Button
            type="button"
            variant="outline"
            disabled={name.trim() === t.name || !name.trim()}
            onClick={() => run(() => updateTournament(t.id, { name }))}
          >
            Save name
          </Button>
        </div>
        <div className="flex flex-col gap-1.5">
          <span className="text-sm font-bold text-foreground">Bracket size</span>
          <SizePicker
            value={t.size}
            disabled={!preBattle || pending}
            onChange={(n) => {
              if (t.status === "seeded" && !confirm("Changing the size clears the bracket you built. Continue?")) return
              run(() => updateTournament(t.id, { size: n }))
            }}
          />
        </div>
        <div className="flex flex-wrap gap-2">
          {editable ? (
            <Button type="button" variant={t.signupsOpen ? "outline" : "default"} onClick={() => run(() => setSignupsOpen(t.id, !t.signupsOpen))}>
              {t.signupsOpen ? "Close sign-ups" : "Open sign-ups"}
            </Button>
          ) : null}
          <Button
            type="button"
            variant="outline"
            onClick={() => {
              if (confirm(`Delete "${t.name}" and all its sign-ups and results?`)) run(() => deleteTournament(t.id))
            }}
          >
            <Trash2 aria-hidden="true" />
            Delete tournament
          </Button>
        </div>
        {editable ? (
          <p className="text-xs leading-relaxed text-muted-foreground">
            {t.signupsOpen
              ? "Sign-ups are open on the Arena page. One entry per artist name and per device."
              : "Sign-ups are closed. Artists can't join until you open them."}
          </p>
        ) : null}
      </Card>

      <Entrants state={state} run={run} />
      <BracketControls state={state} run={run} pending={pending} />
    </>
  )
}

function Entrants({ state, run }: { state: State; run: Run }) {
  const t = state.tournament!
  const editable = t.status === "signups"
  const [artist, setArtist] = useState("")
  const [song, setSong] = useState("")
  const [url, setUrl] = useState("")

  return (
    <Card title={`Artists (${state.entrants.length}/${t.size})`}>
      {state.entrants.length === 0 ? (
        <p className="text-sm text-muted-foreground">No sign-ups yet.</p>
      ) : (
        <ol className="flex flex-col divide-y divide-border rounded-xl border border-border">
          {state.entrants.map((e, i) => (
            <li key={e.id} className="flex items-center gap-3 px-3 py-2">
              <span className="w-6 shrink-0 text-center text-sm font-black text-muted-foreground tabular-nums">{i + 1}</span>
              <div className="flex min-w-0 flex-1 flex-col">
                <span className="truncate text-sm font-bold text-foreground">{e.artistName}</span>
                <span className="truncate text-xs text-muted-foreground">
                  {e.songUrl ? (
                    <a href={e.songUrl} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-foreground">
                      {e.songTitle}
                    </a>
                  ) : (
                    e.songTitle
                  )}
                  {e.contact ? ` · ${e.contact}` : ""}
                </span>
                {e.songPath ? (
                  <audio
                    controls
                    preload="none"
                    src={arenaSongUrl(e.songPath)}
                    className="mt-1 h-8 w-full max-w-xs"
                    aria-label={`${e.artistName} – ${e.songTitle}`}
                  />
                ) : null}
                {state.songs
                  .filter((s) => s.entrantId === e.id)
                  .map((s) => (
                    <div key={s.round} className="mt-1 flex min-w-0 flex-col">
                      <span className="truncate text-xs text-muted-foreground">
                        <span className="font-bold text-foreground">{`${roundName(s.round, t.size)}: `}</span>
                        {s.songUrl ? (
                          <a href={s.songUrl} target="_blank" rel="noopener noreferrer" className="underline underline-offset-2 hover:text-foreground">
                            {s.songTitle}
                          </a>
                        ) : (
                          s.songTitle
                        )}
                      </span>
                      {s.songPath ? (
                        <audio
                          controls
                          preload="none"
                          src={arenaSongUrl(s.songPath)}
                          className="mt-1 h-8 w-full max-w-xs"
                          aria-label={`${e.artistName} – ${roundName(s.round, t.size)} – ${s.songTitle}`}
                        />
                      ) : null}
                    </div>
                  ))}
              </div>
              {editable ? (
                <div className="flex shrink-0 items-center gap-1">
                  <Button type="button" size="icon" variant="ghost" disabled={i === 0} onClick={() => run(() => moveEntrant(e.id, "up"))}>
                    <ArrowUp aria-hidden="true" />
                    <span className="sr-only">Move {e.artistName} up</span>
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    disabled={i === state.entrants.length - 1}
                    onClick={() => run(() => moveEntrant(e.id, "down"))}
                  >
                    <ArrowDown aria-hidden="true" />
                    <span className="sr-only">Move {e.artistName} down</span>
                  </Button>
                  <Button
                    type="button"
                    size="icon"
                    variant="ghost"
                    onClick={() => {
                      if (confirm(`Remove ${e.artistName}?`)) run(() => removeEntrant(e.id))
                    }}
                  >
                    <Trash2 aria-hidden="true" />
                    <span className="sr-only">Remove {e.artistName}</span>
                  </Button>
                </div>
              ) : null}
            </li>
          ))}
        </ol>
      )}
      {editable && state.entrants.length < t.size ? (
        <form
          className="flex flex-col gap-2 sm:flex-row"
          onSubmit={(ev) => {
            ev.preventDefault()
            run(async () => {
              const res = await addEntrantAsAdmin(t.id, { artistName: artist, songTitle: song, songUrl: url })
              if (res.ok) {
                setArtist("")
                setSong("")
                setUrl("")
              }
              return res
            })
          }}
        >
          <input className={cn(field, "flex-1")} placeholder="Artist" aria-label="Artist name" value={artist} maxLength={80} onChange={(e) => setArtist(e.target.value)} />
          <input className={cn(field, "flex-1")} placeholder="Song" aria-label="Song title" value={song} maxLength={120} onChange={(e) => setSong(e.target.value)} />
          <input className={cn(field, "flex-1")} placeholder="Link (optional)" aria-label="Song link" type="url" value={url} onChange={(e) => setUrl(e.target.value)} />
          <Button type="submit" variant="outline" disabled={!artist.trim() || !song.trim()}>
            <Plus aria-hidden="true" />
            Add
          </Button>
        </form>
      ) : null}
      {editable ? (
        <p className="text-xs leading-relaxed text-muted-foreground">
          The order here is the seeding: #1 is the top seed. Use the arrows to reorder before building the bracket.
        </p>
      ) : null}
    </Card>
  )
}

const MODES: { id: ArenaSeedMode; label: string; note: string }[] = [
  { id: "seeded", label: "By seed", note: "#1 faces the lowest seed, top seeds meet last." },
  { id: "order", label: "In order", note: "#1 vs #2, #3 vs #4, and so on." },
  { id: "random", label: "Random", note: "Shuffle everyone into random matchups." },
]

function BracketControls({ state, run, pending }: { state: State; run: Run; pending: boolean }) {
  const t = state.tournament!
  const [mode, setMode] = useState<ArenaSeedMode>("seeded")
  const [picked, setPicked] = useState<{ matchId: number; side: ArenaSide } | null>(null)
  const byId = new Map(state.entrants.map((e) => [e.id, e]))
  const rounds = groupRounds(state.matches, t.size)
  const needed = minEntrants(t.size)
  const canBuild = state.entrants.length >= needed && (t.status === "signups" || t.status === "seeded")

  function slotClick(matchId: number, side: ArenaSide) {
    if (t.status !== "seeded") return
    if (!picked) return setPicked({ matchId, side })
    if (picked.matchId === matchId && picked.side === side) return setPicked(null)
    const from = picked
    setPicked(null)
    run(() => swapBracketSlots(from.matchId, from.side, matchId, side))
  }

  return (
    <Card title="Bracket">
      {t.status === "signups" || t.status === "seeded" ? (
        <div className="flex flex-col gap-3">
          <div className="grid gap-2 sm:grid-cols-3" role="radiogroup" aria-label="Seeding">
            {MODES.map((m) => (
              <button
                key={m.id}
                type="button"
                role="radio"
                aria-checked={mode === m.id}
                onClick={() => setMode(m.id)}
                className="flex flex-col gap-1 rounded-xl border border-border p-3 text-left transition-colors aria-checked:border-primary aria-checked:bg-primary/10"
              >
                <span className="flex items-center gap-1.5 text-sm font-bold text-foreground">
                  {m.id === "random" ? <Shuffle className="size-3.5" aria-hidden="true" /> : null}
                  {m.label}
                </span>
                <span className="text-xs leading-relaxed text-muted-foreground">{m.note}</span>
              </button>
            ))}
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              type="button"
              disabled={!canBuild || pending}
              onClick={() => {
                if (t.status === "seeded" && !confirm("Rebuild the bracket? Your current matchups will be replaced.")) return
                run(() => buildBracket(t.id, mode))
              }}
            >
              <Swords aria-hidden="true" />
              {t.status === "seeded" ? "Rebuild bracket" : "Build bracket"}
            </Button>
            {t.status === "seeded" ? (
              <Button type="button" variant="outline" onClick={() => run(() => resetBracket(t.id))}>
                <RotateCcw aria-hidden="true" />
                Back to sign-ups
              </Button>
            ) : null}
          </div>
          {!canBuild && t.status === "signups" ? (
            <p className="text-xs text-muted-foreground">
              {`Need at least ${needed} artists for a ${t.size}-artist bracket (have ${state.entrants.length}).`}
            </p>
          ) : null}
        </div>
      ) : null}

      {state.matches.length > 0 ? (
        <>
          {t.status === "seeded" ? (
            <p className="text-xs leading-relaxed text-muted-foreground">
              Tap any two first-round artists to swap them. Building the bracket closes sign-ups.
            </p>
          ) : null}
          <div className="flex gap-4 overflow-x-auto pb-2">
            {rounds.map((list, i) => (
              <section key={i} className="flex min-w-56 flex-col gap-2" aria-label={roundName(i + 1, t.size)}>
                <h4 className="text-xs font-black uppercase tracking-widest text-muted-foreground">{roundName(i + 1, t.size)}</h4>
                <ol className="flex flex-1 flex-col justify-around gap-3">
                  {list.map((m) => {
                    const live = m.status === "live"
                    const ready = !!m.aId && !!m.bId
                    return (
                      <li
                        key={m.id}
                        className={cn("flex flex-col overflow-hidden rounded-xl border", live ? "border-primary" : "border-border")}
                      >
                        {(["a", "b"] as const).map((side) => {
                          const id = side === "a" ? m.aId : m.bId
                          const e = id ? byId.get(id) : undefined
                          const won = m.winnerId != null && m.winnerId === id
                          const selected = picked?.matchId === m.id && picked.side === side
                          const swappable = t.status === "seeded" && m.round === 1
                          return (
                            <div
                              key={side}
                              className={cn(
                                "flex items-center gap-2 px-3 py-1.5",
                                side === "b" && "border-t border-border",
                                won && "bg-primary/15",
                              )}
                            >
                              <span aria-hidden="true" className={cn("size-2 shrink-0 rounded-full", side === "a" ? "bg-primary" : "bg-accent")} />
                              {swappable ? (
                                <button
                                  type="button"
                                  onClick={() => slotClick(m.id, side)}
                                  aria-pressed={selected}
                                  className="min-w-0 flex-1 truncate rounded text-left text-sm font-bold text-foreground aria-pressed:bg-primary aria-pressed:px-1 aria-pressed:text-primary-foreground"
                                >
                                  {e?.artistName ?? <span className="italic text-muted-foreground">Bye</span>}
                                </button>
                              ) : (
                                <span className={cn("min-w-0 flex-1 truncate text-sm font-bold", e ? "text-foreground" : "italic text-muted-foreground")}>
                                  {e?.artistName ?? (m.status === "done" ? "Bye" : "TBD")}
                                </span>
                              )}
                              {won ? <Crown className="size-3.5 shrink-0 text-jackpot" aria-label="Winner" /> : null}
                              {t.status === "live" && live && e ? (
                                <Button type="button" size="sm" variant="outline" onClick={() => run(() => pickWinner(m.id, side))}>
                                  Wins
                                </Button>
                              ) : null}
                            </div>
                          )
                        })}
                        {t.status === "live" || t.status === "done" ? (
                          <div className="flex gap-1 border-t border-border bg-muted/40 px-2 py-1.5">
                            {m.status === "pending" && ready && t.status === "live" ? (
                              <Button type="button" size="sm" onClick={() => run(() => goLiveMatch(m.id))}>
                                <Zap aria-hidden="true" />
                                Go live
                              </Button>
                            ) : null}
                            {live ? <span className="px-1 text-xs font-black uppercase tracking-wider text-primary">On stage · pick a winner</span> : null}
                          </div>
                        ) : null}
                        {live && t.status === "live" && ready ? (
                          <LiveVotes
                            matchId={m.id}
                            tally={state.tally?.matchId === m.id ? state.tally : null}
                            endsAt={m.voteEndsAt}
                            suddenDeath={m.suddenDeath}
                            serverTime={state.serverTime}
                            onExpire={() => run(async () => ({ ok: true }))}
                            run={run}
                          />
                        ) : null}
                        {(t.status === "live" || t.status === "done") && !live && (m.status === "done" ? ready : !ready) ? (
                          <div className="flex gap-1 border-t border-border bg-muted/40 px-2 py-1.5">
                            {m.status === "done" && ready ? (
                              <Button type="button" size="sm" variant="ghost" onClick={() => run(() => undoWinner(m.id))}>
                                <Undo2 aria-hidden="true" />
                                Undo
                              </Button>
                            ) : null}
                            {m.status === "pending" && !ready ? (
                              <span className="px-1 text-xs text-muted-foreground">Waiting on earlier battles</span>
                            ) : null}
                          </div>
                        ) : null}
                      </li>
                    )
                  })}
                </ol>
              </section>
            ))}
          </div>
        </>
      ) : null}

      {t.status === "seeded" ? (
        <Button type="button" size="lg" className="w-fit" onClick={() => run(() => startBattles(t.id))}>
          <Play aria-hidden="true" />
          Start the battles
        </Button>
      ) : null}

      {t.status === "live" || t.status === "done" ? <ReplayCues id={t.id} run={run} done={t.status === "done"} /> : null}
    </Card>
  )
}

function LiveVotes({
  matchId,
  tally,
  endsAt,
  suddenDeath,
  serverTime,
  onExpire,
  run,
}: {
  matchId: number
  tally: ArenaTally | null
  endsAt: string | null
  suddenDeath: boolean
  serverTime: string
  onExpire: () => void
  run: Run
}) {
  const pct = votePercent(tally)
  const a = tally?.a ?? 0
  const b = tally?.b ?? 0
  const leader: ArenaSide | null = a === b ? null : a > b ? "a" : "b"
  const left = useVoteCountdown(endsAt, serverTime, onExpire)
  const [length, setLength] = useState<number>(60)
  return (
    <div className="flex flex-col gap-2 border-t border-border bg-muted/40 px-3 py-2">
      <div className="flex flex-wrap items-center gap-1">
        <Timer className="size-4 text-primary" aria-hidden="true" />
        {suddenDeath ? (
          <>
            <span className="px-1 text-sm font-black uppercase text-destructive">Sudden death · next vote wins</span>
            <Button type="button" size="sm" variant="ghost" onClick={() => run(() => stopVoteTimer(matchId))}>
              End sudden death
            </Button>
          </>
        ) : left !== null ? (
          <>
            <span className={cn("px-1 text-sm font-black tabular-nums", left <= 10 ? "text-destructive" : "text-foreground")}>
              {left <= 0 ? (leader ? "Time's up · advancing…" : "Tied · starting sudden death…") : `${formatClock(left)} left`}
            </span>
            <Button type="button" size="sm" variant="ghost" onClick={() => run(() => stopVoteTimer(matchId))}>
              Stop timer
            </Button>
          </>
        ) : (
          <>
            <label htmlFor={`vote-timer-${matchId}`} className="sr-only">
              Vote timer length
            </label>
            <select
              id={`vote-timer-${matchId}`}
              value={length}
              onChange={(e) => setLength(Number(e.target.value))}
              className="h-8 rounded-md border border-input bg-background px-2 text-sm text-foreground"
            >
              {VOTE_TIMER_SECONDS.map((s) => (
                <option key={s} value={s}>
                  {formatClock(s)}
                </option>
              ))}
            </select>
            <Button type="button" size="sm" variant="secondary" onClick={() => run(() => startVoteTimer(matchId, length))}>
              Start timer
            </Button>
          </>
        )}
      </div>
      <p className="text-xs text-muted-foreground">
        When the timer ends, the vote leader advances automatically. A tie goes to sudden death: the next vote that
        breaks it wins. You can still pick a winner yourself at any time.
      </p>
      <div className="flex items-center justify-between text-xs font-bold tabular-nums">
        <span className="text-primary">{`A · ${a} (${pct.a}%)`}</span>
        <span className="text-muted-foreground">{`${pct.total} votes`}</span>
        <span className="text-accent">{`B · ${b} (${pct.b}%)`}</span>
      </div>
      <VoteSplit tally={tally} className="h-2" />
      <div className="flex flex-wrap gap-1">
        <Button
          type="button"
          size="sm"
          disabled={!leader}
          onClick={() => {
            if (leader && confirm(`Crown the vote leader (${leader.toUpperCase()}) as the winner?`)) run(() => pickWinner(matchId, leader))
          }}
        >
          <Crown aria-hidden="true" />
          {leader ? "Crown vote leader" : pct.total ? "Tied" : "No votes yet"}
        </Button>
        <Button type="button" size="sm" variant="secondary" onClick={() => run(() => castTestBattleVote("a"))}>
          Test A
        </Button>
        <Button type="button" size="sm" variant="secondary" onClick={() => run(() => castTestBattleVote("b"))}>
          Test B
        </Button>
        <Button
          type="button"
          size="sm"
          variant="ghost"
          disabled={!pct.total}
          onClick={() => {
            if (confirm("Clear every vote for this battle?")) run(() => clearBattleVotes(matchId))
          }}
        >
          <RotateCcw aria-hidden="true" />
          Clear
        </Button>
      </div>
      <p className="text-xs leading-relaxed text-muted-foreground">
        Chat types A or B through the battle vote webhook below. Signed-in visitors can vote on the Arena page.
      </p>
    </div>
  )
}

function ReplayCues({ id, run, done }: { id: number; run: Run; done: boolean }) {
  const cues: { cue: ArenaCue; label: string }[] = [
    { cue: "intro", label: "Intro" },
    { cue: "clash", label: "Clash" },
    { cue: "winner", label: "Winner" },
    ...(done ? [{ cue: "champion" as const, label: "Champion" }] : []),
  ]
  return (
    <div className="flex flex-wrap items-center gap-2">
      <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Replay on stream</span>
      {cues.map((c) => (
        <Button key={c.cue} type="button" size="sm" variant="outline" onClick={() => run(() => replayCue(id, c.cue))}>
          {c.label}
        </Button>
      ))}
    </div>
  )
}

const VIEWS = [
  { id: "full", label: "Full", note: "Matchup while a battle is live, bracket between battles." },
  { id: "matchup", label: "Matchup only", note: "Just the live head-to-head bar and animations." },
  { id: "bracket", label: "Bracket only", note: "The full bracket, always visible." },
] as const

function OverlayLink({ origin }: { origin: string }) {
  const [view, setView] = useState<(typeof VIEWS)[number]["id"]>("full")
  const [copied, setCopied] = useState(false)
  const [sound, setSound] = useState(true)
  const [volume, setVolume] = useState(DEFAULT_VOLUME)
  const params = new URLSearchParams()
  if (view !== "full") params.set("view", view)
  if (!sound) params.set("sound", "off")
  else if (volume !== DEFAULT_VOLUME) params.set("volume", String(volume))
  const query = params.toString()
  const url = `${origin}/overlay/arena${query ? `?${query}` : ""}`
  return (
    <Card title="Stream overlay">
      <div className="flex flex-wrap gap-2" role="radiogroup" aria-label="Overlay layout">
        {VIEWS.map((v) => (
          <button
            key={v.id}
            type="button"
            role="radio"
            aria-checked={view === v.id}
            onClick={() => setView(v.id)}
            className="rounded-full border border-border px-3 py-1 text-xs font-bold uppercase tracking-wider text-muted-foreground transition-colors aria-checked:border-primary aria-checked:text-foreground"
          >
            {v.label}
          </button>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">{VIEWS.find((v) => v.id === view)?.note}</p>
      <label className="flex items-center gap-2 text-xs font-bold uppercase tracking-wider text-muted-foreground">
        <input
          type="checkbox"
          checked={sound}
          onChange={(e) => setSound(e.currentTarget.checked)}
          className="size-4 accent-primary"
        />
        Battle sound effects
      </label>
      {sound && <SoundTester volume={volume} onVolumeChange={setVolume} />}
      <div className="flex flex-col gap-2 sm:flex-row">
        <input readOnly value={url} aria-label="Arena overlay link" onFocus={(e) => e.currentTarget.select()} className={cn(field, "flex-1 font-mono")} />
        <div className="flex gap-2">
          <Button
            type="button"
            onClick={async () => {
              await navigator.clipboard.writeText(url)
              setCopied(true)
              setTimeout(() => setCopied(false), 1500)
            }}
          >
            {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
            {copied ? "Copied" : "Copy"}
          </Button>
          <Button type="button" variant="outline" onClick={() => window.open(url, "_blank", "noopener")}>
            <ExternalLink aria-hidden="true" />
            Open
          </Button>
        </div>
      </div>
      <p className="text-xs leading-relaxed text-muted-foreground">
        Add as a Browser Source at 1920 × 1080. Transparent background, updates about once a second. Starting the
        battles, going live and picking winners play the animations automatically. Turn on &quot;Control audio via
        OBS&quot; on the source to mix the intro, clash, winner and champion sounds. The volume slider above is
        saved into the link.
      </p>
    </Card>
  )
}

const DEFAULT_VOLUME = 80

const TEST_CUES: { cue: ArenaCue; label: string }[] = [
  { cue: "intro", label: "Intro" },
  { cue: "clash", label: "Clash" },
  { cue: "winner", label: "Winner" },
  { cue: "champion", label: "Champion" },
]

function SoundTester({ volume, onVolumeChange }: { volume: number; onVolumeChange: (v: number) => void }) {
  const [playing, setPlaying] = useState<ArenaCue | null>(null)
  const stopCurrent = useRef<(() => void) | null>(null)

  async function play(cue: ArenaCue) {
    stopCurrent.current?.()
    setPlaying(cue)
    const stop = await previewArenaSfx(cue, volume / 100)
    stopCurrent.current?.()
    stopCurrent.current = stop
    setTimeout(() => setPlaying((p) => (p === cue ? null : p)), 1200)
  }

  return (
    <div className="flex flex-col gap-3 rounded-md border border-border p-3">
      <div className="flex items-center gap-3">
        <label htmlFor="arena-volume" className="text-xs font-bold uppercase tracking-wider text-muted-foreground">
          Volume
        </label>
        <input
          id="arena-volume"
          type="range"
          min={0}
          max={100}
          step={5}
          value={volume}
          onChange={(e) => onVolumeChange(Number(e.currentTarget.value))}
          className="flex-1 accent-primary"
        />
        <span className="w-10 text-right font-mono text-xs tabular-nums text-foreground">{volume}%</span>
      </div>
      <div className="flex flex-col gap-2">
        <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">Test cue sounds</span>
        <div className="flex flex-wrap gap-2">
          {TEST_CUES.map(({ cue, label }) => (
            <Button
              key={cue}
              type="button"
              size="sm"
              variant={playing === cue ? "default" : "outline"}
              onClick={() => void play(cue)}
              aria-label={`Play ${label.toLowerCase()} sound`}
            >
              <Volume2 aria-hidden="true" />
              {label}
            </Button>
          ))}
        </div>
        <p className="text-xs text-muted-foreground">
          Plays here in your browser only. Nothing is sent to the stream.
        </p>
      </div>
    </div>
  )
}
