import "server-only"

import { sql } from "@/lib/db"

export interface RatingSummary {
  avg: number
  count: number
}

export interface RankedArtist {
  rank: number
  artist: string
  userId: string | null
  avg: number
  reviews: number
  points: number
}

// Points reward both quality and volume: each rating is worth its score x 10.
export const POINTS_PER_SCORE = 10

export async function getRatingSummaries(trackIds: string[]): Promise<Record<string, RatingSummary>> {
  if (trackIds.length === 0) return {}
  const rows = (await sql`
    select track_id, avg(score)::float as avg, count(*)::int as count
    from (
      select track_id, score from track_ratings where track_id = any(${trackIds})
      union all
      select p.track_id, v.score
      from live_poll_votes v join live_polls p on p.id = v.poll_id
      where p.track_id = any(${trackIds})
    ) r
    group by track_id
  `) as { track_id: string; avg: number; count: number }[]
  return Object.fromEntries(rows.map((r) => [r.track_id, { avg: r.avg, count: r.count }]))
}

export async function getUserRatings(userId: string, trackIds: string[]): Promise<Record<string, number>> {
  if (trackIds.length === 0) return {}
  const rows = (await sql`
    select track_id, score
    from track_ratings
    where "userId" = ${userId} and track_id = any(${trackIds})
  `) as { track_id: string; score: number }[]
  return Object.fromEntries(rows.map((r) => [r.track_id, r.score]))
}

export async function getLeaderboardSnapshot(year: number, limit = 50): Promise<RankedArtist[]> {
  const rows = (await sql`
    select rank, artist, user_id, avg, reviews, points
    from leaderboard_snapshots
    where year = ${year}
    order by rank
    limit ${limit}
  `) as { rank: number; artist: string; user_id: string | null; avg: number; reviews: number; points: number }[]
  return rows.map(({ user_id, ...r }) => ({ userId: user_id, ...r }))
}

export async function getLeaderboard(limit = 50): Promise<RankedArtist[]> {
  const rows = (await sql`
    select
      max(r.artist_name) as artist,
      (array_agg(r.artist_user_id order by r.created_at desc) filter (where r.artist_user_id is not null))[1] as user_id,
      avg(r.score)::float as avg,
      count(*)::int as reviews,
      (sum(r.score) * ${POINTS_PER_SCORE})::int as points
    from (
      select artist_name, artist_user_id, score, coalesce(updated_at, created_at) as created_at from track_ratings
      union all
      -- TikTok live poll votes count toward the same leaderboard.
      select p.artist_name, p.artist_user_id, v.score, coalesce(v.updated_at, v.created_at)
      from live_poll_votes v join live_polls p on p.id = v.poll_id
    ) r
    where r.artist_name is not null
      -- The leaderboard resets every January 1st (UTC); older votes are purged by the daily cron.
      and r.created_at >= date_trunc('year', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'
    group by lower(trim(r.artist_name))
    order by points desc, avg desc
    limit ${limit}
  `) as { artist: string; user_id: string | null; avg: number; reviews: number; points: number }[]
  return rows.map(({ user_id, ...r }, i) => ({ rank: i + 1, userId: user_id, ...r }))
}
