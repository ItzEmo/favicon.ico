import { del } from "@vercel/blob"
import { sql } from "@/lib/db"

// Songs in play history (status 'played') are deleted 24 hours after they were
// played, along with any uploaded audio file. Votes live in track_ratings and
// live_poll_votes with the artist copied onto them, so rankings are unaffected.
// The live queue, the on-air track, and vault entries are untouched.
export async function purgePlayedHistory(): Promise<number> {
  const rows = (await sql`
    DELETE FROM submissions
    WHERE status = 'played'
      AND COALESCE(played_at, created_at) < now() - interval '24 hours'
    RETURNING audio_pathname
  `) as { audio_pathname: string | null }[]

  const pathnames = rows.map((r) => r.audio_pathname).filter((p): p is string => Boolean(p))
  if (pathnames.length > 0) {
    try {
      await del(pathnames)
    } catch (err) {
      console.error("History cleanup blob delete error:", (err as Error).message)
    }
  }
  return rows.length
}

// Freezes the final standings of every past year that has votes but no
// snapshot yet. It runs as one INSERT, so a year is saved completely or not
// at all. Ranking matches getLeaderboard (points desc, avg desc).
export async function snapshotPreviousYearLeaderboards(): Promise<number> {
  const rows = (await sql`
    INSERT INTO leaderboard_snapshots (year, rank, artist, user_id, avg, reviews, points)
    SELECT year,
           row_number() OVER (PARTITION BY year ORDER BY points DESC, avg DESC)::int,
           artist, user_id, avg, reviews, points
    FROM (
      SELECT
        extract(year FROM r.created_at AT TIME ZONE 'UTC')::int AS year,
        max(r.artist_name) AS artist,
        (array_agg(r.artist_user_id ORDER BY r.created_at DESC) FILTER (WHERE r.artist_user_id IS NOT NULL))[1] AS user_id,
        avg(r.score)::float AS avg,
        count(*)::int AS reviews,
        (sum(r.score) * 10)::int AS points
      FROM (
        SELECT artist_name, artist_user_id, score, COALESCE(updated_at, created_at) AS created_at FROM track_ratings
        UNION ALL
        SELECT p.artist_name, p.artist_user_id, v.score, COALESCE(v.updated_at, v.created_at)
        FROM live_poll_votes v JOIN live_polls p ON p.id = v.poll_id
      ) r
      WHERE r.artist_name IS NOT NULL
        AND r.created_at < date_trunc('year', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'
      GROUP BY 1, lower(trim(r.artist_name))
    ) totals
    WHERE NOT EXISTS (SELECT 1 FROM leaderboard_snapshots s WHERE s.year = totals.year)
    ON CONFLICT (year, rank) DO NOTHING
    RETURNING 1
  `) as unknown[]
  return rows.length
}

// Rankings restart every January 1st (UTC). The final standings are saved to
// leaderboard_snapshots first; if that fails, this throws before deleting.
// Votes from previous years are then removed; closed live polls from
// previous years are removed with their votes.
export async function purgePreviousYearRankings(): Promise<{ snapshotRows: number; ratings: number; polls: number }> {
  const snapshotRows = await snapshotPreviousYearLeaderboards()
  const ratings = (await sql`
    DELETE FROM track_ratings
    WHERE COALESCE(updated_at, created_at) < date_trunc('year', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'
    RETURNING 1
  `) as unknown[]
  const polls = (await sql`
    DELETE FROM live_polls
    WHERE status <> 'open'
      AND created_at < date_trunc('year', now() AT TIME ZONE 'UTC') AT TIME ZONE 'UTC'
    RETURNING 1
  `) as unknown[]
  return { snapshotRows, ratings: ratings.length, polls: polls.length }
}
