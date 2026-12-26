"use client"

import { useCallback, useState } from "react"
import { SubmissionCooldown } from "@/components/submission-cooldown"

const EMAIL_RE = /^[^\s@]+@[^\s@]+\.[^\s@]+$/
import Link from "next/link"
import { UploadCloud, CheckCircle2, Clock, Eye, Sparkles, Link2, FileAudio, Lock } from "lucide-react"
import { PageHeader } from "@/components/page-header"
import { SubmitForm } from "@/components/submit-form"
import { FileUploadForm } from "@/components/file-upload-form"
import { LineSelector } from "@/components/line-selector"
import { CheckoutDialog, type CheckoutSession } from "@/components/checkout-dialog"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { EMPTY_TRACK_DETAILS, type Track, type TrackDetails } from "@/components/track-types"
import { TrackDetailsFields } from "@/components/track-details-fields"
import { LINES, LINE_ORDER, formatPrice, type LineId } from "@/lib/lines"
import { isLineOpen, type QueueStatus } from "@/lib/queue-status"
import { rememberTrack } from "@/lib/my-tracks"
import {
  createCrownSkipSubmission,
  createFreeSubmission,
  createPaidSubmission,
} from "@/app/actions/submissions"
import { CrownSkipBanner } from "@/components/crown-skip-banner"

const GUIDELINES = [
  {
    icon: Eye,
    title: "Honest Reviews",
    body: "We rate what we hear. No pay-to-win praise — just a faster spot in line.",
  },
  {
    icon: Clock,
    title: "Lines Are Ordered",
    body: "Skip+ plays ahead of everyone, then Skip, then Boost, then the Free line.",
  },
  {
    icon: Sparkles,
    title: "Link Or File",
    body: "Paste from Spotify, YouTube, SoundCloud, or upload a WAV, MP3, or M4A.",
  },
]

interface CrownSkipInfo {
  crowned: boolean
  available: boolean
  resetsAt: string | null
}

export function SubmitClient({ status, crownSkip }: { status: QueueStatus; crownSkip: CrownSkipInfo }) {
  const [crownSkipAvailable, setCrownSkipAvailable] = useState(crownSkip.available)
  const useCrownSkipNow = crownSkipAvailable && status.skipsOpen
  const closedLines = LINE_ORDER.filter((id) => !isLineOpen(status, id))
  const firstOpenLine = LINE_ORDER.find((id) => isLineOpen(status, id)) ?? "free"
  const allClosed = closedLines.length === LINE_ORDER.length
  const [submitted, setSubmitted] = useState<{
    track: Track
    line: LineId
    bonus?: Track | null
    crown?: boolean
  } | null>(null)
  const [method, setMethod] = useState<"link" | "file">("link")
  const [line, setLine] = useState<LineId>(status.freeOpen ? "free" : firstOpenLine)
  const [pending, setPending] = useState(false)
  const [error, setError] = useState<string | null>(null)
  const [checkout, setCheckout] = useState<CheckoutSession | null>(null)
  const [pendingTrack, setPendingTrack] = useState<Track | null>(null)
  const [firstTrack, setFirstTrack] = useState<Track | null>(null)
  const [bonusTrack, setBonusTrack] = useState<Track | null>(null)
  const [details, setDetails] = useState<TrackDetails>(EMPTY_TRACK_DETAILS)
  const [firstDetails, setFirstDetails] = useState<TrackDetails>(EMPTY_TRACK_DETAILS)
  const [bonusDetails, setBonusDetails] = useState<TrackDetails>(EMPTY_TRACK_DETAILS)
  const [email, setEmail] = useState("")
  const [cooldownEndsAt, setCooldownEndsAt] = useState<string | null>(null)

  function toInput(track: Track, extra: TrackDetails) {
    return {
      trackId: track.id,
      url: track.url,
      title: track.title,
      submittedBy: track.submittedBy,
      source: track.source,
      audioPathname: track.audioPathname ?? null,
      notes: extra.notes.trim() || null,
      kind: extra.kind,
      isAi: extra.isAi,
      email: email.trim() || null,
    }
  }

  const clearCooldown = useCallback(() => setCooldownEndsAt(null), [])
  const freeBlocked = line === "free" && cooldownEndsAt !== null
  const freeNeedsEmail = line === "free" && !EMAIL_RE.test(email.trim())

  function handleLineChange(next: LineId) {
    setLine(next)
    setFirstTrack(null)
    setError(null)
  }

  async function startSkipPlusCheckout(track: Track, bonus: Track | null) {
    setError(null)
    setPending(true)
    try {
      const { clientSecret, sessionId, publishableKey } = await createPaidSubmission(
        toInput(track, firstDetails),
        "skipplus",
        bonus ? toInput(bonus, bonusDetails) : null,
      )
      rememberTrack(track.id, bonus?.id)
      setPendingTrack(track)
      setBonusTrack(bonus)
      setCheckout({
        clientSecret,
        sessionId,
        publishableKey,
        title: `${LINES.skipplus.name} — ${formatPrice(LINES.skipplus.priceInCents)}`,
      })
    } catch (err) {
      console.log("[v0] submission error:", (err as Error).message)
      setError("Something went wrong starting your submission. Please try again.")
    } finally {
      setPending(false)
    }
  }

  async function handleTrackReady(track: Track) {
    if (line === "skipplus") {
      setError(null)
      setFirstTrack(track)
      setFirstDetails(details)
      setBonusDetails(EMPTY_TRACK_DETAILS)
      return
    }
    setError(null)
    setPending(true)
    try {
      if (line === "free") {
        if (freeNeedsEmail) {
          setError("Enter your email to use the Free line.")
          return
        }
        const result = await createFreeSubmission(toInput(track, details))
        if (!result.ok) {
          if (result.error === "cooldown") setCooldownEndsAt(result.cooldownEndsAt)
          else if (result.error === "email") setError("Enter a valid email to use the Free line.")
          else setError("The Free line is closed right now.")
          return
        }
        rememberTrack(track.id)
        setSubmitted({ track, line })
        setDetails(EMPTY_TRACK_DETAILS)
      } else if (line === "skip" && useCrownSkipNow) {
        await createCrownSkipSubmission(toInput(track, details))
        setDetails(EMPTY_TRACK_DETAILS)
        rememberTrack(track.id)
        setCrownSkipAvailable(false)
        setSubmitted({ track, line, crown: true })
      } else {
        const { clientSecret, sessionId, publishableKey } = await createPaidSubmission(
          toInput(track, details),
          line,
        )
        rememberTrack(track.id)
        setPendingTrack(track)
        setCheckout({
          clientSecret,
          sessionId,
          publishableKey,
          title: `${LINES[line].name} — ${formatPrice(LINES[line].priceInCents)}`,
        })
      }
    } catch (err) {
      const message = (err as Error).message
      if (message.includes("crown skip")) {
        setCrownSkipAvailable(false)
        setError("Your free crown skip for this week is already used.")
      } else {
        setError("Something went wrong starting your submission. Please try again.")
      }
    } finally {
      setPending(false)
    }
  }

  function handlePaymentSuccess() {
    setCheckout(null)
    if (pendingTrack) {
      setSubmitted({ track: pendingTrack, line, bonus: bonusTrack })
      setPendingTrack(null)
      setBonusTrack(null)
      setFirstTrack(null)
      setDetails(EMPTY_TRACK_DETAILS)
    }
  }

  const paidLabel =
    line === "free"
      ? "Submit To Free Line"
      : line === "skipplus"
        ? "Next — Optional Second Song"
        : line === "skip" && useCrownSkipNow
          ? "Use Free Crown Skip"
          : `Pay ${formatPrice(LINES[line].priceInCents)} — ${LINES[line].shortName} Line`

  return (
    <>
      <PageHeader
        icon={UploadCloud}
        eyebrow="Drop your track"
        title="Submit A"
        accent="Track"
        description="Pick a line, paste a link or upload a file, and your track joins the live queue. Pay to skip ahead — or stay free and ride the wait."
      />

      <section className="mx-auto grid w-full max-w-5xl gap-8 px-4 py-12 sm:px-6 lg:grid-cols-[1.4fr_1fr]">
        <div className="rounded-3xl border border-border bg-card/80 p-6 shadow-2xl shadow-primary/10 sm:p-8">
          {submitted ? (
            <div className="flex flex-col items-center gap-4 py-8 text-center">
              <span className="flex size-14 items-center justify-center rounded-2xl bg-primary/15 text-primary">
                <CheckCircle2 className="size-7" aria-hidden="true" />
              </span>
              <h2 className="text-xl font-extrabold uppercase tracking-tight text-foreground">
                {submitted.line === "free" || submitted.crown ? "You're In The Queue" : "Payment Confirmed"}
              </h2>
              <p className="max-w-sm text-sm text-muted-foreground text-pretty">
                <span className="font-semibold text-foreground">{submitted.track.title}</span>
                {submitted.bonus ? (
                  <>
                    {" "}and{" "}
                    <span className="font-semibold text-foreground">{submitted.bonus.title}</span>{" "}
                    were added to the{" "}
                  </>
                ) : (
                  " was added to the "
                )}
                <span className="font-semibold text-primary">
                  {LINES[submitted.line].shortName} line
                </span>
                . Head to the queue to watch your spot.
              </p>
              <div className="flex flex-wrap items-center justify-center gap-3 pt-1">
                <Link href="/queue">
                  <Button size="sm" className="rounded-full text-xs font-bold uppercase tracking-wider">
                    View The Queue
                  </Button>
                </Link>
                <button
                  type="button"
                  onClick={() => {
                    setSubmitted(null)
                    setLine(status.freeOpen ? "free" : firstOpenLine)
                  }}
                  className="text-sm font-bold uppercase tracking-wider text-primary hover:underline"
                >
                  Submit another
                </button>
              </div>
            </div>
          ) : allClosed ? (
            <div className="flex flex-col items-center gap-3 py-10 text-center">
              <span className="flex size-14 items-center justify-center rounded-2xl bg-secondary text-muted-foreground">
                <Lock className="size-7" aria-hidden="true" />
              </span>
              <h2 className="text-xl font-extrabold uppercase tracking-tight text-foreground">
                The Queue Is Closed
              </h2>
              <p className="max-w-sm text-sm text-muted-foreground text-pretty">
                Submissions are paused right now. Check back when the next session opens.
              </p>
            </div>
          ) : firstTrack ? (
            <div className="flex flex-col gap-6">
              <div className="flex flex-col gap-2">
                <span className="text-xs font-bold uppercase tracking-wider text-primary">
                  Skip+ Bonus — Step 2 of 2
                </span>
                <h2 className="text-xl font-extrabold uppercase tracking-tight text-foreground text-balance">
                  Add A Second Song?
                </h2>
                <p className="text-sm leading-relaxed text-muted-foreground text-pretty">
                  Skip+ includes an optional second track. It plays in the Skip+ line right after{" "}
                  <span className="font-semibold text-foreground">{firstTrack.title}</span>. No extra charge.
                </p>
              </div>

              <div className="flex items-center justify-between gap-3 rounded-2xl border border-border bg-background/60 p-4">
                <div className="flex min-w-0 items-center gap-3">
                  <CheckCircle2 className="size-5 shrink-0 text-primary" aria-hidden="true" />
                  <div className="min-w-0">
                    <p className="truncate text-sm font-semibold text-foreground">{firstTrack.title}</p>
                    <p className="truncate text-xs text-muted-foreground">Song 1 · {firstTrack.submittedBy}</p>
                  </div>
                </div>
                <button
                  type="button"
                  onClick={() => setFirstTrack(null)}
                  disabled={pending}
                  className="shrink-0 text-xs font-bold uppercase tracking-wider text-primary hover:underline disabled:opacity-50"
                >
                  Change
                </button>
              </div>

              <div
                role="tablist"
                aria-label="Second song submission method"
                className="grid grid-cols-2 gap-1 rounded-full border border-border bg-background/60 p-1"
              >
                {(
                  [
                    { key: "link", label: "Paste a Link", icon: Link2 },
                    { key: "file", label: "Upload a File", icon: FileAudio },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={method === tab.key}
                    onClick={() => setMethod(tab.key)}
                    className={cn(
                      "flex items-center justify-center gap-2 rounded-full px-4 py-2 text-xs font-bold uppercase tracking-wider transition-colors",
                      method === tab.key
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <tab.icon className="size-4" aria-hidden="true" />
                    {tab.label}
                  </button>
                ))}
              </div>

              <TrackDetailsFields value={bonusDetails} onChange={setBonusDetails} />

              {method === "link" ? (
                <SubmitForm
                  key={`bonus-link-${firstTrack.id}`}
                  onSubmit={(bonus) => startSkipPlusCheckout(firstTrack, bonus)}
                  submitLabel={`Pay ${formatPrice(LINES.skipplus.priceInCents)} — Both Songs`}
                  pending={pending}
                />
              ) : (
                <FileUploadForm
                  key={`bonus-file-${firstTrack.id}`}
                  onSubmit={(bonus) => startSkipPlusCheckout(firstTrack, bonus)}
                  submitLabel={`Pay ${formatPrice(LINES.skipplus.priceInCents)} — Both Songs`}
                  pending={pending}
                />
              )}

              <div className="flex items-center gap-3">
                <div className="h-px flex-1 bg-border" />
                <span className="text-xs font-bold uppercase tracking-wider text-muted-foreground">or</span>
                <div className="h-px flex-1 bg-border" />
              </div>

              <Button
                type="button"
                variant="outline"
                disabled={pending}
                onClick={() => startSkipPlusCheckout(firstTrack, null)}
                className="rounded-full text-xs font-bold uppercase tracking-wider"
              >
                Continue With One Song
              </Button>

              {error ? (
                <p role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              ) : null}
            </div>
          ) : (
            <div className="flex flex-col gap-6">
              {crownSkip.crowned ? (
                <CrownSkipBanner
                  available={crownSkipAvailable}
                  skipsOpen={status.skipsOpen}
                  resetsAt={crownSkip.resetsAt}
                  selected={line === "skip"}
                  onUse={() => handleLineChange("skip")}
                />
              ) : null}

              <LineSelector value={line} onChange={handleLineChange} closedLines={closedLines} />

              <div className="h-px w-full bg-border" />

              <div
                role="tablist"
                aria-label="Submission method"
                className="grid grid-cols-2 gap-1 rounded-full border border-border bg-background/60 p-1"
              >
                {(
                  [
                    { key: "link", label: "Paste a Link", icon: Link2 },
                    { key: "file", label: "Upload a File", icon: FileAudio },
                  ] as const
                ).map((tab) => (
                  <button
                    key={tab.key}
                    type="button"
                    role="tab"
                    aria-selected={method === tab.key}
                    onClick={() => setMethod(tab.key)}
                    className={cn(
                      "flex items-center justify-center gap-2 rounded-full px-4 py-2 text-xs font-bold uppercase tracking-wider transition-colors",
                      method === tab.key
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground hover:text-foreground",
                    )}
                  >
                    <tab.icon className="size-4" aria-hidden="true" />
                    {tab.label}
                  </button>
                ))}
              </div>

              {freeBlocked && cooldownEndsAt ? (
                <SubmissionCooldown endsAt={cooldownEndsAt} onDone={clearCooldown} />
              ) : (
                <>
                  <TrackDetailsFields value={details} onChange={setDetails} />

                  {line === "free" ? (
                    <div className="flex flex-col gap-2">
                      <label htmlFor="submitter-email" className="text-sm font-medium text-foreground">
                        Email
                      </label>
                      <input
                        id="submitter-email"
                        type="email"
                        required
                        autoComplete="email"
                        maxLength={254}
                        value={email}
                        onChange={(e) => setEmail(e.target.value)}
                        placeholder="you@example.com"
                        className="h-10 w-full rounded-lg border border-input bg-background/60 px-3 text-sm text-foreground outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40"
                      />
                      <p className="text-xs leading-relaxed text-muted-foreground">
                        Free line: 2 songs per artist, then a {status.cooldownMinutes}-minute cooldown. Your email
                        is never shown publicly.
                      </p>
                    </div>
                  ) : null}

                  {method === "link" ? (
                    <SubmitForm onSubmit={handleTrackReady} submitLabel={paidLabel} pending={pending} />
                  ) : (
                    <FileUploadForm onSubmit={handleTrackReady} submitLabel={paidLabel} pending={pending} />
                  )}
                </>
              )}

              {error ? (
                <p role="alert" className="text-sm text-destructive">
                  {error}
                </p>
              ) : null}
            </div>
          )}
        </div>

        <ul className="flex flex-col gap-4">
          {GUIDELINES.map((g) => (
            <li
              key={g.title}
              className="flex items-start gap-3 rounded-2xl border border-border bg-card/50 p-5"
            >
              <span className="mt-0.5 flex size-9 shrink-0 items-center justify-center rounded-lg bg-primary/15 text-primary">
                <g.icon className="size-5" aria-hidden="true" />
              </span>
              <div className="min-w-0">
                <p className="text-sm font-semibold text-foreground">{g.title}</p>
                <p className="text-sm text-muted-foreground text-pretty">{g.body}</p>
              </div>
            </li>
          ))}
        </ul>
      </section>

      <CheckoutDialog
        session={checkout}
        onClose={() => setCheckout(null)}
        onSuccess={handlePaymentSuccess}
      />
    </>
  )
}
