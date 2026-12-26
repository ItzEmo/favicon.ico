import { Crown } from "lucide-react"
import { cn } from "@/lib/utils"
import { groupRounds, roundName, type ArenaEntrant, type ArenaMatch } from "@/lib/arena-types"

interface Props {
  size: number
  matches: ArenaMatch[]
  entrants: ArenaEntrant[]
  liveMatchId?: number | null
  championId?: number | null
  fromRound?: number
  compact?: boolean
  className?: string
}

export function ArenaBracket({
  size,
  matches,
  entrants,
  liveMatchId,
  championId,
  fromRound = 1,
  compact,
  className,
}: Props) {
  const byId = new Map(entrants.map((e) => [e.id, e]))
  const rounds = groupRounds(matches, size)
    .map((list, i) => ({ round: i + 1, list }))
    .filter((r) => r.round >= fromRound)
  const champion = championId ? byId.get(championId) : undefined

  return (
    <div className={cn("flex items-stretch gap-3 overflow-x-auto", compact ? "gap-2" : "gap-4", className)}>
      {rounds.map(({ round, list }) => (
        <section key={round} aria-label={roundName(round, size)} className="flex min-w-0 flex-1 flex-col gap-2">
          <h3
            className={cn(
              "whitespace-nowrap font-black uppercase tracking-widest text-muted-foreground",
              compact ? "text-[10px]" : "text-xs",
            )}
          >
            {roundName(round, size)}
          </h3>
          <ol className={cn("flex flex-1 flex-col justify-around", compact ? "gap-1.5" : "gap-3")}>
            {list.map((m) => (
              <li
                key={m.id}
                className={cn(
                  "flex flex-col overflow-hidden rounded-lg border bg-card/85 backdrop-blur-md",
                  m.id === liveMatchId && m.status === "live"
                    ? "arena-live-pulse border-primary"
                    : "border-foreground/10",
                )}
              >
                {(["a", "b"] as const).map((side) => {
                  const id = side === "a" ? m.aId : m.bId
                  const e = id ? byId.get(id) : undefined
                  const won = m.winnerId != null && m.winnerId === id
                  const lost = m.winnerId != null && id != null && m.winnerId !== id
                  const bye = !e && m.status === "done"
                  return (
                    <div
                      key={side}
                      className={cn(
                        "flex min-w-0 items-center gap-2",
                        compact ? "px-2 py-1" : "px-3 py-1.5",
                        side === "b" && "border-t border-foreground/10",
                        won && "bg-primary/20",
                      )}
                    >
                      <span
                        aria-hidden="true"
                        className={cn("size-1.5 shrink-0 rounded-full", side === "a" ? "bg-primary" : "bg-accent")}
                      />
                      <span
                        className={cn(
                          "min-w-0 flex-1 truncate font-bold",
                          compact ? "text-xs" : "text-sm",
                          lost ? "text-muted-foreground line-through decoration-foreground/30" : "text-foreground",
                          !e && "font-medium italic text-muted-foreground",
                        )}
                      >
                        {e ? e.artistName : bye ? "Bye" : "TBD"}
                      </span>
                      {won ? <span className="sr-only">Winner</span> : null}
                    </div>
                  )
                })}
              </li>
            ))}
          </ol>
        </section>
      ))}
      <section aria-label="Champion" className="flex min-w-28 flex-col gap-2">
        <h3
          className={cn(
            "whitespace-nowrap font-black uppercase tracking-widest text-jackpot",
            compact ? "text-[10px]" : "text-xs",
          )}
        >
          Champion
        </h3>
        <div className="flex flex-1 items-center">
          <div
            className={cn(
              "flex w-full items-center gap-2 rounded-lg border-2 bg-card/85 backdrop-blur-md",
              compact ? "px-2 py-1.5" : "px-3 py-2",
              champion ? "arena-win-glow border-jackpot" : "border-dashed border-foreground/15",
            )}
          >
            <Crown className={cn("size-4 shrink-0", champion ? "text-jackpot" : "text-muted-foreground")} aria-hidden="true" />
            <span className={cn("truncate font-black", compact ? "text-xs" : "text-sm", !champion && "text-muted-foreground")}>
              {champion?.artistName ?? "?"}
            </span>
          </div>
        </div>
      </section>
    </div>
  )
}
