"use client"

import { useEffect, useId, useRef, useState } from "react"
import { Trophy } from "lucide-react"
import { Button } from "@/components/ui/button"
import { ARENA_ENTRY_CENTS, ARENA_POT_PERCENT, formatUsd } from "@/lib/arena-types"

interface ArenaPotTermsDialogProps {
  open: boolean
  onCancel: () => void
  onAgree: () => void
}

export function ArenaPotTermsDialog({ open, onCancel, onAgree }: ArenaPotTermsDialogProps) {
  const titleId = useId()
  const finePrintId = useId()
  const [agreed, setAgreed] = useState(false)
  const checkboxRef = useRef<HTMLInputElement>(null)

  useEffect(() => {
    if (!open) return
    setAgreed(false)
    checkboxRef.current?.focus()
    function onKey(e: KeyboardEvent) {
      if (e.key === "Escape") onCancel()
    }
    document.addEventListener("keydown", onKey)
    document.body.style.overflow = "hidden"
    return () => {
      document.removeEventListener("keydown", onKey)
      document.body.style.overflow = ""
    }
  }, [open, onCancel])

  if (!open) return null

  const potPerEntry = formatUsd(Math.floor((ARENA_ENTRY_CENTS * ARENA_POT_PERCENT) / 100))

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby={titleId}
      aria-describedby={finePrintId}
      className="fixed inset-0 z-50 flex items-center justify-center bg-background/80 p-4 backdrop-blur-sm"
    >
      <div className="flex w-full max-w-md flex-col gap-4 rounded-3xl border border-border bg-card p-5 shadow-2xl shadow-primary/20 sm:p-6">
        <div className="flex items-center gap-3">
          <span className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
            <Trophy className="size-5" aria-hidden="true" />
          </span>
          <div className="flex flex-col">
            <p className="text-xs font-bold uppercase tracking-wider text-primary">Before you pay</p>
            <h2 id={titleId} className="text-lg font-extrabold text-foreground">
              {`Arena entry · ${formatUsd(ARENA_ENTRY_CENTS)}`}
            </h2>
          </div>
        </div>

        <p id={finePrintId} className="text-xs leading-relaxed text-muted-foreground">
          {`Fine print: The winner of the tournament receives ${ARENA_POT_PERCENT}% of the earnings in the pot. Each ${formatUsd(ARENA_ENTRY_CENTS)} entry adds ${potPerEntry} to the pot, and the remaining ${100 - ARENA_POT_PERCENT}% is kept by the host. The pot is paid out by the host after the final battle. Entry fees are for one spot in this bracket only.`}
        </p>

        <label className="flex items-start gap-2 text-sm font-bold text-foreground">
          <input
            ref={checkboxRef}
            type="checkbox"
            checked={agreed}
            onChange={(e) => setAgreed(e.target.checked)}
            className="mt-0.5 size-4 accent-primary"
          />
          I understand and want to continue
        </label>

        <div className="flex flex-wrap justify-end gap-2">
          <Button type="button" variant="outline" onClick={onCancel}>
            Cancel
          </Button>
          <Button type="button" disabled={!agreed} onClick={onAgree}>
            Continue to payment
          </Button>
        </div>
      </div>
    </div>
  )
}
