"use client"

import { useId } from "react"
import { Bot, Check } from "lucide-react"
import { cn } from "@/lib/utils"
import { NOTES_MAX, type TrackDetails, type TrackKind } from "@/components/track-types"

const KINDS: { value: TrackKind; label: string; hint: string }[] = [
  { value: "demo", label: "Demo", hint: "Rough idea or work in progress" },
  { value: "mix", label: "Mix", hint: "Mixed / finished version" },
]

export function TrackDetailsFields({
  value,
  onChange,
}: {
  value: TrackDetails
  onChange: (next: TrackDetails) => void
}) {
  const id = useId()
  const notesId = `${id}-notes`
  const aiId = `${id}-ai`

  return (
    <div className="flex flex-col gap-4 rounded-2xl border border-border bg-background/40 p-4">
      <fieldset className="flex flex-col gap-2">
        <legend className="mb-2 text-sm font-medium text-foreground">Is it a demo or a mix?</legend>
        <div className="grid grid-cols-2 gap-2">
          {KINDS.map((k) => {
            const selected = value.kind === k.value
            return (
              <label
                key={k.value}
                className={cn(
                  "flex cursor-pointer items-start gap-3 rounded-xl border p-3 transition-colors has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/40",
                  selected ? "border-primary bg-primary/10" : "border-border hover:border-primary/50",
                )}
              >
                <input
                  type="checkbox"
                  checked={selected}
                  onChange={() => onChange({ ...value, kind: selected ? null : k.value })}
                  className="sr-only"
                />
                <span
                  aria-hidden="true"
                  className={cn(
                    "mt-0.5 flex size-4 shrink-0 items-center justify-center rounded border",
                    selected ? "border-primary bg-primary text-primary-foreground" : "border-muted-foreground",
                  )}
                >
                  {selected ? <Check className="size-3" /> : null}
                </span>
                <span className="flex flex-col">
                  <span className="text-sm font-bold text-foreground">{k.label}</span>
                  <span className="text-xs leading-relaxed text-muted-foreground">{k.hint}</span>
                </span>
              </label>
            )
          })}
        </div>
      </fieldset>

      <label
        htmlFor={aiId}
        className={cn(
          "flex cursor-pointer items-center gap-3 rounded-xl border p-3 transition-colors has-[:focus-visible]:ring-3 has-[:focus-visible]:ring-ring/40",
          value.isAi ? "border-accent bg-accent/10" : "border-border hover:border-accent/50",
        )}
      >
        <input
          id={aiId}
          type="checkbox"
          checked={value.isAi}
          onChange={(e) => onChange({ ...value, isAi: e.target.checked })}
          className="size-4 shrink-0 accent-[var(--accent)]"
        />
        <Bot className="size-4 shrink-0 text-accent" aria-hidden="true" />
        <span className="flex flex-col">
          <span className="text-sm font-bold text-foreground">This track uses AI</span>
          <span className="text-xs leading-relaxed text-muted-foreground">
            Vocals, beat, or lyrics made with AI tools
          </span>
        </span>
      </label>

      <div className="flex flex-col gap-2">
        <div className="flex items-baseline justify-between">
          <label htmlFor={notesId} className="text-sm font-medium text-foreground">
            Notes for the host <span className="text-muted-foreground">(optional)</span>
          </label>
          <span className="text-xs text-muted-foreground" aria-live="polite">
            {value.notes.length}/{NOTES_MAX}
          </span>
        </div>
        <textarea
          id={notesId}
          rows={3}
          maxLength={NOTES_MAX}
          value={value.notes}
          onChange={(e) => onChange({ ...value, notes: e.target.value })}
          placeholder="What should I listen for? Feedback you want, the story behind it, timestamps..."
          className="w-full resize-y rounded-lg border border-input bg-background/60 px-3 py-2 text-sm leading-relaxed text-foreground outline-none transition-colors placeholder:text-muted-foreground focus-visible:border-ring focus-visible:ring-3 focus-visible:ring-ring/40"
        />
      </div>
    </div>
  )
}
