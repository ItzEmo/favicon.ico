import "server-only"

import type { PoolClient } from "pg"
import { pool, sql } from "@/lib/db"
import { getMatchTally } from "@/lib/arena-votes"
import { totalRounds, type ArenaResult, type ArenaSide } from "@/lib/arena-types"

// Caller must hold the tournament row lock and pass the match joined with t.size.
export async function decideMatch(c: PoolClient, m: Record<string, unknown>, side: ArenaSide): Promise<ArenaResult> {
  const winner = side === "a" ? m.a_entrant_id : m.b_entrant_id
  if (!winner || !m.a_entrant_id || !m.b_entrant_id) return { ok: false, error: "Both artists need to be set." }

  await c.query("UPDATE arena_matches SET winner_entrant_id = $1, status = 'done' WHERE id = $2", [winner, m.id])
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

// Runs whenever arena state is read, so the vote leader advances as soon as any
// page, overlay, or admin poll notices the timer ran out. No cron needed.
// Ties are left for the host to break.
export async function settleExpiredBattle(): Promise<void> {
  const due = (await sql`
    SELECT m.id FROM arena_tournaments t
    JOIN arena_matches m ON m.id = t.live_match_id AND m.tournament_id = t.id
    WHERE t.id = (SELECT max(id) FROM arena_tournaments)
      AND t.status = 'live' AND m.status = 'live'
      AND m.vote_ends_at IS NOT NULL AND m.vote_ends_at <= now()
  `) as { id: number }[]
  if (!due.length) return

  const tally = await getMatchTally(Number(due[0].id))
  if (tally.a === tally.b) return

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
    if (!m || m.t_status !== "live" || m.status !== "live" || !m.vote_ends_at || new Date(m.vote_ends_at) > new Date()) {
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
