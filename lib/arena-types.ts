export type ArenaStatus = "signups" | "seeded" | "live" | "done"
export type ArenaCue = "intro" | "clash" | "winner" | "champion"
export type ArenaSeedMode = "seeded" | "order" | "random"
export type ArenaSide = "a" | "b"

export const ARENA_SIZES = [2, 4, 8, 16, 32, 64] as const

export interface ArenaTournament {
  id: number
  name: string
  size: number
  status: ArenaStatus
  signupsOpen: boolean
  liveMatchId: number | null
  championId: number | null
  cue: ArenaCue | null
  cueAt: string | null
  potCents: number
}

export const ARENA_ENTRY_CENTS = 1500
export const ARENA_POT_PERCENT = 75

export function potFromPaidCents(paidCents: number): number {
  return Math.floor((paidCents * ARENA_POT_PERCENT) / 100)
}

export function formatUsd(cents: number): string {
  return `$${(cents / 100).toFixed(cents % 100 === 0 ? 0 : 2)}`
}

export interface ArenaEntrant {
  id: number
  artistName: string
  songTitle: string
  songUrl: string | null
  seed: number | null
}

export interface ArenaAdminEntrant extends ArenaEntrant {
  contact: string | null
  songPath: string | null
}

export interface ArenaMatch {
  id: number
  round: number
  slot: number
  aId: number | null
  bId: number | null
  winnerId: number | null
  status: "pending" | "live" | "done"
  // When set, voting closes at this time and the vote leader advances automatically.
  voteEndsAt: string | null
  // The timer ran out on a tie: the next vote that breaks it wins.
  suddenDeath: boolean
}

export const VOTE_TIMER_SECONDS = [30, 60, 90, 120, 180, 300] as const

export function formatClock(seconds: number) {
  const s = Math.max(0, Math.ceil(seconds))
  return `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}`
}

export interface ArenaTally {
  matchId: number
  a: number
  b: number
}

// Songs for rounds 2 and up. Round 1 is the song on the entrant itself.
export interface ArenaRoundSong {
  entrantId: number
  round: number
  songTitle: string
  songUrl: string | null
  songPath?: string | null
}

export function songForRound<E extends ArenaEntrant>(
  entrant: E | undefined,
  round: number,
  songs: ArenaRoundSong[] | undefined,
): E | undefined {
  if (!entrant || round <= 1) return entrant
  const s = songs?.find((x) => x.entrantId === entrant.id && x.round === round)
  return s ? { ...entrant, songTitle: s.songTitle, songUrl: s.songUrl } : entrant
}

// A song is locked once the artist's previous battle is over (round 1 locks
// when the battles start), or once its own battle is on stage.
export function isSongRoundLocked(
  status: ArenaStatus,
  matches: ArenaMatch[],
  entrantId: number,
  round: number,
): boolean {
  if (status === "done") return true
  const mine = (r: number) => matches.find((m) => m.round === r && (m.aId === entrantId || m.bId === entrantId))
  const own = mine(round)
  if (own && own.status !== "pending") return true
  if (round <= 1) return status === "live"
  const prev = mine(round - 1)
  const prevWasBattle = prev && prev.aId != null && prev.bId != null
  if (prevWasBattle) return prev.status === "done"
  return isSongRoundLocked(status, matches, entrantId, round - 1)
}

export interface ArenaState<E extends ArenaEntrant = ArenaEntrant> {
  tournament: ArenaTournament | null
  entrants: E[]
  matches: ArenaMatch[]
  songs: ArenaRoundSong[]
  // Crowd votes for the battle that is on stage, if any.
  tally: ArenaTally | null
  serverTime: string
}

export function votePercent(tally: ArenaTally | null | undefined) {
  const total = (tally?.a ?? 0) + (tally?.b ?? 0)
  const a = total ? Math.round(((tally?.a ?? 0) / total) * 100) : 50
  return { total, a, b: 100 - a }
}

export interface ArenaResult {
  ok: boolean
  error?: string
}

export function totalRounds(size: number) {
  return Math.round(Math.log2(size))
}

export function roundName(round: number, size: number) {
  const left = size / 2 ** (round - 1)
  if (left === 2) return "Final"
  if (left === 4) return "Semifinals"
  if (left === 8) return "Quarterfinals"
  return `Round of ${left}`
}

// Fewer than half-plus-one would leave a first-round matchup with nobody in it.
export function minEntrants(size: number) {
  return size === 2 ? 2 : size / 2 + 1
}

export function fitSize(count: number) {
  return ARENA_SIZES.find((s) => s >= count && count >= minEntrants(s)) ?? ARENA_SIZES[ARENA_SIZES.length - 1]
}

export function groupRounds(matches: ArenaMatch[], size: number) {
  return Array.from({ length: totalRounds(size) }, (_, i) =>
    matches.filter((m) => m.round === i + 1).sort((x, y) => x.slot - y.slot),
  )
}
