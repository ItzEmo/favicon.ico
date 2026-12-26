import "server-only"

import { sql } from "@/lib/db"

export const MARKER_MIN_GAP_SECONDS = 1
const MAX_MARKER_SECONDS = 24 * 60 * 60
const MAX_TRACK_ID_LENGTH = 200

export function parseTrackId(value: unknown): string {
  const id = typeof value === "string" ? value.trim() : ""
  if (!id || id.length > MAX_TRACK_ID_LENGTH) throw new Error("Invalid track")
  return id
}

export function parseMarkerTime(value: unknown): number {
  const time = typeof value === "number" ? value : Number.NaN
  if (!Number.isFinite(time) || time < 0 || time > MAX_MARKER_SECONDS) throw new Error("Invalid timestamp")
  return Math.round(time * 10) / 10
}

export async function listTrackMarkers(trackId: string): Promise<number[]> {
  const rows = (await sql`
    SELECT time_seconds FROM track_markers
    WHERE track_id = ${trackId}
    ORDER BY time_seconds
  `) as { time_seconds: number | string }[]
  return rows.map((r) => Math.round(Number(r.time_seconds) * 10) / 10)
}

// Markers belong to a submission; once its row is gone (removed by the admin or
// purged from history) the markers have nothing to point at.
export async function purgeOrphanMarkers(): Promise<number> {
  const rows = (await sql`
    DELETE FROM track_markers m
    WHERE NOT EXISTS (SELECT 1 FROM submissions s WHERE s.track_id = m.track_id)
    RETURNING 1
  `) as unknown[]
  return rows.length
}
