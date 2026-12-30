"use server"

import { revalidatePath } from "next/cache"
import { del } from "@vercel/blob"
import { sql } from "@/lib/db"
import { ADMIN_EMAIL, requireAdmin, signInAdmin, signOutAdmin } from "@/lib/admin-auth"

export type AdminLoginState = { ok: boolean; error?: string }

export async function adminLogin(
  _prev: AdminLoginState,
  formData: FormData,
): Promise<AdminLoginState> {
  const email = String(formData.get("email") ?? "")
  const password = String(formData.get("password") ?? "")
  const ok = await signInAdmin(email, password)
  if (!ok) return { ok: false, error: "Incorrect email or password." }
  return { ok: true }
}

export async function adminLogout(): Promise<void> {
  await signOutAdmin()
  revalidatePath("/admin")
}

// Ban an account: flag it and end every active session so they're signed out
// immediately. The sign-in hook in lib/auth.ts keeps them from coming back.
export async function banUser(userId: string, reason: string): Promise<void> {
  await requireAdmin()
  const id = String(userId ?? "")
  const cleanReason = String(reason ?? "").trim().slice(0, 200) || null
  const rows = (await sql`
    SELECT email FROM public."user" WHERE id = ${id} LIMIT 1
  `) as { email: string }[]
  if (!rows[0]) throw new Error("Account not found")
  if (rows[0].email.toLowerCase() === ADMIN_EMAIL) throw new Error("You can't ban the admin account")

  await sql`
    UPDATE public."user"
    SET banned = true, ban_reason = ${cleanReason}, banned_at = now()
    WHERE id = ${id}
  `
  await sql`DELETE FROM public.session WHERE "userId" = ${id}`
  revalidatePath("/admin", "layout")
}

export async function unbanUser(userId: string): Promise<void> {
  await requireAdmin()
  await sql`
    UPDATE public."user"
    SET banned = false, ban_reason = NULL, banned_at = NULL
    WHERE id = ${String(userId ?? "")}
  `
  revalidatePath("/admin", "layout")
}

// Permanently remove a track from the queue (and delete its stored audio).
export async function removeTrack(trackId: string): Promise<void> {
  await requireAdmin()
  const rows = (await sql`
    SELECT audio_pathname FROM submissions WHERE track_id = ${trackId}
  `) as { audio_pathname: string | null }[]
  const pathname = rows[0]?.audio_pathname
  if (pathname) {
    try {
      await del(pathname)
    } catch (err) {
      console.log("[v0] blob delete error:", (err as Error).message)
    }
  }
  await sql`DELETE FROM submissions WHERE track_id = ${trackId}`
  revalidatePath("/admin")
  revalidatePath("/queue")
}

// Roll Call: remove a chosen set of waiting tracks (and their stored audio).
// Only 'active' rows are touched, so the on-air track and History are safe
// even if a stale selection includes them.
export async function removeTracks(trackIds: string[]): Promise<number> {
  await requireAdmin()
  if (!Array.isArray(trackIds)) return 0
  const ids = [
    ...new Set(trackIds.filter((id): id is string => typeof id === "string" && id.length > 0 && id.length <= 200)),
  ].slice(0, 500)
  if (ids.length === 0) return 0
  const rows = (await sql`
    DELETE FROM submissions
    WHERE status = 'active' AND track_id = ANY(${ids})
    RETURNING audio_pathname
  `) as { audio_pathname: string | null }[]
  const pathnames = rows.flatMap((r) => (r.audio_pathname ? [r.audio_pathname] : []))
  if (pathnames.length > 0) {
    try {
      await del(pathnames)
    } catch (err) {
      console.log("[v0] blob delete error:", (err as Error).message)
    }
  }
  revalidatePath("/admin")
  revalidatePath("/queue")
  return rows.length
}

// Remove every waiting track (and its stored audio). The on-air track and
// History are left alone.
export async function clearQueue(): Promise<number> {
  await requireAdmin()
  const rows = (await sql`
    DELETE FROM submissions WHERE status = 'active'
    RETURNING audio_pathname
  `) as { audio_pathname: string | null }[]
  const pathnames = rows.flatMap((r) => (r.audio_pathname ? [r.audio_pathname] : []))
  if (pathnames.length > 0) {
    try {
      await del(pathnames)
    } catch (err) {
      console.log("[v0] blob delete error:", (err as Error).message)
    }
  }
  revalidatePath("/admin")
  revalidatePath("/queue")
  return rows.length
}

// Send a previously played track back into the queue, at the end of its line.
export async function requeueTrack(trackId: string): Promise<void> {
  await requireAdmin()
  await sql`
    UPDATE submissions SET status = 'active', entered_at = now()
    WHERE track_id = ${trackId} AND status = 'played'
  `
  revalidatePath("/admin")
  revalidatePath("/queue")
}

// Strip a track's Skip/Skip+/Boost line (back to Free at its original
// submission spot) or just its Boosted tag. Any Free Skip win on it is voided.
export async function removeTrackTag(trackId: string, tag: "line" | "boost"): Promise<void> {
  await requireAdmin()
  const id = String(trackId ?? "").slice(0, 200)
  if (!id) return
  if (tag === "line") {
    await sql`
      UPDATE submissions
      SET line = 'free', entered_at = created_at, boost_cents = 0, boosted = FALSE, boosted_at = NULL
      WHERE track_id = ${id} AND status IN ('active', 'playing') AND line <> 'free'
    `
    await sql`UPDATE skip_spins SET cleared = TRUE, revoked = TRUE WHERE track_id = ${id} AND NOT cleared`
  } else if (tag === "boost") {
    await sql`
      UPDATE submissions
      SET boost_cents = 0, boosted = FALSE, boosted_at = NULL,
          line = CASE WHEN line = 'boost' THEN 'free' ELSE line END,
          entered_at = CASE WHEN line = 'boost' THEN created_at ELSE entered_at END
      WHERE track_id = ${id} AND status IN ('active', 'playing')
    `
  } else {
    return
  }
  revalidatePath("/admin")
  revalidatePath("/queue")
}

// Swap a track between the Skip and Boost lines. Skip+ is never set or
// changed here; the track keeps its entry time within the new line.
export async function setTrackLine(trackId: string, line: "skip" | "boost"): Promise<void> {
  await requireAdmin()
  const id = String(trackId ?? "").slice(0, 200)
  if (!id || (line !== "skip" && line !== "boost")) return
  await sql`
    UPDATE submissions SET line = ${line}
    WHERE track_id = ${id} AND status IN ('active', 'playing') AND line IN ('skip', 'boost')
  `
  revalidatePath("/admin")
  revalidatePath("/queue")
}

// Put a queued track on air. Whatever was playing goes back into the queue
// at its original position (its line/boost/entry keys are untouched).
export async function playTrack(trackId: string): Promise<void> {
  await requireAdmin()
  await sql`UPDATE submissions SET status = 'active' WHERE status = 'playing' AND track_id <> ${trackId}`
  await sql`
    UPDATE submissions SET status = 'playing', played_at = now()
    WHERE track_id = ${trackId} AND status IN ('active', 'playing')
  `
  revalidatePath("/admin")
  revalidatePath("/queue")
}

// Finish the on-air track and put the top of the queue on air.
export async function finishAndPlayNext(): Promise<void> {
  await requireAdmin()
  // Finished tracks are kept as 'played' so they show in the admin History.
  await sql`UPDATE submissions SET status = 'played' WHERE status = 'playing'`

  await sql`
    UPDATE submissions SET status = 'playing', played_at = now()
    WHERE track_id = (
      SELECT track_id FROM submissions
      WHERE status = 'active'
      ORDER BY
        CASE line WHEN 'skipplus' THEN 0 WHEN 'skip' THEN 1 WHEN 'boost' THEN 2 ELSE 3 END ASC,
        boost_cents DESC,
        boosted_at ASC NULLS LAST,
        entered_at ASC NULLS LAST,
        created_at ASC
      LIMIT 1
    )
  `
  revalidatePath("/admin")
  revalidatePath("/queue")
}

interface PositionRow {
  track_id: string
  line: string
  boost_cents: number
  boosted: boolean
  boosted_at: string | null
  entered_at: string | null
}

// Move a track up or down by swapping its queue position (line, boost total,
// boost time, entry time) with its neighbor in the live ordering.
export async function moveTrack(trackId: string, direction: "up" | "down"): Promise<void> {
  await requireAdmin()
  await swapWithNeighbor(trackId, direction)
  revalidatePath("/admin")
  revalidatePath("/queue")
}

// Drag-and-drop: move a track to an exact spot in "Up next" by walking it
// one swap at a time, so every track it passes keeps its relative order.
export async function reorderTrack(trackId: string, toIndex: number): Promise<void> {
  await requireAdmin()
  if (!Number.isInteger(toIndex) || toIndex < 0) return
  const rows = (await sql`
    SELECT track_id FROM submissions
    WHERE status = 'active'
    ORDER BY
      CASE line WHEN 'skipplus' THEN 0 WHEN 'skip' THEN 1 WHEN 'boost' THEN 2 ELSE 3 END ASC,
      boost_cents DESC,
      boosted_at ASC NULLS LAST,
      entered_at ASC NULLS LAST,
      created_at ASC
  `) as { track_id: string }[]
  const fromIndex = rows.findIndex((r) => r.track_id === trackId)
  if (fromIndex === -1) return
  const target = Math.min(toIndex, rows.length - 1)
  const steps = Math.abs(target - fromIndex)
  const direction = target < fromIndex ? "up" : "down"
  for (let i = 0; i < steps; i++) {
    await swapWithNeighbor(trackId, direction)
  }
  revalidatePath("/admin")
  revalidatePath("/queue")
}

async function swapWithNeighbor(trackId: string, direction: "up" | "down"): Promise<void> {
  const rows = (await sql`
    SELECT track_id, line, boost_cents, boosted, boosted_at, entered_at
    FROM submissions
    WHERE status = 'active'
    ORDER BY
      CASE line WHEN 'skipplus' THEN 0 WHEN 'skip' THEN 1 WHEN 'boost' THEN 2 ELSE 3 END ASC,
      boost_cents DESC,
      boosted_at ASC NULLS LAST,
      entered_at ASC NULLS LAST,
      created_at ASC
  `) as PositionRow[]

  const index = rows.findIndex((r) => r.track_id === trackId)
  if (index === -1) return
  const neighborIndex = direction === "up" ? index - 1 : index + 1
  if (neighborIndex < 0 || neighborIndex >= rows.length) return

  const a = rows[index]
  const b = rows[neighborIndex]
  // If both share identical ordering keys a plain swap changes nothing, so
  // nudge the moved track's entry time by 1ms in the requested direction.
  const sameKeys =
    a.line === b.line &&
    a.boost_cents === b.boost_cents &&
    String(a.boosted_at) === String(b.boosted_at) &&
    String(a.entered_at) === String(b.entered_at)
  const nudgeMs = sameKeys ? (direction === "up" ? -1 : 1) : 0

  await sql`
    UPDATE submissions
    SET line = ${b.line}, boost_cents = ${b.boost_cents}, boosted = ${b.boosted},
        boosted_at = ${b.boosted_at},
        entered_at = COALESCE(${b.entered_at}::timestamptz, now()) + make_interval(secs => ${nudgeMs} / 1000.0)
    WHERE track_id = ${a.track_id}
  `
  await sql`
    UPDATE submissions
    SET line = ${a.line}, boost_cents = ${a.boost_cents}, boosted = ${a.boosted},
        boosted_at = ${a.boosted_at}, entered_at = ${a.entered_at}
    WHERE track_id = ${b.track_id}
  `
}
