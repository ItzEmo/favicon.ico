import "server-only"

import { sql } from "@/lib/db"
import type { ArenaSide, ArenaTally } from "@/lib/arena-types"

// Chat votes: "A", "b!", "team a", "vote B", "#A". Numbers are left alone so
// they keep going to the 1-10 track poll.
export function parseSide(message: string): ArenaSide | null {
  const match = message
    .trim()
    .toLowerCase()
    .match(/^(?:vote\s+|team\s+|#)?([ab])[!.\s]*$/)
  return match ? (match[1] as ArenaSide) : null
}

// Chat names can't contain ":", so site voters ("site:<userId>") never collide with them.
export function chatVoter(name: string) {
  return name.trim().toLowerCase().replace(/:/g, "").slice(0, 80)
}

export function siteVoter(userId: string) {
  return `site:${userId}`
}

// Votes only land on the battle that is on stage right now, so a vote can't be
// cast for a battle the host hasn't opened or has already decided.
export async function recordBattleVote(
  voter: string,
  side: ArenaSide,
  matchId?: number,
): Promise<{ ok: boolean; error?: string }> {
  if (!voter) return { ok: false, error: "Missing voter" }
  if (side !== "a" && side !== "b") return { ok: false, error: "Vote A or B" }
  const rows = (await sql`
    insert into arena_match_votes (match_id, voter, side)
    select m.id, ${voter}, ${side}
    from arena_tournaments t
    join arena_matches m on m.id = t.live_match_id and m.tournament_id = t.id
    where t.id = (select max(id) from arena_tournaments)
      and t.status = 'live' and m.status = 'live'
      and (m.vote_ends_at is null or m.vote_ends_at > now())
      and (${matchId ?? null}::int is null or m.id = ${matchId ?? null}::int)
    on conflict (match_id, voter) do update set side = excluded.side, updated_at = now()
    returning match_id
  `) as { match_id: number }[]
  return rows.length ? { ok: true } : { ok: false, error: "Voting is closed for this battle." }
}

export async function getMatchTally(matchId: number): Promise<ArenaTally> {
  const rows = (await sql`
    select side, count(*)::int as n from arena_match_votes where match_id = ${matchId} group by side
  `) as { side: string; n: number }[]
  const tally: ArenaTally = { matchId, a: 0, b: 0 }
  for (const r of rows) {
    if (r.side === "a") tally.a = r.n
    else if (r.side === "b") tally.b = r.n
  }
  return tally
}

export async function getVoterSide(matchId: number, voter: string): Promise<ArenaSide | null> {
  const rows = (await sql`
    select side from arena_match_votes where match_id = ${matchId} and voter = ${voter} limit 1
  `) as { side: ArenaSide }[]
  return rows[0]?.side ?? null
}
