import type { CSSProperties } from "react"
import { Crown, Swords } from "lucide-react"
import { cn } from "@/lib/utils"
import type { ArenaCue, ArenaEntrant } from "@/lib/arena-types"

export const CUE_DURATION: Record<ArenaCue, number> = {
  intro: 5200,
  clash: 4200,
  winner: 4600,
  champion: 9000,
}

const HIT = "0.77s"
const SPARKS = Array.from({ length: 14 }, (_, i) => ({
  a: `${(360 / 14) * i + (i % 2 ? 9 : 0)}deg`,
  len: `${28 + ((i * 37) % 24)}vmin`,
}))

function Stage({ cue, children, dim = true }: { cue: ArenaCue; children: React.ReactNode; dim?: boolean }) {
  return (
    <div
      aria-hidden="true"
      className={cn("arena-stage pointer-events-none fixed inset-0 z-50 overflow-hidden", dim && "arena-dim")}
      style={{ "--arena-dur": `${CUE_DURATION[cue]}ms` } as CSSProperties}
    >
      {children}
    </div>
  )
}

function Impact() {
  return (
    <>
      <div className="arena-flash absolute inset-0 bg-foreground" style={{ "--arena-hit": HIT } as CSSProperties} />
      <div className="absolute left-1/2 top-1/2 size-0">
        <div
          className="arena-ring absolute -left-16 -top-16 size-32 rounded-full border-foreground"
          style={{ "--arena-hit": HIT } as CSSProperties}
        />
        <div
          className="arena-ring arena-ring--late absolute -left-16 -top-16 size-32 rounded-full border-accent"
          style={{ "--arena-hit": HIT } as CSSProperties}
        />
        {SPARKS.map((s, i) => (
          <span
            key={i}
            className={cn("arena-spark absolute left-0 top-0 h-1 w-24 origin-left rounded-full", i % 2 ? "bg-accent" : "bg-foreground")}
            style={{ "--a": s.a, "--len": s.len, "--arena-hit": HIT } as CSSProperties}
          />
        ))}
      </div>
    </>
  )
}

function FighterCard({ entrant, side }: { entrant: ArenaEntrant | undefined; side: "a" | "b" }) {
  return (
    <div
      className={cn(
        "flex w-[min(38vw,34rem)] flex-col gap-2 rounded-3xl border-4 bg-card/95 px-8 py-7 shadow-2xl",
        side === "a" ? "items-end border-primary text-right shadow-primary/50" : "items-start border-accent text-left shadow-accent/50",
      )}
    >
      <span
        className={cn(
          "rounded-full px-3 py-1 text-xs font-black uppercase tracking-[0.3em]",
          side === "a" ? "bg-primary text-primary-foreground" : "bg-accent text-accent-foreground",
        )}
      >
        {entrant?.seed ? `Seed ${entrant.seed}` : "Challenger"}
      </span>
      <span className="max-w-full truncate text-[clamp(2rem,4.5vw,4.5rem)] font-black uppercase leading-none text-foreground">
        {entrant?.artistName ?? "TBD"}
      </span>
      <span className="max-w-full truncate text-lg font-bold text-muted-foreground">{entrant?.songTitle}</span>
    </div>
  )
}

export function IntroScene({ name, count }: { name: string; count: number }) {
  return (
    <Stage cue="intro">
      <div className="arena-shake absolute inset-0" style={{ "--arena-hit": "0.55s" } as CSSProperties}>
        <div className="arena-slash absolute left-[-10%] top-[30%] h-[18%] w-[120%] bg-primary" />
        <div className="arena-slash arena-slash--b absolute left-[-10%] top-[52%] h-[14%] w-[120%] bg-accent" />
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 text-center">
          <Swords className="arena-slam size-20 text-foreground" style={{ "--d": "0.35s" } as CSSProperties} />
          <span
            className="arena-slam text-[clamp(4rem,13vw,12rem)] font-black uppercase italic leading-[0.85] tracking-tight text-foreground drop-shadow-2xl"
            style={{ "--d": "0.5s" } as CSSProperties}
          >
            Arena
          </span>
          <span
            className="arena-slam text-[clamp(2.5rem,7vw,6.5rem)] font-black uppercase italic leading-none tracking-[0.2em] text-foreground"
            style={{ "--d": "0.75s" } as CSSProperties}
          >
            Battles
          </span>
          <span className="arena-rise mt-6 text-2xl font-black uppercase tracking-[0.3em] text-foreground" style={{ "--d": "1.4s" } as CSSProperties}>
            {name}
          </span>
          <span
            className="arena-rise rounded-full bg-foreground px-5 py-2 text-sm font-black uppercase tracking-widest text-background"
            style={{ "--d": "1.7s" } as CSSProperties}
          >
            {count} artists · Let the battles begin
          </span>
        </div>
      </div>
    </Stage>
  )
}

export function ClashScene({ a, b, label }: { a?: ArenaEntrant; b?: ArenaEntrant; label: string }) {
  return (
    <Stage cue="clash">
      <div className="arena-shake absolute inset-0" style={{ "--arena-hit": HIT } as CSSProperties}>
        <div className="absolute inset-x-0 top-[12%] flex justify-center">
          <span className="arena-rise rounded-full bg-foreground px-5 py-2 text-sm font-black uppercase tracking-[0.3em] text-background">
            {label}
          </span>
        </div>
        <div className="absolute inset-0 flex items-center justify-center gap-[6vw]">
          <div className="arena-rush-l">
            <FighterCard entrant={a} side="a" />
          </div>
          <div className="arena-rush-r">
            <FighterCard entrant={b} side="b" />
          </div>
        </div>
        <div className="absolute inset-0 flex items-center justify-center">
          <span className="arena-vs flex size-36 items-center justify-center rounded-full border-4 border-background bg-foreground text-6xl font-black italic text-background shadow-2xl">
            VS
          </span>
        </div>
        <Impact />
      </div>
    </Stage>
  )
}

export function WinnerScene({ winner, loser, label }: { winner?: ArenaEntrant; loser?: ArenaEntrant; label: string }) {
  return (
    <Stage cue="winner">
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-6">
        <span className="arena-rise text-sm font-black uppercase tracking-[0.3em] text-muted-foreground">{label}</span>
        <div className="flex items-center gap-8">
          {loser ? (
            <div className="arena-ko rounded-2xl border-2 border-foreground/20 bg-card/90 px-6 py-4">
              <span className="text-2xl font-black uppercase text-muted-foreground">{loser.artistName}</span>
            </div>
          ) : null}
          <div className="arena-slam arena-win-glow flex flex-col items-center gap-1 rounded-3xl border-4 border-jackpot bg-card/95 px-10 py-7">
            <span className="text-[clamp(2.5rem,6vw,5.5rem)] font-black uppercase leading-none text-foreground">
              {winner?.artistName}
            </span>
            <span className="text-lg font-bold text-muted-foreground">{winner?.songTitle}</span>
          </div>
        </div>
        <span
          className="arena-slam -rotate-3 rounded-lg bg-jackpot px-6 py-2 text-3xl font-black uppercase italic tracking-widest text-jackpot-foreground"
          style={{ "--d": "0.4s" } as CSSProperties}
        >
          Advances
        </span>
      </div>
    </Stage>
  )
}

const CONFETTI = Array.from({ length: 36 }, (_, i) => ({
  left: `${(i * 53) % 100}%`,
  x: `${((i * 29) % 30) - 15}vw`,
  t: `${2.6 + ((i * 7) % 20) / 10}s`,
  d: `${0.4 + ((i * 13) % 30) / 10}s`,
  tone: i % 3,
}))

export function ChampionScene({ champion, name }: { champion?: ArenaEntrant; name: string }) {
  return (
    <Stage cue="champion">
      <div className="arena-rays absolute left-1/2 top-1/2 size-[160vmax] -translate-x-1/2 -translate-y-1/2" />
      {CONFETTI.map((c, i) => (
        <span
          key={i}
          className={cn(
            "arena-confetti absolute top-0 h-4 w-2 rounded-sm",
            c.tone === 0 ? "bg-jackpot" : c.tone === 1 ? "bg-primary" : "bg-accent",
          )}
          style={{ left: c.left, "--x": c.x, "--t": c.t, "--d": c.d } as CSSProperties}
        />
      ))}
      <div className="absolute inset-0 flex flex-col items-center justify-center gap-4 text-center">
        <Crown className="arena-slam size-24 text-jackpot" style={{ "--d": "0.2s" } as CSSProperties} />
        <span className="arena-rise text-lg font-black uppercase tracking-[0.4em] text-foreground" style={{ "--d": "0.5s" } as CSSProperties}>
          {name} champion
        </span>
        <span
          className="arena-slam text-[clamp(3.5rem,10vw,9rem)] font-black uppercase italic leading-none text-foreground"
          style={{ "--d": "0.7s" } as CSSProperties}
        >
          {champion?.artistName}
        </span>
        <span className="arena-rise text-2xl font-bold text-muted-foreground" style={{ "--d": "1.1s" } as CSSProperties}>
          {champion?.songTitle}
        </span>
      </div>
    </Stage>
  )
}
