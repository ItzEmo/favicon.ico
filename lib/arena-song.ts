export const MAX_ARENA_SONG_BYTES = 50 * 1024 * 1024
export const ARENA_SONG_EXTENSIONS = ["mp3", "m4a", "aac", "wav", "flac", "ogg"]
export const ARENA_SONG_PREFIX = "arena-song/"

export function isArenaSongPath(pathname: string) {
  return pathname.startsWith(ARENA_SONG_PREFIX) && !pathname.includes("..") && pathname.length < 200
}

export function arenaSongUrl(pathname: string) {
  return `/api/arena/song?p=${encodeURIComponent(pathname)}`
}
