"use client"

import { useOptimistic, useTransition } from "react"
import { ChevronDown } from "lucide-react"
import { useSWRConfig } from "swr"
import { cn } from "@/lib/utils"
import { setQueueLineOpen, setSubmissionCooldown } from "@/app/actions/queue-settings"
import { COOLDOWN_MAX, COOLDOWN_MIN, COOLDOWN_STEP, type QueueStatus } from "@/lib/queue-status"

const COOLDOWN_OPTIONS = Array.from(
  { length: (COOLDOWN_MAX - COOLDOWN_MIN) / COOLDOWN_STEP + 1 },
  (_, i) => COOLDOWN_MIN + i * COOLDOWN_STEP,
)

const ROWS = [
  { key: "free", field: "freeOpen", label: "Free Line", note: "New free submissions." },
  { key: "skips", field: "skipsOpen", label: "Skips", note: "Skip+, Skip, Boost lines, upgrades and boosts." },
] as const

export function AdminQueueSwitches({ status }: { status: QueueStatus }) {
  const [optimistic, setOptimistic] = useOptimistic(status)
  const [, startTransition] = useTransition()
  const { mutate } = useSWRConfig()

  return (
    <div className="mb-4 grid gap-3 sm:grid-cols-2">
      {ROWS.map(({ key, field, label, note }) => {
        const open = optimistic[field]
        const id = `queue-switch-${key}`
        return (
          <div
            key={key}
            className="flex items-center justify-between gap-4 rounded-2xl border border-border bg-card p-4"
          >
            <div className="flex min-w-0 flex-col gap-0.5">
              <label htmlFor={id} className="text-sm font-bold uppercase tracking-wide text-foreground">
                {label}
              </label>
              <p className="text-xs text-muted-foreground">
                <span className={open ? "font-semibold text-primary" : "font-semibold text-destructive"}>
                  {open ? "Open" : "Closed"}
                </span>{" "}
                · {note}
              </p>
            </div>
            <button
              id={id}
              type="button"
              role="switch"
              aria-checked={open}
              onClick={() =>
                startTransition(async () => {
                  setOptimistic({ ...optimistic, [field]: !open })
                  await setQueueLineOpen(key, !open)
                  await mutate("/api/queue/status")
                })
              }
              className={cn(
                "relative inline-flex h-7 w-12 shrink-0 items-center rounded-full border transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary/50",
                open ? "border-primary bg-primary" : "border-border bg-secondary",
              )}
            >
              <span className="sr-only">{open ? `Close ${label}` : `Open ${label}`}</span>
              <span
                aria-hidden="true"
                className={cn(
                  "size-5 rounded-full bg-background shadow transition-transform",
                  open ? "translate-x-6" : "translate-x-1",
                )}
              />
            </button>
          </div>
        )
      })}

      <div className="flex flex-col gap-3 rounded-2xl border border-border bg-card p-4 sm:col-span-2 sm:flex-row sm:items-center sm:justify-between">
        <div className="flex min-w-0 flex-col gap-0.5">
          <label htmlFor="queue-cooldown" className="text-sm font-bold uppercase tracking-wide text-foreground">
            Free Line Cooldown
          </label>
          <p className="text-xs text-muted-foreground">
            After 2 free songs from the same artist name, email, or IP, they wait{" "}
            <span className="font-semibold text-primary">{optimistic.cooldownMinutes} minutes</span>.
          </p>
        </div>
        <div className="relative shrink-0">
          <select
            id="queue-cooldown"
            value={optimistic.cooldownMinutes}
            onChange={(e) => {
              const minutes = Number(e.target.value)
              startTransition(async () => {
                setOptimistic({ ...optimistic, cooldownMinutes: minutes })
                await setSubmissionCooldown(minutes)
                await mutate("/api/queue/status")
              })
            }}
            className="h-10 appearance-none rounded-xl border border-border bg-card/80 py-2 pl-3 pr-9 text-sm font-semibold text-foreground shadow-sm outline-none transition-colors hover:border-primary/50 focus-visible:border-primary focus-visible:ring-2 focus-visible:ring-primary/40 [color-scheme:dark]"
          >
            {COOLDOWN_OPTIONS.map((m) => (
              <option key={m} value={m} className="bg-card text-card-foreground">
                {m} minutes
              </option>
            ))}
          </select>
          <ChevronDown
            aria-hidden="true"
            className="pointer-events-none absolute right-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground"
          />
        </div>
      </div>
    </div>
  )
}
