"use client"

import { useEffect, useRef, useState, useSyncExternalStore, type CSSProperties } from "react"
import useSWR from "swr"
import { Swords, Timer, VolumeX, Zap } from "lucide-react"
import { cn } from "@/lib/utils"
import {
  formatClock,
  roundName,
  songForRound,
  totalRounds,
  votePercent,
  type ArenaCue,
  type ArenaState,
  type ArenaTally,
} from "@/lib/arena-types"
import { useSuddenDeathSting, useVoteCountdown } from "@/components/battle-vote"
import { ArenaBracket } from "@/components/arena-bracket"
import { CUE_DURATION, ChampionScene, ClashScene, IntroScene, WinnerScene } from "@/components/arena-scenes"
import {
  SILENT,
  getArenaAudioState,
  playArenaSfx,
  primeArenaAudio,
  subscribeArenaAudio,
  type ArenaAudioState,
} from "@/lib/arena-sfx"

const CUE_LABEL: Record<ArenaCue, string> = { intro: "Intro", clash: "Clash", winner: "Winner", champion: "Champion" }

export type OverlayView = "full" | "matchup" | "bracket"

const fetcher = (url: string) => fetch(url, { cache: "no-store" }).then((r) => r.json())

// A cue already older than this when the overlay first loads is treated as
// history, so reloading the browser source mid-show doesn't replay it.
const FRESH_ON_LOAD_MS = 3000

export function ArenaOverlay({
  view,
  volume = 0.8,
  indicator = true,
}: {
  view: OverlayView
  volume?: number
  indicator?: boolean
}) {
  const { data } = useSWR<ArenaState>("/api/arena", fetcher, { refreshInterval: 1200 })
  const [playing, setPlaying] = useState<{ cue: ArenaCue; key: string; ms: number } | null>(null)
  const [sounding, setSounding] = useState<string | null>(null)
  const audioState = useSyncExternalStore<ArenaAudioState>(subscribeArenaAudio, getArenaAudioState, () => "unsupported")
  const seenKey = useRef<string | null | undefined>(undefined)

  const t = data?.tournament
  const cueKey = t?.cue && t.cueAt ? `${t.id}:${t.cue}:${t.cueAt}` : null

  useEffect(() => {
    if (!data?.tournament) return
    const { cue, cueAt } = data.tournament
    const first = seenKey.current === undefined
    if (cueKey === seenKey.current) return
    seenKey.current = cueKey
    if (!cueKey || !cue || !cueAt) return
    const age = Math.max(0, Date.parse(data.serverTime) - Date.parse(cueAt))
    if (age > (first ? FRESH_ON_LOAD_MS : CUE_DURATION[cue])) return
    setPlaying({ cue, key: cueKey, ms: CUE_DURATION[cue] - (first ? age : 0) })
  }, [cueKey, data])

  useEffect(() => {
    if (!playing) return
    const timer = setTimeout(() => setPlaying(null), playing.ms)
    return () => clearTimeout(timer)
  }, [playing])

  // Skip the sound when the overlay joins a cue partway through, since it would
  // start from the top while the animation is already mid-way.
  const sfxKey = playing && playing.ms >= CUE_DURATION[playing.cue] - 250 ? playing.key : null
  const sfxCue = playing?.cue
  useEffect(() => {
    if (!sfxKey || !sfxCue) return
    const stop = playArenaSfx(sfxCue, volume)
    if (stop === SILENT) return
    setSounding(CUE_LABEL[sfxCue])
    return () => {
      stop()
      setSounding(null)
    }
  }, [sfxKey, sfxCue, volume])

  // OBS browser sources may autoplay audio; a normal browser tab only unlocks
  // audio after a click or key press on the page.
  useEffect(() => {
    if (volume <= 0) return
    const unlock = () => primeArenaAudio()
    window.addEventListener("pointerdown", unlock)
    window.addEventListener("keydown", unlock)
    return () => {
      window.removeEventListener("pointerdown", unlock)
      window.removeEventListener("keydown", unlock)
    }
  }, [volume])

  const liveMatch = t?.liveMatchId ? data?.matches.find((m) => m.id === t.liveMatchId) : undefined
  const stinging = useSuddenDeathSting(
    liveMatch?.id,
    liveMatch?.status === "live" && liveMatch.suddenDeath,
    volume,
  )

  if (!data || !t) return null

  const byId = new Map(data.entrants.map((e) => [e.id, e]))
  const focus = data.matches.find((m) => m.id === t.liveMatchId)
  const focusRound = focus?.round ?? 1
  const a = songForRound(focus?.aId ? byId.get(focus.aId) : undefined, focusRound, data.songs)
  const b = songForRound(focus?.bId ? byId.get(focus.bId) : undefined, focusRound, data.songs)
  const label = focus ? roundName(focus.round, t.size) : ""
  const winner = focus?.winnerId ? (focus.winnerId === focus.aId ? a : b) : undefined
  const loser = focus?.winnerId ? (focus.winnerId === focus.aId ? b : a) : undefined
  const champion = songForRound(t.championId ? byId.get(t.championId) : undefined, totalRounds(t.size), data.songs)

  const scene = playing?.cue
  const showMatchup =
    view !== "bracket" && focus?.status === "live" && scene !== "clash" && scene !== "intro" && t.status === "live"
  const showBracket =
    view === "bracket" || (view === "full" && !showMatchup && !scene && t.status !== "signups" && data.matches.length > 0)

  const openRound = data.matches.filter((m) => m.status !== "done").reduce((r, m) => Math.min(r, m.round), Infinity)
  const fromRound = t.size >= 32 && Number.isFinite(openRound) ? openRound : 1

  return (
    <>
      {showBracket ? (
        <div className="arena-rise fixed inset-x-8 bottom-8 flex flex-col gap-3 bg-transparent">
          <div className="flex items-center gap-2">
            <Swords className="size-4 text-primary" aria-hidden="true" />
            <span className="text-sm font-black uppercase tracking-[0.3em] text-foreground">{t.name}</span>
          </div>
          <ArenaBracket
            compact
            size={t.size}
            matches={data.matches}
            entrants={data.entrants}
            liveMatchId={t.liveMatchId}
            championId={t.championId}
            fromRound={fromRound}
          />
        </div>
      ) : null}

      {showMatchup ? (
        <MatchupBar
          a={a}
          b={b}
          label={label}
          name={t.name}
          tally={data.tally?.matchId === focus?.id ? data.tally : null}
          endsAt={focus?.status === "live" ? focus.voteEndsAt : null}
          suddenDeath={focus?.status === "live" && focus.suddenDeath}
          serverTime={data.serverTime}
        />
      ) : null}

      {scene === "intro" ? <IntroScene key={playing?.key} name={t.name} count={data.entrants.length} /> : null}
      {scene === "clash" ? <ClashScene key={playing?.key} a={a} b={b} label={`${t.name} · ${label}`} /> : null}
      {scene === "winner" ? <WinnerScene key={playing?.key} winner={winner} loser={loser} label={label} /> : null}
      {scene === "champion" ? <ChampionScene key={playing?.key} champion={champion} name={t.name} /> : null}

      {indicator && volume > 0 ? (
        <SoundIndicator label={sounding ?? (stinging ? "Sudden death" : null)} state={audioState} />
      ) : null}
    </>
  )
}

function SoundIndicator({ label, state }: { label: string | null; state: ArenaAudioState }) {
  const blocked = state !== "running" && state !== "unsupported" && state !== "closed"
  return (
    <div role="status" aria-live="polite" className="fixed right-6 top-6">
      {blocked ? (
        <button
          type="button"
          onClick={primeArenaAudio}
          className="flex items-center gap-2 rounded-full border-2 border-destructive/60 bg-background/85 px-4 py-2 text-xs font-black uppercase tracking-[0.2em] text-foreground shadow-lg backdrop-blur-md"
        >
          <VolumeX className="size-4 text-destructive" aria-hidden="true" />
          Sound blocked · click to enable
        </button>
      ) : label ? (
        <div className="arena-sfx-pill flex items-center gap-2 rounded-full border-2 border-primary/50 bg-background/85 px-4 py-2 shadow-lg shadow-primary/30 backdrop-blur-md">
          <span className="flex h-4 items-end gap-0.5" aria-hidden="true">
            {[0, 0.18, 0.36, 0.09].map((delay) => (
              <span
                key={delay}
                className="arena-sfx-bar w-1 rounded-full bg-primary"
                style={{ animationDelay: `${delay}s` }}
              />
            ))}
          </span>
          <span className="text-xs font-black uppercase tracking-[0.2em] text-foreground">
            <span className="sr-only">Playing sound: </span>
            {label}
          </span>
        </div>
      ) : null}
    </div>
  )
}

function MatchupBar({
  a,
  b,
  label,
  name,
  tally,
  endsAt,
  suddenDeath,
  serverTime,
}: {
  a?: { artistName: string; songTitle: string }
  b?: { artistName: string; songTitle: string }
  label: string
  name: string
  tally: ArenaTally | null
  endsAt: string | null
  suddenDeath: boolean
  serverTime: string
}) {
  const pct = votePercent(tally)
  const left = useVoteCountdown(endsAt, serverTime)
  return (
    <div className="fixed inset-x-0 bottom-8 flex flex-col items-center gap-2 px-8">
      <span
        className="arena-drop flex items-center gap-2 rounded-full bg-foreground px-4 py-1 text-xs font-black uppercase tracking-[0.3em] text-background"
        style={{ "--d": "0.25s" } as CSSProperties}
      >
        <span className="overlay-live size-2 rounded-full bg-destructive" aria-hidden="true" />
        {name} · {label}
      </span>
      <div className="arena-drop flex w-full max-w-5xl items-stretch overflow-hidden rounded-2xl shadow-2xl shadow-primary/30">
        <div className="flex min-w-0 flex-1 flex-col items-end justify-center bg-primary px-6 py-3 text-right">
          <span className="max-w-full truncate text-3xl font-black uppercase leading-tight text-primary-foreground">
            {a?.artistName ?? "TBD"}
          </span>
          <span className="max-w-full truncate text-sm font-bold text-primary-foreground/80">{a?.songTitle}</span>
        </div>
        <div className="flex items-center justify-center bg-foreground px-5">
          <span className="text-3xl font-black italic text-background">VS</span>
        </div>
        <div className="flex min-w-0 flex-1 flex-col items-start justify-center bg-accent px-6 py-3">
          <span className="max-w-full truncate text-3xl font-black uppercase leading-tight text-accent-foreground">
            {b?.artistName ?? "TBD"}
          </span>
          <span className="max-w-full truncate text-sm font-bold text-accent-foreground/80">{b?.songTitle}</span>
        </div>
      </div>
      <div
        className="arena-drop flex w-full max-w-5xl items-center gap-3 rounded-full bg-background/85 px-4 py-2 shadow-xl backdrop-blur-md"
        style={{ "--d": "0.4s" } as CSSProperties}
      >
        <span className="w-12 text-right text-lg font-black text-primary tabular-nums">{pct.a}%</span>
        <div className="flex h-3 flex-1 overflow-hidden rounded-full bg-foreground/15">
          <div className="h-full bg-primary transition-[width] duration-700 ease-out" style={{ width: `${pct.a}%` }} />
          <div className="h-full bg-accent transition-[width] duration-700 ease-out" style={{ width: `${pct.b}%` }} />
        </div>
        <span className="w-12 text-lg font-black text-accent tabular-nums">{pct.b}%</span>
        <span className="whitespace-nowrap text-xs font-black uppercase tracking-[0.2em] text-foreground">
          Type A or B · <span className="tabular-nums">{pct.total}</span> {pct.total === 1 ? "vote" : "votes"}
        </span>
        {suddenDeath ? (
          <span className="overlay-live flex items-center gap-1 whitespace-nowrap rounded-full bg-destructive px-3 py-0.5 text-lg font-black uppercase text-primary-foreground">
            <Zap className="size-4" aria-hidden="true" />
            Sudden death
          </span>
        ) : left !== null ? (
          <span
            className={cn(
              "flex items-center gap-1 rounded-full px-3 py-0.5 text-lg font-black tabular-nums",
              left <= 0 ? "bg-foreground text-background" : left <= 10 ? "bg-destructive text-primary-foreground" : "bg-primary text-primary-foreground",
            )}
          >
            <Timer className="size-4" aria-hidden="true" />
            {left <= 0 ? "TIME" : formatClock(left)}
          </span>
        ) : null}
      </div>
    </div>
  )
}
