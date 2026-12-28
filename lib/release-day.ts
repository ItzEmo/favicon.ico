export const RELEASE_DAY_MS = 86_400_000

export function isReleaseDayOver(endsAt: string, now = Date.now()) {
  return now >= new Date(endsAt).getTime() + RELEASE_DAY_MS
}
