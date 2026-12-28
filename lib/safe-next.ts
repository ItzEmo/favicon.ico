// Only same-site paths are allowed so a crafted ?next= link can't bounce
// someone to another domain after they sign in.
export function safeNext(value: string | null | undefined): string | null {
  if (!value || value.length > 200) return null
  if (!value.startsWith("/") || value.startsWith("//") || value.includes("\\")) return null
  if (/[\u0000-\u001f]/.test(value)) return null
  return value
}

export function withNext(path: string, next: string | null): string {
  return next ? `${path}?next=${encodeURIComponent(next)}` : path
}
