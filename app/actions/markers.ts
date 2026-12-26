"use server"

import { requireAdmin } from "@/lib/admin-auth"
import { listTrackMarkers, MARKER_MIN_GAP_SECONDS, parseMarkerTime, parseTrackId } from "@/lib/track-markers"
import { sql } from "@/lib/db"

export async function addTrackMarker(trackId: string, time: number): Promise<number[]> {
  await requireAdmin()
  const id = parseTrackId(trackId)
  const seconds = parseMarkerTime(time)

  await sql`
    INSERT INTO track_markers (track_id, time_seconds)
    SELECT ${id}, ${seconds}::real
    WHERE NOT EXISTS (
      SELECT 1 FROM track_markers
      WHERE track_id = ${id} AND abs(time_seconds - ${seconds}::real) < ${MARKER_MIN_GAP_SECONDS}
    )
    ON CONFLICT DO NOTHING
  `
  return listTrackMarkers(id)
}

export async function removeTrackMarker(trackId: string, time: number): Promise<number[]> {
  await requireAdmin()
  const id = parseTrackId(trackId)
  const seconds = parseMarkerTime(time)

  await sql`
    DELETE FROM track_markers
    WHERE track_id = ${id} AND abs(time_seconds - ${seconds}::real) < 0.05
  `
  return listTrackMarkers(id)
}
