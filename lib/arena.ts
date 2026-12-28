import "server-only"

import { sql } from "@/lib/db"
import { getMatchTally } from "@/lib/arena-votes"
import { settleExpiredBattle } from "@/lib/arena-decide"
import type {
  ArenaAdminEntrant,
  ArenaCue,
  ArenaEntrant,
  ArenaMatch,
  ArenaRoundSong,
  ArenaState,
  ArenaStatus,
  ArenaTournament,
} from "@/lib/arena-types"
import { isSongRoundLocked, potFromPaidCents, totalRounds } from "@/lib/arena-types"

type Row = Record<string, unknown>

function toTournament(r: Row): ArenaTournament {
  return {
    id: Number(r.id),
    name: String(r.name),
    size: Number(r.size),
    status: r.status as ArenaStatus,
    signupsOpen: Boolean(r.signups_open),
    liveMatchId: r.live_match_id == null ? null : Number(r.live_match_id),
    championId: r.champion_entrant_id == null ? null : Number(r.champion_entrant_id),
    cue: (r.cue as ArenaCue | null) ?? null,
    cueAt: r.cue_at ? new Date(r.cue_at as string).toISOString() : null,
    potCents: potFromPaidCents(Number(r.paid_cents ?? 0)),
  }
}

function toMatch(r: Row): ArenaMatch {
  return {
    id: Number(r.id),
    round: Number(r.round),
    slot: Number(r.slot),
    aId: r.a_entrant_id == null ? null : Number(r.a_entrant_id),
    bId: r.b_entrant_id == null ? null : Number(r.b_entrant_id),
    winnerId: r.winner_entrant_id == null ? null : Number(r.winner_entrant_id),
    status: r.status as ArenaMatch["status"],
    voteEndsAt: r.vote_ends_at ? new Date(r.vote_ends_at as string).toISOString() : null,
    suddenDeath: r.sudden_death === true,
  }
}

function toEntrant(r: Row): ArenaEntrant {
  return {
    id: Number(r.id),
    artistName: String(r.artist_name),
    songTitle: String(r.song_title),
    songUrl: (r.song_url as string | null) ?? null,
    seed: r.seed == null ? null : Number(r.seed),
  }
}

export async function getCurrentTournamentId(): Promise<number | null> {
  const rows = await sql`SELECT id FROM arena_tournaments ORDER BY id DESC LIMIT 1`
  return rows[0] ? Number(rows[0].id) : null
}

async function load(admin: boolean): Promise<ArenaState<ArenaAdminEntrant>> {
  await settleExpiredBattle()
  const [t] = await sql`
    SELECT t.*, (SELECT coalesce(sum(e.amount_cents), 0)::int FROM arena_entrants e WHERE e.tournament_id = t.id) AS paid_cents
    FROM arena_tournaments t ORDER BY t.id DESC LIMIT 1`
  const serverTime = new Date().toISOString()
  if (!t) return { tournament: null, entrants: [], matches: [], songs: [], tally: null, serverTime }
  const tournament = toTournament(t)
  const [entrants, matchRows, songRows, tally] = await Promise.all([
    sql`SELECT * FROM arena_entrants WHERE tournament_id = ${t.id} ORDER BY seed NULLS LAST, created_at, id`,
    sql`SELECT * FROM arena_matches WHERE tournament_id = ${t.id} ORDER BY round, slot`,
    sql`SELECT s.* FROM arena_entrant_songs s JOIN arena_entrants e ON e.id = s.entrant_id
        WHERE e.tournament_id = ${t.id} AND s.round <= ${totalRounds(tournament.size)} ORDER BY s.round`,
    tournament.liveMatchId ? getMatchTally(tournament.liveMatchId) : Promise.resolve(null),
  ])
  const matches = matchRows.map(toMatch)
  const songs: ArenaRoundSong[] = songRows
    .map((s) => ({
      entrantId: Number(s.entrant_id),
      round: Number(s.round),
      songTitle: String(s.song_title),
      songUrl: (s.song_url as string | null) ?? null,
      songPath: admin ? ((s.song_path as string | null) ?? null) : undefined,
    }))
    .filter((s) => admin || isSongRoundLocked(tournament.status, matches, s.entrantId, s.round))
  return {
    tournament,
    tally,
    songs,
    entrants: entrants.map((e) => ({
      ...toEntrant(e),
      contact: admin ? ((e.contact as string | null) ?? null) : null,
    songPath: admin ? ((e.song_path as string | null) ?? null) : null,
    })),
    matches,
    serverTime,
  }
}

// Public view: no contact details ever leave the server.
export async function getArenaState(): Promise<ArenaState> {
  const state = await load(false)
  return {
    ...state,
    entrants: state.entrants.map(({ contact: _contact, songPath: _songPath, ...e }) => e),
    songs: state.songs.map(({ songPath: _songPath, ...s }) => s),
  }
}

export async function getAdminArenaState(): Promise<ArenaState<ArenaAdminEntrant>> {
  return load(true)
}
