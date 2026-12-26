"use client"

import { useEffect, useState } from "react"
import { Hourglass } from "lucide-react"

function formatRemaining(ms: number): string {
  const total = Math.max(0, Math.ceil(ms / 1000))
  const m = Math.floor(total / 60)
  const s = total % 60
  return `${m}:${s.toString().padStart(2, "0")}`
}

export function SubmissionCooldown({ endsAt, onDone }: { endsAt: string; onDone: () => void }) {
  const end = new Date(endsAt).getTime()
  const [now, setNow] = useState(() => Date.now())
  const remaining = end - now

  useEffect(() => {
    if (remaining <= 0) {
      onDone()
      return
    }
    const t = setTimeout(() => setNow(Date.now()), 1000)
    return () => clearTimeout(t)
  }, [remaining, onDone])

  return (
    <div
      role="status"
      className="flex flex-col items-center gap-3 rounded-2xl border border-accent/40 bg-accent/10 p-6 text-center"
    >
      <span className="flex size-12 items-center justify-center rounded-2xl bg-accent/20 text-accent">
        <Hourglass className="size-6" aria-hidden="true" />
      </span>
      <h3 className="text-sm font-extrabold uppercase tracking-wider text-foreground">Cooldown Active</h3>
      <p
        className="font-mono text-4xl font-bold tabular-nums text-foreground"
        aria-label={`${Math.ceil(Math.max(0, remaining) / 60000)} minutes remaining`}
      >
        {formatRemaining(remaining)}
      </p>
      <p className="max-w-xs text-sm leading-relaxed text-muted-foreground text-pretty">
        You&apos;ve sent 2 free songs. You can submit to the Free line again when the timer runs out — or skip
        the wait with a paid line.
      </p>
    </div>
  )
}
