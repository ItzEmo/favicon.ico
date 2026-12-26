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

// Rankings restart every January 1st (UTC). Votes from previous years are
// removed; closed live polls from previous years are removed with their votes.
export async function purgePreviousYearRankings(): Promise<{ ratings: number; polls: number }> {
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
  return { ratings: ratings.length, polls: polls.length }
}
