import type { LineId } from "@/lib/lines"

export interface QueueStatus {
  freeOpen: boolean
  skipsOpen: boolean
  cooldownMinutes: number
}

export const COOLDOWN_STEP = 5
export const COOLDOWN_MIN = 5
export const COOLDOWN_MAX = 240
export const DEFAULT_COOLDOWN_MINUTES = 15

export function isValidCooldown(minutes: number): boolean {
  return (
    Number.isInteger(minutes) &&
    minutes >= COOLDOWN_MIN &&
    minutes <= COOLDOWN_MAX &&
    minutes % COOLDOWN_STEP === 0
  )
}

export function isLineOpen(status: QueueStatus, line: LineId): boolean {
  return line === "free" ? status.freeOpen : status.skipsOpen
}
