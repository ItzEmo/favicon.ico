"use client"

import { useRef, useState, type ReactNode } from "react"
import useSWR, { mutate as globalMutate } from "swr"
import {
  DndContext,
  KeyboardSensor,
  PointerSensor,
  closestCenter,
  useSensor,
  useSensors,
  type DragEndEvent,
} from "@dnd-kit/core"
import {
  SortableContext,
  arrayMove,
  sortableKeyboardCoordinates,
  useSortable,
  verticalListSortingStrategy,
} from "@dnd-kit/sortable"
import { restrictToVerticalAxis } from "@dnd-kit/modifiers"
import { CSS } from "@dnd-kit/utilities"
import {
  GripVertical,
  ChevronUp,
  ChevronDown,
  Trash2,
  ExternalLink,
  Music,
  Loader2,
  Rocket,
  Zap,
  ChevronsUp,
  ArrowLeftRight,
  PlayCircle,
  LogOut,
  Play,
  SkipForward,
  Radio,
  Archive,
  Check,
  ListChecks,
  X,
} from "lucide-react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { VaultReviewDialog, type VaultReviewTarget } from "@/components/vault-review-dialog"
import { Button, buttonVariants } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { sourceLabels, type QueueItem } from "@/components/track-types"
import { TrackNotes, TrackTags } from "@/components/track-tags"
import { type LineId } from "@/lib/lines"
import {
  removeTrack,
  removeTracks,
  moveTrack,
  reorderTrack,
  adminLogout,
  playTrack,
  finishAndPlayNext,
  removeTrackTag,
  setTrackLine,
} from "@/app/actions/admin"

export const LINE_BADGE: Record<LineId, { label: string; className: string; icon: typeof Zap | null }> = {
  skipplus: { label: "Skip+", className: "bg-primary text-primary-foreground", icon: Rocket },
  skip: { label: "Skip", className: "bg-primary/20 text-primary", icon: Zap },
  boost: { label: "Boost", className: "bg-accent/20 text-accent-foreground", icon: ChevronsUp },
  free: { label: "Free", className: "bg-secondary text-secondary-foreground", icon: null },
}

const fetcher = (url: string) => fetch(url).then((r) => r.json())

export function VaultButton({
  archived,
  title,
  onClick,
}: {
  archived: boolean
  title: string
  onClick: () => void
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      aria-label={archived ? `${title} is in the Vault. Edit review` : `Review ${title} and add to the Vault`}
      title={archived ? "In the Vault — click to update review" : "Add to Vault"}
      className={cn(
        "flex h-9 shrink-0 items-center gap-1.5 rounded-lg px-2.5 text-xs font-bold uppercase tracking-wider transition-colors",
        archived
          ? "bg-primary/15 text-primary hover:bg-primary/25"
          : "text-muted-foreground hover:bg-secondary hover:text-foreground",
      )}
    >
      {archived ? <Check className="size-4" aria-hidden="true" /> : <Archive className="size-4" aria-hidden="true" />}
      <span className="hidden sm:inline">Vault</span>
    </button>
  )
}

function TagRemoveButton({ label, disabled, onClick }: { label: string; disabled: boolean; onClick: () => void }) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      title={label}
      className="-mr-0.5 ml-0.5 flex size-4 items-center justify-center rounded-sm opacity-70 transition hover:bg-destructive hover:text-destructive-foreground hover:opacity-100 disabled:opacity-30"
    >
      <X className="size-3" aria-hidden="true" />
    </button>
  )
}

function SortableTrackRow({
  id,
  title,
  highlight,
  selected = false,
  disabled,
  children,
}: {
  id: string
  title: string
  highlight: boolean
  selected?: boolean
  disabled: boolean
  children: ReactNode
}) {
  const { attributes, listeners, setNodeRef, setActivatorNodeRef, transform, transition, isDragging } =
    useSortable({ id, disabled })
  return (
    <li
      ref={setNodeRef}
      style={{ transform: CSS.Transform.toString(transform), transition }}
      className={cn(
        "relative flex items-center gap-3 rounded-xl border bg-card p-3 transition-colors sm:p-4",
        selected
          ? "border-destructive/70 bg-destructive/10"
          : highlight
            ? "border-primary/60"
            : "border-border",
        isDragging && "z-10 border-primary shadow-lg shadow-primary/20 ring-2 ring-primary/40",
      )}
    >
      <button
        type="button"
        ref={setActivatorNodeRef}
        {...attributes}
        {...listeners}
        aria-label={`Drag to reorder ${title}`}
        className={cn(
          "flex h-10 w-6 shrink-0 touch-none items-center justify-center rounded text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground disabled:opacity-30",
          isDragging ? "cursor-grabbing" : "cursor-grab",
        )}
      >
        <GripVertical className="size-4" aria-hidden="true" />
      </button>
      {children}
    </li>
  )
}

export function AdminQueue({ archivedTrackIds = [] }: { archivedTrackIds?: string[] }) {
  const router = useRouter()
  const [reviewTarget, setReviewTarget] = useState<VaultReviewTarget | null>(null)
  const [savedIds, setSavedIds] = useState<string[]>([])
  const archived = new Set([...archivedTrackIds, ...savedIds])

  function openReview(track: QueueItem) {
    setReviewTarget({ trackId: track.trackId, title: track.title, submittedBy: track.submittedBy })
  }

  const reorderingRef = useRef(false)
  const { data, isLoading, mutate } = useSWR<{ nowPlaying: QueueItem | null; tracks: QueueItem[] }>(
    "/api/queue",
    fetcher,
    { refreshInterval: 5000, isPaused: () => reorderingRef.current },
  )
  const tracks = data?.tracks ?? []
  const nowPlaying = data?.nowPlaying ?? null
  const [busyId, setBusyId] = useState<string | null>(null)

  const sensors = useSensors(
    useSensor(PointerSensor, { activationConstraint: { distance: 4 } }),
    useSensor(KeyboardSensor, { coordinateGetter: sortableKeyboardCoordinates }),
  )

  async function handleDragEnd(event: DragEndEvent) {
    const { active, over } = event
    if (!data || !over || active.id === over.id) return
    const from = tracks.findIndex((t) => t.trackId === active.id)
    const to = tracks.findIndex((t) => t.trackId === over.id)
    if (from === -1 || to === -1) return

    const trackId = String(active.id)
    reorderingRef.current = true
    setBusyId(trackId)
    await mutate({ ...data, tracks: arrayMove(tracks, from, to) }, { revalidate: false })
    try {
      await reorderTrack(trackId, to)
    } catch (err) {
      console.log("[v0] reorder error:", (err as Error).message)
    } finally {
      reorderingRef.current = false
      setBusyId(null)
      await mutate()
    }
  }

  async function handlePlay(trackId: string) {
    setBusyId(trackId)
    try {
      await playTrack(trackId)
      await mutate()
    } catch (err) {
      console.log("[v0] play error:", (err as Error).message)
    } finally {
      setBusyId(null)
    }
  }

  async function handleNext() {
    setBusyId("__next__")
    try {
      await finishAndPlayNext()
      await Promise.all([mutate(), globalMutate("/api/admin/history")])
    } catch (err) {
      console.log("[v0] next error:", (err as Error).message)
    } finally {
      setBusyId(null)
    }
  }

  async function handleMove(trackId: string, direction: "up" | "down") {
    setBusyId(trackId)
    try {
      await moveTrack(trackId, direction)
      await mutate()
    } catch (err) {
      console.log("[v0] move error:", (err as Error).message)
    } finally {
      setBusyId(null)
    }
  }

  const [rollCall, setRollCall] = useState(false)
  const [selected, setSelected] = useState<Set<string>>(new Set())
  const selectedTracks = tracks.filter((t) => selected.has(t.trackId))
  const allSelected = tracks.length > 0 && selectedTracks.length === tracks.length

  function exitRollCall() {
    setRollCall(false)
    setSelected(new Set())
  }

  function toggleSelected(trackId: string) {
    setSelected((prev) => {
      const next = new Set(prev)
      if (next.has(trackId)) next.delete(trackId)
      else next.add(trackId)
      return next
    })
  }

  function toggleAll() {
    setSelected(allSelected ? new Set() : new Set(tracks.map((t) => t.trackId)))
  }

  async function handleRemoveSelected() {
    const ids = selectedTracks.map((t) => t.trackId)
    if (ids.length === 0) return
    const label = ids.length === 1 ? `"${selectedTracks[0].title}"` : `${ids.length} tracks`
    if (!window.confirm(`Remove ${label} from the queue? This cannot be undone.`)) return
    setBusyId("__bulk__")
    try {
      await removeTracks(ids)
      setSelected(new Set())
      await mutate()
    } catch (err) {
      console.log("[v0] bulk remove error:", (err as Error).message)
      window.alert("Couldn't remove the selected tracks. Please try again.")
    } finally {
      setBusyId(null)
    }
  }

  async function handleRemoveTag(track: QueueItem, tag: "line" | "boost") {
    const what = tag === "line" ? `the ${LINE_BADGE[track.line].label} tag` : "the Boosted tag"
    if (!window.confirm(`Take ${what} off "${track.title}"? It goes back to its normal spot in the Free line.`)) return
    setBusyId(track.trackId)
    try {
      await removeTrackTag(track.trackId, tag)
      await mutate()
    } catch (err) {
      console.log("[v0] remove tag error:", (err as Error).message)
    } finally {
      setBusyId(null)
    }
  }

  async function handleSwitchLine(track: QueueItem) {
    if (track.line !== "skip" && track.line !== "boost") return
    const next = track.line === "skip" ? "boost" : "skip"
    setBusyId(track.trackId)
    try {
      await setTrackLine(track.trackId, next)
      await mutate()
    } catch (err) {
      console.log("[v0] switch line error:", (err as Error).message)
    } finally {
      setBusyId(null)
    }
  }

  async function handleRemove(trackId: string, title: string) {
    if (!window.confirm(`Remove "${title}" from the queue? This cannot be undone.`)) return
    setBusyId(trackId)
    try {
      await removeTrack(trackId)
      await mutate()
    } catch (err) {
      console.log("[v0] remove error:", (err as Error).message)
    } finally {
      setBusyId(null)
    }
  }

  return (
    <div className="flex flex-col gap-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-2">
          <span className="rounded-full border border-border bg-secondary px-3 py-1 text-xs font-medium text-secondary-foreground">
            {tracks.length} {tracks.length === 1 ? "track" : "tracks"} live
          </span>
        </div>
        <div className="flex items-center gap-2">
          <Button
            type="button"
            size="sm"
            variant={rollCall ? "secondary" : "outline"}
            onClick={() => (rollCall ? exitRollCall() : setRollCall(true))}
            disabled={tracks.length === 0 && !rollCall}
            aria-pressed={rollCall}
            className="rounded-full text-xs font-bold uppercase tracking-wider"
          >
            {rollCall ? <X className="size-4" aria-hidden="true" /> : <ListChecks className="size-4" aria-hidden="true" />}
            {rollCall ? "Done" : "Roll Call"}
          </Button>
          <Link
            href="/admin/player"
            className={cn(
              buttonVariants({ size: "sm" }),
              "rounded-full text-xs font-bold uppercase tracking-wider",
            )}
          >
            <PlayCircle className="size-4" aria-hidden="true" />
            Open DJ Player
          </Link>
          <form action={adminLogout}>
            <Button
              type="submit"
              size="sm"
              variant="outline"
              className="rounded-full text-xs font-bold uppercase tracking-wider"
            >
              <LogOut className="size-4" aria-hidden="true" />
              Sign out
            </Button>
          </form>
        </div>
      </div>

      {!isLoading ? (
        <section
          aria-label="On air"
          className="flex items-center gap-3 rounded-xl border border-primary bg-primary/10 p-3 sm:p-4"
        >
          <div className="flex size-10 shrink-0 items-center justify-center rounded-full bg-primary text-primary-foreground">
            <Radio className="size-5" aria-hidden="true" />
          </div>
          <div className="min-w-0 flex-1">
            <p className="text-xs font-bold uppercase tracking-wider text-primary">On air</p>
            {nowPlaying ? (
              <>
                <p className="truncate text-sm font-medium text-foreground">{nowPlaying.title}</p>
                <p className="flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                  <span className="truncate">
                    {LINE_BADGE[nowPlaying.line].label} · by {nowPlaying.submittedBy}
                  </span>
                  <TrackTags track={nowPlaying} />
                </p>
                <TrackNotes notes={nowPlaying.notes} />
              </>
            ) : (
              <p className="text-sm text-muted-foreground">Nothing is playing yet.</p>
            )}
          </div>
          {busyId === "__next__" ? (
            <Loader2 className="size-4 shrink-0 animate-spin text-muted-foreground" aria-hidden="true" />
          ) : null}
          <Button
            type="button"
            size="sm"
            onClick={handleNext}
            disabled={busyId !== null || (!nowPlaying && tracks.length === 0)}
            className="shrink-0 rounded-full text-xs font-bold uppercase tracking-wider"
          >
            {nowPlaying ? (
              <>
                <SkipForward className="size-4" aria-hidden="true" />
                Next
              </>
            ) : (
              <>
                <Play className="size-4" aria-hidden="true" />
                Start
              </>
            )}
          </Button>
          {nowPlaying ? (
            <VaultButton
              archived={archived.has(nowPlaying.trackId)}
              title={nowPlaying.title}
              onClick={() => openReview(nowPlaying)}
            />
          ) : null}
          {nowPlaying ? (
            <button
              type="button"
              onClick={() => handleRemove(nowPlaying.trackId, nowPlaying.title)}
              disabled={busyId !== null}
              aria-label={`Remove ${nowPlaying.title}`}
              className="flex size-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-destructive/15 hover:text-destructive disabled:opacity-40"
            >
              <Trash2 className="size-4" aria-hidden="true" />
            </button>
          ) : null}
        </section>
      ) : null}

      {rollCall && !isLoading && tracks.length > 0 ? (
        <div
          role="toolbar"
          aria-label="Roll Call"
          className="sticky top-20 z-20 flex flex-wrap items-center gap-3 rounded-xl border border-destructive/50 bg-card/95 p-3 backdrop-blur"
        >
          <label className="flex cursor-pointer items-center gap-2 text-sm font-medium text-foreground">
            <input
              type="checkbox"
              checked={allSelected}
              ref={(el) => {
                if (el) el.indeterminate = selectedTracks.length > 0 && !allSelected
              }}
              onChange={toggleAll}
              disabled={busyId !== null}
              className="size-4 cursor-pointer accent-destructive"
            />
            Select all
          </label>
          <span className="text-xs text-muted-foreground" aria-live="polite">
            {selectedTracks.length} of {tracks.length} selected
          </span>
          <Button
            type="button"
            size="sm"
            variant="destructive"
            onClick={handleRemoveSelected}
            disabled={busyId !== null || selectedTracks.length === 0}
            className="ml-auto rounded-full text-xs font-bold uppercase tracking-wider"
          >
            {busyId === "__bulk__" ? (
              <Loader2 className="size-4 animate-spin" aria-hidden="true" />
            ) : (
              <Trash2 className="size-4" aria-hidden="true" />
            )}
            Delete selected
          </Button>
        </div>
      ) : null}

      {!isLoading && tracks.length > 0 ? (
        <h2 className="-mb-3 text-xs font-bold uppercase tracking-wider text-muted-foreground">Up next</h2>
      ) : null}

      {isLoading ? (
        <div className="flex items-center justify-center gap-2 py-16 text-sm text-muted-foreground">
          <Loader2 className="size-4 animate-spin" aria-hidden="true" />
          Loading the queue...
        </div>
      ) : tracks.length === 0 ? (
        <div className="flex flex-col items-center gap-3 rounded-2xl border border-dashed border-border bg-card/50 px-6 py-16 text-center">
          <div className="flex size-12 items-center justify-center rounded-full bg-secondary">
            <Music className="size-6 text-muted-foreground" aria-hidden="true" />
          </div>
          <p className="text-sm font-medium text-foreground">The queue is empty</p>
          <p className="max-w-xs text-sm text-muted-foreground">
            Submitted tracks will appear here for you to manage.
          </p>
        </div>
      ) : (
        <DndContext
          sensors={sensors}
          collisionDetection={closestCenter}
          modifiers={[restrictToVerticalAxis]}
          onDragStart={() => {
            reorderingRef.current = true
          }}
          onDragCancel={() => {
            reorderingRef.current = false
          }}
          onDragEnd={handleDragEnd}
        >
        <SortableContext items={tracks.map((t) => t.trackId)} strategy={verticalListSortingStrategy}>
        <ol className="flex flex-col gap-3">
          {tracks.map((track, index) => {
            const badge = LINE_BADGE[track.line]
            const BadgeIcon = badge.icon
            const busy = busyId === track.trackId
            return (
              <SortableTrackRow
                key={track.trackId}
                id={track.trackId}
                title={track.title}
                highlight={track.line === "skipplus"}
                selected={rollCall && selected.has(track.trackId)}
                disabled={busyId !== null || rollCall}
              >
                {rollCall ? (
                  <input
                    type="checkbox"
                    checked={selected.has(track.trackId)}
                    onChange={() => toggleSelected(track.trackId)}
                    disabled={busyId !== null}
                    aria-label={`Select ${track.title}`}
                    className="size-5 shrink-0 cursor-pointer accent-destructive"
                  />
                ) : null}
                <div className="flex flex-col items-center gap-1">
                  <button
                    type="button"
                    onClick={() => handleMove(track.trackId, "up")}
                    disabled={busy || index === 0}
                    aria-label={`Move ${track.title} up`}
                    className="flex size-6 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground disabled:opacity-30"
                  >
                    <ChevronUp className="size-4" aria-hidden="true" />
                  </button>
                  <span className="text-xs font-semibold text-primary">{index + 1}</span>
                  <button
                    type="button"
                    onClick={() => handleMove(track.trackId, "down")}
                    disabled={busy || index === tracks.length - 1}
                    aria-label={`Move ${track.title} down`}
                    className="flex size-6 items-center justify-center rounded text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground disabled:opacity-30"
                  >
                    <ChevronDown className="size-4" aria-hidden="true" />
                  </button>
                </div>

                <div className="min-w-0 flex-1">
                  <p className="truncate text-sm font-medium text-foreground">{track.title}</p>
                  <div className="mt-0.5 flex flex-wrap items-center gap-1.5 text-xs text-muted-foreground">
                    <span
                      className={cn(
                        "inline-flex items-center gap-1 rounded px-1.5 py-0.5 font-bold uppercase tracking-wide",
                        badge.className,
                      )}
                    >
                      {BadgeIcon ? <BadgeIcon className="size-3" aria-hidden="true" /> : null}
                      {badge.label}
                      {track.line !== "free" ? (
                        <TagRemoveButton
                          label={`Remove ${badge.label} tag from ${track.title}`}
                          disabled={busy}
                          onClick={() => handleRemoveTag(track, "line")}
                        />
                      ) : null}
                    </span>
                    {track.line === "skip" || track.line === "boost" ? (
                      <button
                        type="button"
                        onClick={() => handleSwitchLine(track)}
                        disabled={busy}
                        aria-label={`Switch ${track.title} to ${track.line === "skip" ? "Boost" : "Skip"}`}
                        className="inline-flex items-center gap-1 rounded border border-border px-1.5 py-0.5 font-medium text-muted-foreground transition-colors hover:bg-secondary hover:text-foreground disabled:opacity-40"
                      >
                        <ArrowLeftRight className="size-3" aria-hidden="true" />
                        {track.line === "skip" ? "Boost" : "Skip"}
                      </button>
                    ) : null}
                    {track.boosted ? (
                      <span className="inline-flex items-center gap-1 rounded bg-accent/20 px-1.5 py-0.5 font-bold uppercase tracking-wide text-accent-foreground">
                        <ChevronsUp className="size-3" aria-hidden="true" />
                        Boosted
                        <TagRemoveButton
                          label={`Remove Boosted tag from ${track.title}`}
                          disabled={busy}
                          onClick={() => handleRemoveTag(track, "boost")}
                        />
                      </span>
                    ) : null}
                    {track.audioPathname ? (
                      <span className="rounded bg-primary/15 px-1.5 py-0.5 font-medium text-primary">
                        Uploaded audio
                      </span>
                    ) : (
                      <span className="rounded bg-secondary px-1.5 py-0.5 font-medium text-secondary-foreground">
                        {sourceLabels[track.source]}
                      </span>
                    )}
                    <TrackTags track={track} />
                    <span className="truncate">by {track.submittedBy}</span>
                  </div>
                  <TrackNotes notes={track.notes} />
                </div>

                {busy ? (
                  <Loader2 className="size-4 shrink-0 animate-spin text-muted-foreground" aria-hidden="true" />
                ) : null}

                <button
                  type="button"
                  onClick={() => handlePlay(track.trackId)}
                  disabled={busy}
                  aria-label={`Play ${track.title} now`}
                  className="flex size-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-primary/15 hover:text-primary disabled:opacity-40"
                >
                  <Play className="size-4" aria-hidden="true" />
                </button>

                <VaultButton
                  archived={archived.has(track.trackId)}
                  title={track.title}
                  onClick={() => openReview(track)}
                />

                {!track.audioPathname ? (
                  <a
                    href={track.url}
                    target="_blank"
                    rel="noopener noreferrer"
                    aria-label={`Open ${track.title} in a new tab`}
                    className={cn(
                      buttonVariants({ variant: "ghost", size: "icon" }),
                      "shrink-0 text-muted-foreground",
                    )}
                  >
                    <ExternalLink className="size-4" aria-hidden="true" />
                  </a>
                ) : null}

                <button
                  type="button"
                  onClick={() => handleRemove(track.trackId, track.title)}
                  disabled={busy}
                  aria-label={`Remove ${track.title} from the queue`}
                  className="flex size-9 shrink-0 items-center justify-center rounded-lg text-muted-foreground transition-colors hover:bg-destructive/15 hover:text-destructive disabled:opacity-40"
                >
                  <Trash2 className="size-4" aria-hidden="true" />
                </button>
              </SortableTrackRow>
            )
          })}
        </ol>
        </SortableContext>
        </DndContext>
      )}

      <VaultReviewDialog
        target={reviewTarget}
        onClose={() => setReviewTarget(null)}
        onSaved={(trackId) => {
          setSavedIds((ids) => (ids.includes(trackId) ? ids : [...ids, trackId]))
          setReviewTarget(null)
          router.refresh()
        }}
      />
    </div>
  )
}
