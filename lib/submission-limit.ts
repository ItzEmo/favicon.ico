import "server-only"

import { createHmac } from "node:crypto"
import { headers } from "next/headers"
import { sql } from "@/lib/db"

export const FREE_SUBMISSION_LIMIT = 2

export interface SubmitterIdentity {
  artist: string
  email: string
  ipHash: string | null
}

// Raw IPs are never stored — only a keyed hash, enough to recognize repeats.
export async function getSubmitterIpHash(): Promise<string | null> {
  const h = await headers()
  const ip = h.get("x-forwarded-for")?.split(",")[0]?.trim() || h.get("x-real-ip")?.trim()
  const secret = process.env.BETTER_AUTH_SECRET
  if (!ip || !secret) return null
  return createHmac("sha256", secret).update(`submit-ip:${ip}`).digest("hex")
}

export function normalizeArtist(name: string): string {
  return name.trim().toLowerCase()
}

// Every 2 free songs from the same artist name, email, or IP start a cooldown
// that runs from the second song. A pair counts as one batch when the second
// arrived within the cooldown window of the first.
export async function getCooldownEndsAt(id: SubmitterIdentity, minutes: number): Promise<string | null> {
  const rows = (await sql`
    WITH recent AS (
      SELECT created_at FROM submissions
      WHERE counts_toward_limit
        AND (lower(submitted_by) = ${id.artist}
          OR submitter_email = ${id.email}
          OR (${id.ipHash}::text IS NOT NULL AND submitter_ip_hash = ${id.ipHash}))
      ORDER BY created_at DESC
      LIMIT ${FREE_SUBMISSION_LIMIT}
    )
    SELECT max(created_at) + make_interval(mins => ${minutes}) AS ends_at
    FROM recent
    HAVING count(*) >= ${FREE_SUBMISSION_LIMIT}
      AND max(created_at) - min(created_at) <= make_interval(mins => ${minutes})
      AND now() < max(created_at) + make_interval(mins => ${minutes})
  `) as { ends_at: string }[]
  return rows[0] ? new Date(rows[0].ends_at).toISOString() : null
}
