import "server-only"

import { sql } from "@/lib/db"
import { DEFAULT_COOLDOWN_MINUTES, type QueueStatus } from "@/lib/queue-status"

export type { QueueStatus } from "@/lib/queue-status"

export async function getQueueStatus(): Promise<QueueStatus> {
  const rows = (await sql`
    SELECT free_open, skips_open, cooldown_minutes FROM queue_settings WHERE id = 1
  `) as { free_open: boolean; skips_open: boolean; cooldown_minutes: number }[]
  return {
    freeOpen: rows[0]?.free_open ?? true,
    skipsOpen: rows[0]?.skips_open ?? true,
    cooldownMinutes: rows[0]?.cooldown_minutes ?? DEFAULT_COOLDOWN_MINUTES,
  }
}
