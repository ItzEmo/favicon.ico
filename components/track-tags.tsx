import { Bot, StickyNote } from "lucide-react"
import type { QueueItem } from "@/components/track-types"

export function TrackTags({ track }: { track: Pick<QueueItem, "kind" | "isAi"> }) {
  if (!track.kind && !track.isAi) return null
  return (
    <>
      {track.kind ? (
        <span className="rounded bg-secondary px-1.5 py-0.5 font-bold uppercase tracking-wide text-secondary-foreground">
          {track.kind === "demo" ? "Demo" : "Mix"}
        </span>
      ) : null}
      {track.isAi ? (
        <span className="inline-flex items-center gap-1 rounded bg-destructive/15 px-1.5 py-0.5 font-bold uppercase tracking-wide text-destructive">
          <Bot className="size-3" aria-hidden="true" />
          AI
        </span>
      ) : null}
    </>
  )
}

export function TrackNotes({ notes }: { notes?: string | null }) {
  if (!notes) return null
  return (
    <p className="mt-1.5 flex items-start gap-1.5 rounded-lg bg-secondary/60 px-2 py-1.5 text-xs leading-relaxed text-foreground">
      <StickyNote className="mt-0.5 size-3 shrink-0 text-primary" aria-hidden="true" />
      <span className="whitespace-pre-wrap break-words">{notes}</span>
    </p>
  )
}
