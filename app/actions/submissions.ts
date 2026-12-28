"use server"

import { revalidatePath } from "next/cache"
import { headers } from "next/headers"
import { after } from "next/server"
import { sql } from "@/lib/db"
import { purgePlayedHistory } from "@/lib/guest-cleanup"
import { auth } from "@/lib/auth"
import { CHECKOUT_PAYMENT_METHODS, checkoutReturnUrl, stripe } from "@/lib/stripe"
import { applyPaidSession } from "@/lib/apply-payment"
import { getQueueStatus, type QueueStatus } from "@/lib/queue-settings"
import { LINES, type LineId, isLineId } from "@/lib/lines"
import { claimCrownSkip, releaseCrownSkip } from "@/lib/crown-skip"
import {
  FREE_SUBMISSION_LIMIT,
  getCooldownEndsAt,
  getSubmitterIpHash,
  normalizeArtist,
} from "@/lib/submission-limit"
import { type CatalogKey, catalogKeyForLine, getCatalogPriceId } from "@/lib/stripe-catalog"
import { NOTES_MAX, type QueueItem, type Source, type TrackKind } from "@/components/track-types"

interface NewSubmissionInput {
  trackId: string
  url: string
  title: string
  submittedBy: string
  source: Source
  audioPathname?: string | null
  notes?: string | null
  kind?: TrackKind | null
  isAi?: boolean
  email?: string | null
}

export type FreeSubmissionResult =
  | { ok: true }
  | { ok: false; error: "cooldown"; cooldownEndsAt: string }
  | { ok: false; error: "closed" | "email" }

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/

function sanitizeEmail(raw: unknown): string | null {
  const email = String(raw ?? "").trim().toLowerCase()
  if (!email) return null
  if (email.length > 254 || !EMAIL_RE.test(email)) throw new Error("Invalid email")
  return email
}

interface CheckoutResult {
  clientSecret: string
  sessionId: string
  publishableKey: string
}

const SOURCES: Source[] = ["spotify", "soundcloud", "youtube", "apple", "bandcamp", "link"]
const UUID_RE = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i

// Server-side validation: never trust what the browser sends.
function sanitizeSubmission(input: NewSubmissionInput): NewSubmissionInput {
  const trackId = String(input.trackId ?? "")
  if (!UUID_RE.test(trackId)) throw new Error("Invalid track id")

  const url = String(input.url ?? "").trim()
  const title = String(input.title ?? "").trim()
  const submittedBy = String(input.submittedBy ?? "").trim()
  if (!url || url.length > 500) throw new Error("Invalid track link")
  if (!title || title.length > 200) throw new Error("Track title is required")
  if (!submittedBy || submittedBy.length > 80) throw new Error("Artist name is required")

  const source = SOURCES.includes(input.source) ? input.source : "link"
  const audioPathname = input.audioPathname ? String(input.audioPathname) : null
  if (audioPathname && (!audioPathname.startsWith("submissions/") || audioPathname.length > 300)) {
    throw new Error("Invalid audio file")
  }

  const notesRaw = String(input.notes ?? "").trim()
  if (notesRaw.length > NOTES_MAX) throw new Error("Notes are too long")
  const notes = notesRaw || null
  const kind: TrackKind | null = input.kind === "demo" || input.kind === "mix" ? input.kind : null
  const isAi = input.isAi === true

  const email = sanitizeEmail(input.email)

  return { trackId, url, title, submittedBy, source, audioPathname, notes, kind, isAi, email }
}

// Submitting doesn't require an account, but signed-in artists get their
// songs linked so they show up on their Account page.
async function getSessionUserId(): Promise<string | null> {
  const session = await auth.api.getSession({ headers: await headers() }).catch(() => null)
  return session?.user.id ?? null
}

const LINE_PRIORITY: Record<LineId, number> = { skipplus: 0, skip: 1, boost: 2, free: 3 }

async function getActiveTrackLine(trackId: string): Promise<LineId | null> {
  const rows = (await sql`
    SELECT line FROM submissions WHERE track_id = ${trackId} AND status = 'active' LIMIT 1
  `) as { line: string }[]
  const line = rows[0]?.line
  return line && isLineId(line) ? line : null
}

// The live queue: Skip+ > Skip > Boost (top of Free) > Free. Within a line,
// more boost paid ranks higher; ties go to whoever boosted first, then to
// whoever entered the line first. A later boost never passes an earlier one.
export async function getQueue(): Promise<QueueItem[]> {
  const rows = (await sql`
    SELECT s.track_id, s.url, s.title, s.submitted_by, s.source, s.line, s.boosted, s.created_at,
           s.audio_pathname, s.user_id,
           (COALESCE(u.crowned, false) OR EXISTS (
             SELECT 1 FROM "user" cu
             WHERE cu.crowned AND s.submitter_email IS NOT NULL AND lower(cu.email) = s.submitter_email
           )) AS crowned,
           s.notes, s.track_kind, s.is_ai
    FROM submissions s
    LEFT JOIN "user" u ON u.id = s.user_id
    WHERE s.status = 'active'
    ORDER BY
      CASE s.line WHEN 'skipplus' THEN 0 WHEN 'skip' THEN 1 WHEN 'boost' THEN 2 ELSE 3 END ASC,
      s.boost_cents DESC,
      s.boosted_at ASC NULLS LAST,
      s.entered_at ASC NULLS LAST,
      s.created_at ASC
  `) as Record<string, unknown>[]

  return rows.map(toQueueItem)
}

// The track the DJ has put on air. It's held outside the queue (status
// 'playing'), so no Skip+/Skip purchase can ever displace it — paid lines
// always line up underneath Now Playing.
export async function getNowPlaying(): Promise<QueueItem | null> {
  const rows = (await sql`
    SELECT s.track_id, s.url, s.title, s.submitted_by, s.source, s.line, s.boosted, s.created_at,
           s.audio_pathname, s.user_id,
           (COALESCE(u.crowned, false) OR EXISTS (
             SELECT 1 FROM "user" cu
             WHERE cu.crowned AND s.submitter_email IS NOT NULL AND lower(cu.email) = s.submitter_email
           )) AS crowned,
           s.notes, s.track_kind, s.is_ai
    FROM submissions s
    LEFT JOIN "user" u ON u.id = s.user_id
    WHERE s.status = 'playing'
    ORDER BY s.played_at DESC NULLS LAST
    LIMIT 1
  `) as Record<string, unknown>[]
  return rows[0] ? toQueueItem(rows[0]) : null
}

function toQueueItem(r: Record<string, unknown>): QueueItem {
  return {
    trackId: r.track_id as string,
    url: r.url as string,
    title: r.title as string,
    submittedBy: r.submitted_by as string,
    source: r.source as Source,
    line: r.line as QueueItem["line"],
    boosted: r.boosted as boolean,
    createdAt: new Date(r.created_at as string).toISOString(),
    audioPathname: (r.audio_pathname as string | null) ?? null,
    userId: (r.user_id as string | null) ?? null,
    crowned: Boolean(r.crowned),
    notes: (r.notes as string | null) ?? null,
    kind: (r.track_kind as TrackKind | null) ?? null,
    isAi: Boolean(r.is_ai),
  }
}

export async function getPublicQueueStatus(): Promise<QueueStatus> {
  return getQueueStatus()
}

// Free line: no payment, goes live immediately. Each artist name, email, and
// IP gets 2 free songs, then a cooldown the admin sets (15 minutes by default).
export async function createFreeSubmission(raw: NewSubmissionInput): Promise<FreeSubmissionResult> {
  const status = await getQueueStatus()
  if (!status.freeOpen) return { ok: false, error: "closed" }
  const input = sanitizeSubmission(raw)
  if (!input.email) return { ok: false, error: "email" }
  const userId = await getSessionUserId()
  const id = {
    artist: normalizeArtist(input.submittedBy),
    email: input.email,
    ipHash: await getSubmitterIpHash(),
  }
  const minutes = status.cooldownMinutes

  // One lock serializes free submissions so two quick requests can't both
  // slip in under the limit.
  const [, inserted] = (await sql.transaction([
    sql`SELECT pg_advisory_xact_lock(hashtext('free-submission-limit'))`,
    sql`
      INSERT INTO submissions (track_id, url, title, submitted_by, source, line, status, audio_pathname, entered_at, user_id, notes, track_kind, is_ai, submitter_email, submitter_ip_hash, counts_toward_limit)
      SELECT ${input.trackId}, ${input.url}, ${input.title}, ${input.submittedBy}, ${input.source}, 'free', 'active', ${input.audioPathname ?? null}, now(), ${userId}, ${input.notes ?? null}, ${input.kind ?? null}, ${input.isAi ?? false}, ${id.email}, ${id.ipHash}, true
      WHERE NOT EXISTS (
        SELECT 1 FROM (
          SELECT created_at FROM submissions
          WHERE counts_toward_limit
            AND (lower(submitted_by) = ${id.artist}
              OR submitter_email = ${id.email}
              OR (${id.ipHash}::text IS NOT NULL AND submitter_ip_hash = ${id.ipHash}))
          ORDER BY created_at DESC
          LIMIT ${FREE_SUBMISSION_LIMIT}
        ) recent
        HAVING count(*) >= ${FREE_SUBMISSION_LIMIT}
          AND max(created_at) - min(created_at) <= make_interval(mins => ${minutes})
          AND now() < max(created_at) + make_interval(mins => ${minutes})
      )
      ON CONFLICT (track_id) DO NOTHING
      RETURNING track_id
    `,
  ])) as [unknown, { track_id: string }[]]

  if (inserted.length === 0) {
    const cooldownEndsAt = await getCooldownEndsAt(id, minutes)
    if (cooldownEndsAt) return { ok: false, error: "cooldown", cooldownEndsAt }
  }

  revalidatePath("/queue")
  after(() => purgePlayedHistory().catch(() => {}))
  return { ok: true }
}

// Crowned accounts get one free Skip-line submission per week.
export async function createCrownSkipSubmission(raw: NewSubmissionInput): Promise<void> {
  if (!(await getQueueStatus()).skipsOpen) throw new Error("Skips are closed")
  const input = sanitizeSubmission(raw)
  const userId = await getSessionUserId()
  if (!userId) throw new Error("Sign in to use your crown skip")

  if (!(await claimCrownSkip(userId, input.trackId))) {
    throw new Error("Your free crown skip for this week is already used")
  }

  const inserted = (await sql`
    INSERT INTO submissions (track_id, url, title, submitted_by, source, line, status, audio_pathname, entered_at, user_id, notes, track_kind, is_ai, submitter_email)
    VALUES (${input.trackId}, ${input.url}, ${input.title}, ${input.submittedBy}, ${input.source}, 'skip', 'active', ${input.audioPathname ?? null}, now(), ${userId}, ${input.notes ?? null}, ${input.kind ?? null}, ${input.isAi ?? false}, ${input.email})
    ON CONFLICT (track_id) DO NOTHING
    RETURNING track_id
  `) as { track_id: string }[]
  if (inserted.length === 0) {
    await releaseCrownSkip(userId, input.trackId)
    throw new Error("This submission already exists")
  }

  revalidatePath("/queue")
  revalidatePath("/submit")
}

// Paid line (skip / skip+): store the track as pending, then open Checkout.
// The track only becomes visible in the queue after payment is confirmed.
// A Skip+ purchase may include one optional bonus track, which joins the
// Skip+ line right behind the first track when payment is confirmed.
export async function createPaidSubmission(
  raw: NewSubmissionInput,
  line: LineId,
  rawBonus?: NewSubmissionInput | null,
): Promise<CheckoutResult> {
  if (!isLineId(line) || line === "free") {
    throw new Error("Invalid paid line")
  }
  if (rawBonus && line !== "skipplus") throw new Error("Only Skip+ includes a second song")
  const input = sanitizeSubmission(raw)
  const bonus = rawBonus ? sanitizeSubmission(rawBonus) : null
  if (bonus && bonus.trackId === input.trackId) throw new Error("Invalid second song")
  const userId = await getSessionUserId()

  const inserted = (await sql`
    INSERT INTO submissions (track_id, url, title, submitted_by, source, line, status, audio_pathname, user_id, notes, track_kind, is_ai, submitter_email)
    VALUES (${input.trackId}, ${input.url}, ${input.title}, ${input.submittedBy}, ${input.source}, ${line}, 'pending', ${input.audioPathname ?? null}, ${userId}, ${input.notes ?? null}, ${input.kind ?? null}, ${input.isAi ?? false}, ${input.email})
    ON CONFLICT (track_id) DO NOTHING
    RETURNING track_id
  `) as { track_id: string }[]
  if (inserted.length === 0) throw new Error("This submission already exists")

  if (bonus) {
    const bonusInserted = (await sql`
      INSERT INTO submissions (track_id, url, title, submitted_by, source, line, status, audio_pathname, user_id, notes, track_kind, is_ai, submitter_email)
      VALUES (${bonus.trackId}, ${bonus.url}, ${bonus.title}, ${bonus.submittedBy}, ${bonus.source}, ${line}, 'pending', ${bonus.audioPathname ?? null}, ${userId}, ${bonus.notes ?? null}, ${bonus.kind ?? null}, ${bonus.isAi ?? false}, ${bonus.email ?? input.email})
      ON CONFLICT (track_id) DO NOTHING
      RETURNING track_id
    `) as { track_id: string }[]
    if (bonusInserted.length === 0) throw new Error("This submission already exists")
  }

  const label = bonus
    ? `"${input.title}" + "${bonus.title}" by ${input.submittedBy}`
    : `"${input.title}" by ${input.submittedBy}`

  return createCheckout({
    catalogKey: catalogKeyForLine(line),
    description: `${LINES[line].shortName} line — ${label}`,
    trackId: input.trackId,
    metadata: {
      trackId: input.trackId,
      ...(bonus ? { bonusTrackId: bonus.trackId } : {}),
      action: "submit",
      line,
      title: input.title.slice(0, 200),
      artist: input.submittedBy,
    },
  })
}

async function getTrackLabel(trackId: string): Promise<{ title: string; artist: string }> {
  const rows = (await sql`
    SELECT title, submitted_by FROM submissions WHERE track_id = ${trackId} LIMIT 1
  `) as { title: string; submitted_by: string }[]
  return { title: rows[0]?.title ?? "Unknown", artist: rows[0]?.submitted_by ?? "Unknown" }
}

// Skip button in the queue: pay to move an existing track up into a paid line.
export async function createSkipCheckout(
  trackId: string,
  line: LineId,
): Promise<CheckoutResult> {
  if (!isLineId(line) || line === "free") {
    throw new Error("Invalid skip line")
  }
  const current = await getActiveTrackLine(trackId)
  if (!current) throw new Error("Track is not in the queue")
  if (LINE_PRIORITY[line] >= LINE_PRIORITY[current]) {
    throw new Error("Track is already in this line or higher")
  }
  const { title, artist } = await getTrackLabel(trackId)
  return createCheckout({
    catalogKey: catalogKeyForLine(line),
    description: `Upgrade to ${LINES[line].shortName} line — "${title}" by ${artist}`,
    trackId,
    metadata: { trackId, action: "skip", line, title: title.slice(0, 200), artist },
  })
}

// $5 boost: lifts a track within its line. A second boost on a Free-line
// boost moves the track into the Skip line.
export async function createBoostCheckout(trackId: string): Promise<CheckoutResult> {
  const current = await getActiveTrackLine(trackId)
  if (!current) throw new Error("Track is not in the queue")
  const { title, artist } = await getTrackLabel(trackId)
  const label = current === "boost" ? "Second boost (to Skip line)" : "Queue boost"
  return createCheckout({
    catalogKey: "queue_boost",
    description: `${label} — "${title}" by ${artist}`,
    trackId,
    metadata: { trackId, action: "boost", title: title.slice(0, 200), artist },
  })
}

async function createCheckout(opts: {
  catalogKey: CatalogKey
  description: string
  trackId: string
  metadata: Record<string, string>
}): Promise<CheckoutResult> {
  if (!(await getQueueStatus()).skipsOpen) throw new Error("Skips are closed")
  const price = await getCatalogPriceId(opts.catalogKey)
  const session = await stripe.checkout.sessions.create({
    ui_mode: "embedded_page",
    redirect_on_completion: "if_required",
    return_url: await checkoutReturnUrl("/queue"),
    mode: "payment",
    payment_method_types: CHECKOUT_PAYMENT_METHODS,
    line_items: [{ price, quantity: 1 }],
    client_reference_id: opts.trackId,
    metadata: opts.metadata,
    payment_intent_data: {
      description: opts.description.slice(0, 500),
      metadata: opts.metadata,
    },
  })

  if (!session.client_secret) {
    throw new Error("Failed to create checkout session")
  }

  // Dynamic lookup so the bundler can't freeze a stale NEXT_PUBLIC_ value at build time.
  const keyName = "NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY"
  const publishableKey = process.env[keyName]
  if (!publishableKey) {
    throw new Error("Stripe publishable key is not configured")
  }

  return { clientSecret: session.client_secret, sessionId: session.id, publishableKey }
}

// Server-side confirmation. Called when embedded Checkout completes and also
// (idempotently) by the Stripe webhook. It re-fetches the session from Stripe
// so a paid status can never be faked from the client.
export async function confirmPayment(sessionId: string): Promise<{ ok: boolean }> {
  if (typeof sessionId !== "string" || !sessionId.startsWith("cs_")) return { ok: false }
  const session = await stripe.checkout.sessions.retrieve(sessionId)
  const ok = await applyPaidSession(session)
  revalidatePath("/queue")
  if (session.metadata?.action === "arena_entry") {
    revalidatePath("/arena")
    revalidatePath("/admin")
  }
  return { ok }
}
