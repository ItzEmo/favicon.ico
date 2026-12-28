import "server-only"

import { sql } from "@/lib/db"

export const RELEASE_COUNTDOWN_KEY = "release_countdown"
export const RELEASE_COVER_PREFIX = "/api/admin/release-cover?p="
export const RELEASE_COVER_FOLDER = "release-cover/"

export type ReleaseCountdown = {
  enabled: boolean
  title: string
  endsAt: string | null
  link: string | null
  linkLabel: string
  cover: string | null
}

export const EMPTY_COUNTDOWN: ReleaseCountdown = {
  enabled: false,
  title: "",
  endsAt: null,
  link: null,
  linkLabel: "Pre-save",
  cover: null,
}

export async function getReleaseCountdown(): Promise<ReleaseCountdown> {
  const rows = (await sql`SELECT value FROM site_settings WHERE key = ${RELEASE_COUNTDOWN_KEY}`) as {
    value: string | null
  }[]
  const raw = rows[0]?.value
  if (!raw) return EMPTY_COUNTDOWN
  try {
    return { ...EMPTY_COUNTDOWN, ...(JSON.parse(raw) as Partial<ReleaseCountdown>) }
  } catch {
    return EMPTY_COUNTDOWN
  }
}

export async function setReleaseCountdown(value: ReleaseCountdown) {
  const json = JSON.stringify(value)
  await sql`
    INSERT INTO site_settings (key, value, updated_at) VALUES (${RELEASE_COUNTDOWN_KEY}, ${json}, now())
    ON CONFLICT (key) DO UPDATE SET value = EXCLUDED.value, updated_at = now()
  `
}

export function isCoverPath(pathname: string) {
  return pathname.startsWith(RELEASE_COVER_FOLDER) && !pathname.includes("..") && pathname.length < 200
}
