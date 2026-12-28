"use server"

import { revalidatePath } from "next/cache"
import { headers } from "next/headers"
import type { PoolClient } from "pg"
import { head } from "@vercel/blob"
import { isArenaSongPath, MAX_ARENA_SONG_BYTES } from "@/lib/arena-song"
import { auth } from "@/lib/auth"
import { getVoterSide, siteVoter } from "@/lib/arena-votes"
import { castBattleVote, decideMatch } from "@/lib/arena-decide"
import { VOTE_TIMER_SECONDS } from "@/lib/arena-types"
import { pool, sql } from "@/lib/db"
import { requireAdmin } from "@/lib/admin-auth"
import { getSubmitterIpHash } from "@/lib/submission-limit"
import { firstRoundPairs, planBracket } from "@/lib/arena-bracket"
import { CHECKOUT_PAYMENT_METHODS, checkoutReturnUrl, stripe } from "@/lib/stripe"
import { getCatalogPriceId } from "@/lib/stripe-catalog"
import {
  ARENA_ENTRY_CENTS,
  ARENA_SIZES,
  isSongRoundLocked,
  minEntrants,
  roundName,
  totalRounds,
  type ArenaCue,
  type ArenaMatch,
  type ArenaStatus,
  type ArenaResult,
  type ArenaSeedMode,
  type ArenaSide,
} from "@/lib/arena-types"

const MAX_NAME = 80
const MAX_TITLE = 120
const MAX_URL = 500
const MAX_CONTACT = 120

function clean(value: unknown, max: number): string {
  return typeof value === "string" ? value.trim().slice(0, max) : ""
}

function validId(value: unknown): number {
  const n = Number(value)
  if (!Number.isInteger(n) || n <= 0) throw new Error("Invalid id")
  return n
}

function validUrl(value: unknown): string | null {
  const raw = clean(value, MAX_URL)
  if (!raw) return null
  try {
    const u = new URL(raw)
    return u.protocol === "https:" || u.protocol === "http:" ? u.toString() : null
  } catch {
    return null
  }
}

function refresh() {
  revalidatePath("/arena")
  revalidatePath("/admin")
}

async function inTransaction<T>(fn: (c: PoolClient) => Promise<T>): Promise<T> {
  const client = await pool.connect()
  try {
    await client.query("BEGIN")
    const result = await fn(client)
    await client.query("COMMIT")
    return result
  } catch (err) {
    await client.query("ROLLBACK")
    throw err
  } finally {
    client.release()
  }
}

// ---------- Public ----------

export type ArenaCheckoutResult =
  | { ok: true; clientSecret: string; sessionId: string; publishableKey: string }
  | { ok: false; error: string }

// Stripe's shortest allowed Checkout lifetime is 30 minutes; the held spot
// outlives it slightly so a payment finished at the last second still lands.
const CHECKOUT_MINUTES = 31
const HOLD_MINUTES = 35

export async function createArenaEntryCheckout(input: {
  artistName: unknown
  songTitle: unknown
  songUrl: unknown
  songPath?: unknown
  contact: unknown
  acceptedPotTerms: unknown
}): Promise<ArenaCheckoutResult> {
  if (input.acceptedPotTerms !== true) return { ok: false, error: "Please agree to the prize pot terms first." }
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) return { ok: false, error: "Sign in to enter, so you can manage your battle songs." }
  const userId = session.user.id
  const artistName = clean(input.artistName, MAX_NAME)
  const songTitle = clean(input.songTitle, MAX_TITLE)
  const contact = clean(input.contact, MAX_CONTACT) || null
  const rawUrl = clean(input.songUrl, MAX_URL)
  const songUrl = validUrl(rawUrl)
  if (!artistName || !songTitle) return { ok: false, error: "Artist name and song title are required." }
  if (rawUrl && !songUrl) return { ok: false, error: "That song link doesn't look right." }

  const songPath = clean(input.songPath, 200) || null
  if (songPath) {
    if (!isArenaSongPath(songPath)) return { ok: false, error: "That song file couldn't be used." }
    const blob = await head(songPath).catch(() => null)
    if (!blob || blob.size > MAX_ARENA_SONG_BYTES) return { ok: false, error: "That song file couldn't be found. Try uploading again." }
  }

  const publishableKey = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY
  if (!publishableKey) return { ok: false, error: "Payments aren't set up yet." }

  const ipHash = await getSubmitterIpHash()
  const entryId = crypto.randomUUID()

  const reserved = await inTransaction(async (c): Promise<ArenaResult> => {
    const { rows } = await c.query(
      "SELECT id, size, signups_open, status FROM arena_tournaments ORDER BY id DESC LIMIT 1 FOR UPDATE",
    )
    const t = rows[0]
    if (!t || !t.signups_open || t.status !== "signups") return { ok: false, error: "Sign-ups are closed right now." }

    await c.query(
      "UPDATE arena_pending_entries SET status = 'abandoned' WHERE tournament_id = $1 AND status = 'pending' AND expires_at < now()",
      [t.id],
    )

    const { rows: countRows } = await c.query(
      `SELECT (SELECT count(*) FROM arena_entrants WHERE tournament_id = $1)
            + (SELECT count(*) FROM arena_pending_entries WHERE tournament_id = $1 AND status = 'pending') AS n`,
      [t.id],
    )
    if (Number(countRows[0].n) >= t.size) {
      return { ok: false, error: "The bracket is full (or the last spots are being paid for). Try again in a few minutes." }
    }

    const { rows: dupes } = await c.query(
      `SELECT 1 FROM arena_entrants WHERE tournament_id = $1
         AND (lower(artist_name) = lower($2) OR user_id = $4 OR ($3::text IS NOT NULL AND ip_hash = $3)) LIMIT 1`,
      [t.id, artistName, ipHash, userId],
    )
    if (dupes.length) return { ok: false, error: "You're already signed up for this battle." }

    // A visitor who backs out of checkout and tries again replaces their own hold.
    await c.query(
      `UPDATE arena_pending_entries SET status = 'abandoned'
       WHERE tournament_id = $1 AND status = 'pending' AND (user_id = $3 OR ($2::text IS NOT NULL AND ip_hash = $2))`,
      [t.id, ipHash, userId],
    )

    await c.query(
      `INSERT INTO arena_pending_entries
         (id, tournament_id, artist_name, song_title, song_url, song_path, contact, ip_hash, amount_cents, expires_at, user_id)
       VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, now() + make_interval(mins => $10), $11)`,
      [entryId, t.id, artistName, songTitle, songUrl, songPath, contact, ipHash, ARENA_ENTRY_CENTS, HOLD_MINUTES, userId],
    )
    return { ok: true }
  })
  if (!reserved.ok) return { ok: false, error: reserved.error ?? "Couldn't hold your spot." }

  try {
    const price = await getCatalogPriceId("arena_entry")
    const metadata = { action: "arena_entry", entryId, name: artistName.slice(0, 80) }
    const checkout = await stripe.checkout.sessions.create(
      {
        ui_mode: "embedded_page",
        redirect_on_completion: "if_required",
        return_url: await checkoutReturnUrl("/arena"),
        mode: "payment",
        payment_method_types: CHECKOUT_PAYMENT_METHODS,
        line_items: [{ price, quantity: 1 }],
        client_reference_id: entryId,
        expires_at: Math.floor(Date.now() / 1000) + CHECKOUT_MINUTES * 60,
        metadata,
        payment_intent_data: { description: `Arena Battles entry for ${artistName.slice(0, 80)}`, metadata },
      },
      { idempotencyKey: `arena_entry_${entryId}` },
    )
    if (!checkout.client_secret) throw new Error("Missing client secret")
    await sql`UPDATE arena_pending_entries SET session_id = ${checkout.id} WHERE id = ${entryId}::uuid`
    return { ok: true, clientSecret: checkout.client_secret, sessionId: checkout.id, publishableKey }
  } catch (err) {
    console.error("[arena] checkout failed", err)
    await sql`UPDATE arena_pending_entries SET status = 'abandoned' WHERE id = ${entryId}::uuid AND status = 'pending'`
    return { ok: false, error: "Couldn't start checkout. Please try again." }
  }
}

export type MyArenaSongs =
  | { signedIn: false }
  | {
      signedIn: true
      entry: null | {
        artistName: string
        rounds: {
          round: number
          name: string
          songTitle: string | null
          songUrl: string | null
          hasFile: boolean
          locked: boolean
        }[]
      }
    }

async function loadMyEntry(userId: string) {
  const [t] = await sql`SELECT id, size, status FROM arena_tournaments ORDER BY id DESC LIMIT 1`
  if (!t) return null
  const [e] = await sql`
    SELECT id, artist_name, song_title, song_url, song_path FROM arena_entrants
    WHERE tournament_id = ${t.id} AND user_id = ${userId} LIMIT 1`
  if (!e) return null
  const [matchRows, songRows] = await Promise.all([
    sql`SELECT * FROM arena_matches WHERE tournament_id = ${t.id}`,
    sql`SELECT * FROM arena_entrant_songs WHERE entrant_id = ${e.id}`,
  ])
  const matches: ArenaMatch[] = matchRows.map((r) => ({
    id: Number(r.id),
    round: Number(r.round),
    slot: Number(r.slot),
    aId: r.a_entrant_id == null ? null : Number(r.a_entrant_id),
    bId: r.b_entrant_id == null ? null : Number(r.b_entrant_id),
    winnerId: r.winner_entrant_id == null ? null : Number(r.winner_entrant_id),
    status: r.status as ArenaMatch["status"],
    voteEndsAt: null,
    suddenDeath: false,
  }))
  return {
    tournament: { id: Number(t.id), size: Number(t.size), status: t.status as ArenaStatus },
    entrant: e,
    matches,
    songs: songRows,
  }
}

export async function getMyArenaSongs(): Promise<MyArenaSongs> {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) return { signedIn: false }
  const mine = await loadMyEntry(session.user.id)
  if (!mine) return { signedIn: true, entry: null }
  const { tournament: t, entrant: e, matches, songs } = mine
  const eid = Number(e.id)
  const rounds = Array.from({ length: totalRounds(t.size) }, (_, i) => {
    const round = i + 1
    const s = round === 1 ? e : songs.find((x) => Number(x.round) === round)
    return {
      round,
      name: roundName(round, t.size),
      songTitle: (s?.song_title as string | null) ?? null,
      songUrl: (s?.song_url as string | null) ?? null,
      hasFile: Boolean(s?.song_path),
      locked: isSongRoundLocked(t.status, matches, eid, round),
    }
  })
  return { signedIn: true, entry: { artistName: String(e.artist_name), rounds } }
}

export async function saveMyArenaSong(input: {
  round: unknown
  songTitle: unknown
  songUrl: unknown
  songPath?: unknown
  keepFile?: unknown
}): Promise<ArenaResult> {
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) return { ok: false, error: "Sign in to change your songs." }

  const round = Number(input.round)
  const songTitle = clean(input.songTitle, MAX_TITLE)
  const rawUrl = clean(input.songUrl, MAX_URL)
  const songUrl = validUrl(rawUrl)
  if (!songTitle) return { ok: false, error: "Add the song title." }
  if (rawUrl && !songUrl) return { ok: false, error: "That song link doesn't look right." }

  const newPath = clean(input.songPath, 200) || null
  if (newPath) {
    if (!isArenaSongPath(newPath)) return { ok: false, error: "That song file couldn't be used." }
    const blob = await head(newPath).catch(() => null)
    if (!blob || blob.size > MAX_ARENA_SONG_BYTES) return { ok: false, error: "That song file couldn't be found. Try uploading again." }
  }

  return inTransaction(async (c): Promise<ArenaResult> => {
    // Locking the tournament row serializes saves against the host deciding battles.
    const { rows: tr } = await c.query(
      "SELECT id, size, status FROM arena_tournaments ORDER BY id DESC LIMIT 1 FOR UPDATE",
    )
    const t = tr[0]
    if (!t) return { ok: false, error: "There's no tournament right now." }
    if (!Number.isInteger(round) || round < 1 || round > totalRounds(Number(t.size)))
      return { ok: false, error: "Pick a round." }
    const { rows: er } = await c.query(
      "SELECT id, song_path FROM arena_entrants WHERE tournament_id = $1 AND user_id = $2 LIMIT 1",
      [t.id, session.user.id],
    )
    const e = er[0]
    if (!e) return { ok: false, error: "You're not in this tournament." }

    const { rows: mr } = await c.query("SELECT * FROM arena_matches WHERE tournament_id = $1", [t.id])
    const matches: ArenaMatch[] = mr.map((r) => ({
      id: Number(r.id),
      round: Number(r.round),
      slot: Number(r.slot),
      aId: r.a_entrant_id == null ? null : Number(r.a_entrant_id),
      bId: r.b_entrant_id == null ? null : Number(r.b_entrant_id),
      winnerId: r.winner_entrant_id == null ? null : Number(r.winner_entrant_id),
      status: r.status,
      voteEndsAt: null,
      suddenDeath: false,
    }))
    if (isSongRoundLocked(t.status, matches, Number(e.id), round))
      return { ok: false, error: "That song is locked in now." }

    if (round === 1) {
      const path = newPath ?? (input.keepFile === true ? (e.song_path as string | null) : null)
      await c.query("UPDATE arena_entrants SET song_title = $1, song_url = $2, song_path = $3 WHERE id = $4", [
        songTitle,
        songUrl,
        path,
        e.id,
      ])
    } else {
      const { rows: old } = await c.query(
        "SELECT song_path FROM arena_entrant_songs WHERE entrant_id = $1 AND round = $2",
        [e.id, round],
      )
      const path = newPath ?? (input.keepFile === true ? ((old[0]?.song_path as string | null) ?? null) : null)
      await c.query(
        `INSERT INTO arena_entrant_songs (entrant_id, round, song_title, song_url, song_path, updated_at)
         VALUES ($1, $2, $3, $4, $5, now())
         ON CONFLICT (entrant_id, round) DO UPDATE
           SET song_title = EXCLUDED.song_title, song_url = EXCLUDED.song_url,
               song_path = EXCLUDED.song_path, updated_at = now()`,
        [e.id, round, songTitle, songUrl, path],
      )
    }
    refresh()
    return { ok: true }
  })
}

// Signed-in visitors get one vote per battle; voting again switches sides.
export async function voteInBattle(matchId: unknown, side: ArenaSide): Promise<ArenaResult> {
  const mid = validId(matchId)
  if (side !== "a" && side !== "b") return { ok: false, error: "Pick a side." }
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) return { ok: false, error: "Sign in to vote." }
  const res = await castBattleVote(siteVoter(session.user.id), side, mid)
  if (res.ok) refresh()
  return res
}

export async function getMyBattleVote(matchId: unknown): Promise<ArenaSide | null> {
  const mid = Number(matchId)
  if (!Number.isInteger(mid) || mid <= 0) return null
  const session = await auth.api.getSession({ headers: await headers() })
  if (!session?.user) return null
  return getVoterSide(mid, siteVoter(session.user.id))
}

// ---------- Admin: setup ----------

export async function createTournament(name: unknown, size: unknown): Promise<ArenaResult> {
  await requireAdmin()
  const n = Number(size)
  if (!ARENA_SIZES.includes(n as (typeof ARENA_SIZES)[number])) return { ok: false, error: "Pick a bracket size." }
  const title = clean(name, MAX_NAME) || "Arena Battles"
  await sql`INSERT INTO arena_tournaments (name, size) VALUES (${title}, ${n})`
  refresh()
  return { ok: true }
}

export async function updateTournament(id: unknown, patch: { name?: unknown; size?: unknown }): Promise<ArenaResult> {
  await requireAdmin()
  const tid = validId(id)
  const [t] = await sql`SELECT status FROM arena_tournaments WHERE id = ${tid}`
  if (!t) return { ok: false, error: "Not found." }

  if (patch.name !== undefined) {
    const title = clean(patch.name, MAX_NAME)
    if (!title) return { ok: false, error: "Name can't be empty." }
    await sql`UPDATE arena_tournaments SET name = ${title} WHERE id = ${tid}`
  }
  if (patch.size !== undefined) {
    const n = Number(patch.size)
    if (!ARENA_SIZES.includes(n as (typeof ARENA_SIZES)[number])) return { ok: false, error: "Invalid size." }
    if (t.status === "live" || t.status === "done") return { ok: false, error: "Battles already started." }
    const [{ count }] = await sql`SELECT count(*)::int AS count FROM arena_entrants WHERE tournament_id = ${tid}`
    if (count > n) return { ok: false, error: `Remove ${count - n} artist(s) first.` }
    await sql.transaction([
      sql`DELETE FROM arena_matches WHERE tournament_id = ${tid}`,
      sql`UPDATE arena_tournaments SET size = ${n}, status = 'signups', live_match_id = NULL WHERE id = ${tid}`,
    ])
  }
  refresh()
  return { ok: true }
}

export async function setSignupsOpen(id: unknown, open: boolean): Promise<ArenaResult> {
  await requireAdmin()
  const tid = validId(id)
  await sql`UPDATE arena_tournaments SET signups_open = ${open === true} WHERE id = ${tid} AND status = 'signups'`
  refresh()
  return { ok: true }
}

export async function deleteTournament(id: unknown): Promise<ArenaResult> {
  await requireAdmin()
  await sql`DELETE FROM arena_tournaments WHERE id = ${validId(id)}`
  refresh()
  return { ok: true }
}

export async function addEntrantAsAdmin(
  id: unknown,
  input: { artistName: unknown; songTitle: unknown; songUrl: unknown },
): Promise<ArenaResult> {
  await requireAdmin()
  const tid = validId(id)
  const artistName = clean(input.artistName, MAX_NAME)
  const songTitle = clean(input.songTitle, MAX_TITLE)
  if (!artistName || !songTitle) return { ok: false, error: "Artist and song are required." }
  return inTransaction(async (c) => {
    const { rows } = await c.query("SELECT size, status FROM arena_tournaments WHERE id = $1 FOR UPDATE", [tid])
    if (!rows[0] || rows[0].status !== "signups") return { ok: false, error: "Reset the bracket to add artists." }
    const { rows: n } = await c.query("SELECT count(*)::int AS n FROM arena_entrants WHERE tournament_id = $1", [tid])
    if (n[0].n >= rows[0].size) return { ok: false, error: "The bracket is full. Raise the size first." }
    const res = await c.query(
      `INSERT INTO arena_entrants (tournament_id, artist_name, song_title, song_url, seed)
       VALUES ($1, $2, $3, $4, (SELECT coalesce(max(seed), 0) + 1 FROM arena_entrants WHERE tournament_id = $1))
       ON CONFLICT DO NOTHING`,
      [tid, artistName, songTitle, validUrl(input.songUrl)],
    )
    if (!res.rowCount) return { ok: false, error: "That artist is already in." }
    refresh()
    return { ok: true }
  })
}

export async function removeEntrant(entrantId: unknown): Promise<ArenaResult> {
  await requireAdmin()
  const eid = validId(entrantId)
  const [row] = await sql`
    SELECT t.status FROM arena_entrants e JOIN arena_tournaments t ON t.id = e.tournament_id WHERE e.id = ${eid}`
  if (!row) return { ok: false, error: "Not found." }
  if (row.status !== "signups") return { ok: false, error: "Reset the bracket before removing artists." }
  await sql`DELETE FROM arena_entrants WHERE id = ${eid}`
  refresh()
  return { ok: true }
}

export async function moveEntrant(entrantId: unknown, direction: "up" | "down"): Promise<ArenaResult> {
  await requireAdmin()
  const eid = validId(entrantId)
  return inTransaction(async (c) => {
    const { rows } = await c.query(
      `SELECT e.tournament_id, t.status FROM arena_entrants e JOIN arena_tournaments t ON t.id = e.tournament_id
       WHERE e.id = $1 FOR UPDATE OF t`,
      [eid],
    )
    if (!rows[0]) return { ok: false, error: "Not found." }
    if (rows[0].status !== "signups") return { ok: false, error: "Reset the bracket to reorder seeds." }
    const { rows: list } = await c.query(
      "SELECT id FROM arena_entrants WHERE tournament_id = $1 ORDER BY seed NULLS LAST, created_at, id",
      [rows[0].tournament_id],
    )
    const ids = list.map((r) => Number(r.id))
    const i = ids.indexOf(eid)
    const j = direction === "up" ? i - 1 : i + 1
    if (j < 0 || j >= ids.length) return { ok: true }
    ;[ids[i], ids[j]] = [ids[j], ids[i]]
    await c.query(
      "UPDATE arena_entrants e SET seed = v.seed FROM unnest($1::int[]) WITH ORDINALITY AS v(id, seed) WHERE e.id = v.id",
      [ids],
    )
    refresh()
    return { ok: true }
  })
}

// ---------- Admin: bracket ----------

export async function buildBracket(id: unknown, mode: ArenaSeedMode): Promise<ArenaResult> {
  await requireAdmin()
  const tid = validId(id)
  if (!["seeded", "order", "random"].includes(mode)) return { ok: false, error: "Invalid seeding." }

  return inTransaction(async (c) => {
    const { rows } = await c.query("SELECT size, status FROM arena_tournaments WHERE id = $1 FOR UPDATE", [tid])
    const t = rows[0]
    if (!t) return { ok: false, error: "Not found." }
    if (t.status === "live" || t.status === "done") return { ok: false, error: "Battles already started." }

    const { rows: list } = await c.query(
      "SELECT id FROM arena_entrants WHERE tournament_id = $1 ORDER BY seed NULLS LAST, created_at, id",
      [tid],
    )
    let ids = list.map((r) => Number(r.id))
    const size = Number(t.size)
    if (ids.length < minEntrants(size))
      return { ok: false, error: `A ${size}-artist bracket needs at least ${minEntrants(size)} artists.` }
    if (ids.length > size) return { ok: false, error: "Too many artists for this size." }

    if (mode === "random") {
      ids = [...ids]
      for (let i = ids.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1))
        ;[ids[i], ids[j]] = [ids[j], ids[i]]
      }
    }
    const plan = planBracket(firstRoundPairs(ids, size, mode === "seeded" ? "seeded" : "order"))

    await c.query("DELETE FROM arena_matches WHERE tournament_id = $1", [tid])
    for (const m of plan) {
      await c.query(
        `INSERT INTO arena_matches (tournament_id, round, slot, a_entrant_id, b_entrant_id, winner_entrant_id, status)
         VALUES ($1, $2, $3, $4, $5, $6, $7)`,
        [tid, m.round, m.slot, m.a, m.b, m.winner, m.status],
      )
    }
    await c.query(
      `UPDATE arena_tournaments SET status = 'seeded', signups_open = false, live_match_id = NULL,
         champion_entrant_id = NULL, cue = NULL, cue_at = NULL WHERE id = $1`,
      [tid],
    )
    refresh()
    return { ok: true }
  })
}

export async function swapBracketSlots(matchId: unknown, side: ArenaSide, otherMatchId: unknown, otherSide: ArenaSide) {
  await requireAdmin()
  const m1 = validId(matchId)
  const m2 = validId(otherMatchId)
  if (!["a", "b"].includes(side) || !["a", "b"].includes(otherSide)) return { ok: false, error: "Invalid side." }
  return inTransaction(async (c) => {
    const { rows } = await c.query(
      `SELECT m.id, m.round, m.tournament_id, m.a_entrant_id, m.b_entrant_id, t.status FROM arena_matches m
       JOIN arena_tournaments t ON t.id = m.tournament_id WHERE m.id = ANY($1::int[]) FOR UPDATE OF t`,
      [[m1, m2]],
    )
    const a = rows.find((r) => r.id === m1)
    const b = rows.find((r) => r.id === m2)
    if (!a || !b || a.tournament_id !== b.tournament_id) return { ok: false, error: "Not found." }
    if (a.status !== "seeded") return { ok: false, error: "You can only swap before the battles start." }
    if (a.round !== 1 || b.round !== 1) return { ok: false, error: "Only first-round slots can be swapped." }
    const col = (s: ArenaSide) => (s === "a" ? "a_entrant_id" : "b_entrant_id")
    const va = a[col(side)]
    const vb = b[col(otherSide)]
    await c.query(`UPDATE arena_matches SET ${col(side)} = $1 WHERE id = $2`, [vb, m1])
    await c.query(`UPDATE arena_matches SET ${col(otherSide)} = $1 WHERE id = $2`, [va, m2])
    // Re-run byes so empty first-round slots still auto-advance correctly.
    const { rows: first } = await c.query(
      "SELECT slot, a_entrant_id, b_entrant_id FROM arena_matches WHERE tournament_id = $1 AND round = 1 ORDER BY slot",
      [a.tournament_id],
    )
    let plan
    try {
      plan = planBracket(first.map((r) => [r.a_entrant_id, r.b_entrant_id] as [number | null, number | null]))
    } catch {
      throw new Error("That swap would leave a matchup empty.")
    }
    for (const m of plan) {
      await c.query(
        `UPDATE arena_matches SET a_entrant_id = $1, b_entrant_id = $2, winner_entrant_id = $3, status = $4
         WHERE tournament_id = $5 AND round = $6 AND slot = $7`,
        [m.a, m.b, m.winner, m.status, a.tournament_id, m.round, m.slot],
      )
    }
    refresh()
    return { ok: true }
  })
}

export async function resetBracket(id: unknown): Promise<ArenaResult> {
  await requireAdmin()
  const tid = validId(id)
  await sql.transaction([
    sql`DELETE FROM arena_matches WHERE tournament_id = ${tid}`,
    sql`UPDATE arena_tournaments SET status = 'signups', live_match_id = NULL, champion_entrant_id = NULL,
          cue = NULL, cue_at = NULL, started_at = NULL WHERE id = ${tid}`,
  ])
  refresh()
  return { ok: true }
}

// ---------- Admin: live show ----------

export async function startBattles(id: unknown): Promise<ArenaResult> {
  await requireAdmin()
  const tid = validId(id)
  const rows = await sql`
    UPDATE arena_tournaments SET status = 'live', started_at = now(), cue = 'intro', cue_at = now()
    WHERE id = ${tid} AND status IN ('seeded', 'live') RETURNING id`
  if (!rows.length) return { ok: false, error: "Build the bracket first." }
  refresh()
  return { ok: true }
}

export async function goLiveMatch(matchId: unknown): Promise<ArenaResult> {
  await requireAdmin()
  const mid = validId(matchId)
  return inTransaction(async (c) => {
    const { rows } = await c.query(
      `SELECT m.*, t.status AS t_status FROM arena_matches m JOIN arena_tournaments t ON t.id = m.tournament_id
       WHERE m.id = $1 FOR UPDATE OF t`,
      [mid],
    )
    const m = rows[0]
    if (!m) return { ok: false, error: "Not found." }
    if (m.t_status !== "live") return { ok: false, error: "Start the battles first." }
    if (m.status === "done") return { ok: false, error: "That battle is over." }
    if (!m.a_entrant_id || !m.b_entrant_id) return { ok: false, error: "Both artists need to be decided first." }
    await c.query(
      "UPDATE arena_matches SET status = 'pending', vote_ends_at = NULL, sudden_death = false WHERE tournament_id = $1 AND status = 'live'",
      [m.tournament_id],
    )
    await c.query("UPDATE arena_matches SET status = 'live', vote_ends_at = NULL, sudden_death = false WHERE id = $1", [mid])
    await c.query(
      "UPDATE arena_tournaments SET live_match_id = $1, cue = 'clash', cue_at = now() WHERE id = $2",
      [mid, m.tournament_id],
    )
    refresh()
    return { ok: true }
  })
}

export async function pickWinner(matchId: unknown, side: ArenaSide): Promise<ArenaResult> {
  await requireAdmin()
  const mid = validId(matchId)
  if (side !== "a" && side !== "b") return { ok: false, error: "Invalid side." }
  return inTransaction(async (c) => {
    const { rows } = await c.query(
      `SELECT m.*, t.size, t.status AS t_status FROM arena_matches m JOIN arena_tournaments t ON t.id = m.tournament_id
       WHERE m.id = $1 FOR UPDATE OF t`,
      [mid],
    )
    const m = rows[0]
    if (!m) return { ok: false, error: "Not found." }
    if (m.t_status !== "live") return { ok: false, error: "Start the battles first." }
    if (m.status === "done") return { ok: false, error: "Already decided. Undo it first." }
    const res = await decideMatch(c, m, side)
    if (res.ok) refresh()
    return res
  })
}

// Starts (or restarts) the vote countdown for the battle on stage.
export async function startVoteTimer(matchId: unknown, seconds: unknown): Promise<ArenaResult> {
  await requireAdmin()
  const mid = validId(matchId)
  const s = Number(seconds)
  if (!VOTE_TIMER_SECONDS.includes(s as (typeof VOTE_TIMER_SECONDS)[number])) return { ok: false, error: "Pick a timer length." }
  const rows = await sql`
    UPDATE arena_matches m SET vote_ends_at = now() + make_interval(secs => ${s}), sudden_death = false
    FROM arena_tournaments t
    WHERE m.id = ${mid} AND t.id = m.tournament_id AND t.live_match_id = m.id
      AND t.status = 'live' AND m.status = 'live'
    RETURNING m.id`
  if (!rows.length) return { ok: false, error: "Put this battle on stage first." }
  refresh()
  return { ok: true }
}

export async function stopVoteTimer(matchId: unknown): Promise<ArenaResult> {
  await requireAdmin()
  await sql`UPDATE arena_matches SET vote_ends_at = NULL, sudden_death = false WHERE id = ${validId(matchId)} AND status = 'live'`
  refresh()
  return { ok: true }
}

// Lets the admin test the vote bar without a chat bridge.
export async function castTestBattleVote(side: ArenaSide): Promise<ArenaResult> {
  await requireAdmin()
  if (side !== "a" && side !== "b") return { ok: false, error: "Invalid side." }
  const res = await castBattleVote(`tester${Math.floor(Math.random() * 100000)}`, side)
  if (res.ok) refresh()
  return res
}

export async function clearBattleVotes(matchId: unknown): Promise<ArenaResult> {
  await requireAdmin()
  await sql`DELETE FROM arena_match_votes WHERE match_id = ${validId(matchId)}`
  return { ok: true }
}

export async function undoWinner(matchId: unknown): Promise<ArenaResult> {
  await requireAdmin()
  const mid = validId(matchId)
  return inTransaction(async (c) => {
    const { rows } = await c.query(
      `SELECT m.*, t.size FROM arena_matches m JOIN arena_tournaments t ON t.id = m.tournament_id
       WHERE m.id = $1 FOR UPDATE OF t`,
      [mid],
    )
    const m = rows[0]
    if (!m || m.status !== "done" || !m.a_entrant_id || !m.b_entrant_id)
      return { ok: false, error: "Nothing to undo." }
    const isFinal = Number(m.round) === totalRounds(Number(m.size))
    if (!isFinal) {
      const { rows: next } = await c.query(
        "SELECT id, status FROM arena_matches WHERE tournament_id = $1 AND round = $2 AND slot = $3",
        [m.tournament_id, Number(m.round) + 1, Math.floor(m.slot / 2)],
      )
      if (next[0] && next[0].status !== "pending") return { ok: false, error: "Undo the next round's battle first." }
      const col = m.slot % 2 === 0 ? "a_entrant_id" : "b_entrant_id"
      await c.query(`UPDATE arena_matches SET ${col} = NULL WHERE id = $1`, [next[0].id])
    }
    // Drop the old deadline, or the battle would instantly auto-advance again.
    await c.query(
      "UPDATE arena_matches SET winner_entrant_id = NULL, status = 'live', vote_ends_at = NULL, sudden_death = false WHERE id = $1",
      [mid],
    )
    await c.query(
      `UPDATE arena_matches SET status = 'pending' WHERE tournament_id = $1 AND status = 'live' AND id <> $2`,
      [m.tournament_id, mid],
    )
    await c.query(
      `UPDATE arena_tournaments SET status = 'live', champion_entrant_id = NULL, live_match_id = $1, cue = NULL
       WHERE id = $2`,
      [mid, m.tournament_id],
    )
    refresh()
    return { ok: true }
  })
}

export async function replayCue(id: unknown, cue: ArenaCue): Promise<ArenaResult> {
  await requireAdmin()
  const tid = validId(id)
  if (!["intro", "clash", "winner", "champion"].includes(cue)) return { ok: false, error: "Invalid animation." }
  await sql`UPDATE arena_tournaments SET cue = ${cue}, cue_at = now() WHERE id = ${tid}`
  return { ok: true }
}
