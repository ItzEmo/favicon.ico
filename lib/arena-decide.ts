import "server-only"

import type { PoolClient } from "pg"
import { pool, sql } from "@/lib/db"
import { getMatchTally, recordBattleVote } from "@/lib/arena-votes"
import { totalRounds, type ArenaResult, type ArenaSide } from "@/lib/arena-types"

// Caller must hold the tournament row lock and pass the match joined with t.size.
export async function decideMatch(c: PoolClient, m: Record<string, unknown>, side: ArenaSide): Promise<ArenaResult> {
  const winner = side === "a" ? m.a_entrant_id : m.b_entrant_id
  if (!winner || !m.a_entrant_id || !m.b_entrant_id) return { ok: false, error: "Both artists need to be set." }

  await c.query("UPDATE arena_matches SET winner_entrant_id = $1, status = 'done', sudden_death = false WHERE id = $2", [
    winner,
    m.id,
  ])
  if (Number(m.round) === totalRounds(Number(m.size))) {
    await c.query(
      `UPDATE arena_tournaments SET status = 'done', champion_entrant_id = $1, live_match_id = NULL,
         cue = 'champion', cue_at = now() WHERE id = $2`,
      [winner, m.tournament_id],
    )
  } else {
    const col = Number(m.slot) % 2 === 0 ? "a_entrant_id" : "b_entrant_id"
    await c.query(`UPDATE arena_matches SET ${col} = $1 WHERE tournament_id = $2 AND round = $3 AND slot = $4`, [
      winner,
      m.tournament_id,
      Number(m.round) + 1,
      Math.floor(Number(m.slot) / 2),
    ])
    await c.query("UPDATE arena_tournaments SET cue = 'winner', cue_at = now() WHERE id = $1", [m.tournament_id])
  }
  return { ok: true }
}

// Settles and records in one step, so the vote that breaks a sudden-death tie
// wins on the spot, and a vote cast just after a tied buzzer still counts.
export async function castBattleVote(voter: string, side: ArenaSide, matchId?: number): Promise<ArenaResult> {
  await settleExpiredBattle()
  const res = await recordBattleVote(voter, side, matchId)
  if (res.ok) await settleExpiredBattle()
  return res
}

// Runs whenever arena state is read or a vote lands, so the vote leader
// advances as soon as anything notices the timer ran out. No cron needed.
// A tie at the buzzer goes to sudden death: voting stays open with no clock,
// and the first vote that puts either side ahead wins.
export async function settleExpiredBattle(): Promise<void> {
  const due = (await sql`
    SELECT m.id, m.sudden_death FROM arena_tournaments t
    JOIN arena_matches m ON m.id = t.live_match_id AND m.tournament_id = t.id
    WHERE t.id = (SELECT max(id) FROM arena_tournaments)
      AND t.status = 'live' AND m.status = 'live'
      AND (m.sudden_death OR (m.vote_ends_at IS NOT NULL AND m.vote_ends_at <= now()))
  `) as { id: number; sudden_death: boolean }[]
  if (!due.length) return

  const tally = await getMatchTally(Number(due[0].id))
  if (tally.a === tally.b) {
    if (!due[0].sudden_death) {
      await sql`
        UPDATE arena_matches SET sudden_death = true, vote_ends_at = NULL
        WHERE id = ${due[0].id} AND status = 'live' AND vote_ends_at <= now()`
    }
    return
  }

  const client = await pool.connect()
  try {
    await client.query("BEGIN")
    const { rows } = await client.query(
      `SELECT m.*, t.size, t.status AS t_status FROM arena_matches m
       JOIN arena_tournaments t ON t.id = m.tournament_id
       WHERE m.id = $1 AND t.live_match_id = m.id FOR UPDATE OF t`,
      [due[0].id],
    )
    const m = rows[0]
    // Re-check under the lock: the host may have picked a winner or reset the timer meanwhile.
    const expired = m?.vote_ends_at && new Date(m.vote_ends_at) <= new Date()
    if (!m || m.t_status !== "live" || m.status !== "live" || !(m.sudden_death || expired)) {
      await client.query("ROLLBACK")
      return
    }
    const final = await getMatchTally(Number(m.id))
    if (final.a === final.b) {
      await client.query("ROLLBACK")
      return
    }
    const res = await decideMatch(client, m, final.a > final.b ? "a" : "b")
    await client.query(res.ok ? "COMMIT" : "ROLLBACK")
  } catch (err) {
    await client.query("ROLLBACK")
    console.error("[arena] auto-advance failed", err)
  } finally {
    client.release()
  }
}
