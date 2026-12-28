"use client"

import { useRef, useState, useTransition } from "react"
import { useRouter } from "next/navigation"
import { upload } from "@vercel/blob/client"
import { Disc3, ImagePlus, Loader2, Trash2 } from "lucide-react"
import { saveReleaseCountdown } from "@/app/actions/release-countdown"

type Countdown = {
  enabled: boolean
  title: string
  endsAt: string | null
  link: string | null
  linkLabel: string
  cover: string | null
}

const MAX_BYTES = 20 * 1024 * 1024

function toLocalInput(iso: string | null) {
  if (!iso) return ""
  const d = new Date(iso)
  if (Number.isNaN(d.getTime())) return ""
  const pad = (n: number) => String(n).padStart(2, "0")
  return `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`
}

const inputClass =
  "h-10 w-full rounded-xl border border-input bg-background px-3.5 text-sm text-foreground outline-none placeholder:text-muted-foreground focus-visible:ring-2 focus-visible:ring-primary"

export function AdminReleaseCountdown({ initial }: { initial: Countdown }) {
  const router = useRouter()
  const fileRef = useRef<HTMLInputElement>(null)
  const [enabled, setEnabled] = useState(initial.enabled)
  const [title, setTitle] = useState(initial.title)
  const [endsAt, setEndsAt] = useState(toLocalInput(initial.endsAt))
  const [link, setLink] = useState(initial.link ?? "")
  const [linkLabel, setLinkLabel] = useState(initial.linkLabel)
  const [cover, setCover] = useState(initial.cover)
  const [coverBusy, setCoverBusy] = useState(false)
  const [saving, startSaving] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [saved, setSaved] = useState(false)

  async function sendCover(init: RequestInit) {
    const res = await fetch("/api/admin/release-cover", init)
    const data = (await res.json().catch(() => ({}))) as { url?: string | null; error?: string }
    if (!res.ok) throw new Error(data.error || "Could not save the cover")
    setCover(data.url ?? null)
    router.refresh()
  }

  async function onPick(e: React.ChangeEvent<HTMLInputElement>) {
    const file = e.target.files?.[0]
    e.target.value = ""
    if (!file) return
    if (file.size > MAX_BYTES) return setError("Cover art must be under 20 MB")
    setError(null)
    setCoverBusy(true)
    try {
      const safeName = file.name.replace(/[^\w.\- ]+/g, "_")
      const { pathname } = await upload(`release-cover/${safeName}`, file, {
        access: "private",
        handleUploadUrl: "/api/admin/release-cover",
      })
      await sendCover({
        method: "POST",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ pathname }),
      })
    } catch (err) {
      setError((err as Error).message || "Upload failed")
    } finally {
      setCoverBusy(false)
    }
  }

  async function onRemoveCover() {
    setError(null)
    setCoverBusy(true)
    try {
      await sendCover({ method: "DELETE" })
    } catch (err) {
      setError((err as Error).message)
    } finally {
      setCoverBusy(false)
    }
  }

  function onSave(e: React.FormEvent) {
    e.preventDefault()
    setError(null)
    setSaved(false)
    if (!endsAt) return setError("Pick when the countdown ends")
    const iso = new Date(endsAt).toISOString()
    startSaving(async () => {
      const result = await saveReleaseCountdown({ enabled, title, endsAt: iso, link, linkLabel })
      if (!result.ok) return setError(result.error)
      setSaved(true)
      router.refresh()
    })
  }

  return (
    <form onSubmit={onSave} className="flex flex-col gap-6 rounded-2xl border border-border bg-card p-5 sm:p-6">
      <div className="flex flex-col gap-4 sm:flex-row sm:items-start">
        <div className="relative aspect-square w-40 shrink-0 overflow-hidden rounded-xl border border-border bg-background">
          {cover ? (
            <img src={cover} alt="Current cover art" className="size-full object-cover" />
          ) : (
            <div className="flex size-full items-center justify-center">
              <Disc3 className="size-10 text-primary/60" aria-hidden="true" />
            </div>
          )}
          {coverBusy && (
            <div className="absolute inset-0 flex items-center justify-center bg-background/60">
              <Loader2 className="size-6 animate-spin text-primary" aria-hidden="true" />
              <span className="sr-only">Saving cover</span>
            </div>
          )}
        </div>
        <div className="flex flex-col gap-2">
          <p className="text-sm font-semibold text-foreground">Cover art</p>
          <p className="text-xs leading-relaxed text-muted-foreground">
            Square image works best. JPG, PNG, WEBP or GIF, up to 20 MB. Saves right away.
          </p>
          <input
            ref={fileRef}
            type="file"
            accept="image/jpeg,image/png,image/webp,image/gif,image/avif"
            className="sr-only"
            onChange={onPick}
            tabIndex={-1}
            aria-hidden="true"
          />
          <div className="flex flex-wrap gap-2">
            <button
              type="button"
              onClick={() => fileRef.current?.click()}
              disabled={coverBusy}
              className="inline-flex h-9 items-center gap-2 rounded-full bg-primary px-4 text-sm font-semibold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
            >
              <ImagePlus className="size-4" aria-hidden="true" />
              {cover ? "Replace cover" : "Upload cover"}
            </button>
            {cover && (
              <button
                type="button"
                onClick={() => void onRemoveCover()}
                disabled={coverBusy}
                className="inline-flex h-9 items-center gap-2 rounded-full border border-border px-4 text-sm font-semibold text-foreground transition-colors hover:border-destructive hover:text-destructive disabled:opacity-50"
              >
                <Trash2 className="size-4" aria-hidden="true" />
                Remove
              </button>
            )}
          </div>
        </div>
      </div>

      <div className="grid gap-4 sm:grid-cols-2">
        <div className="flex flex-col gap-1.5 sm:col-span-2">
          <label htmlFor="rc-title" className="text-sm font-semibold text-foreground">Release title</label>
          <input id="rc-title" value={title} onChange={(e) => setTitle(e.target.value)} maxLength={120} placeholder="Song or album name" className={inputClass} />
        </div>
        <div className="flex flex-col gap-1.5 sm:col-span-2">
          <label htmlFor="rc-ends" className="text-sm font-semibold text-foreground">Countdown ends</label>
          <input id="rc-ends" type="datetime-local" value={endsAt} onChange={(e) => setEndsAt(e.target.value)} className={inputClass} />
          <p className="text-xs text-muted-foreground">Uses your current time zone.</p>
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="rc-link" className="text-sm font-semibold text-foreground">Link (optional)</label>
          <input id="rc-link" type="url" inputMode="url" value={link} onChange={(e) => setLink(e.target.value)} placeholder="https://…" className={inputClass} />
        </div>
        <div className="flex flex-col gap-1.5">
          <label htmlFor="rc-label" className="text-sm font-semibold text-foreground">Button text</label>
          <input id="rc-label" value={linkLabel} onChange={(e) => setLinkLabel(e.target.value)} maxLength={40} placeholder="Pre-save" className={inputClass} />
        </div>
      </div>

      <label className="flex items-center gap-3 text-sm font-semibold text-foreground">
        <input type="checkbox" checked={enabled} onChange={(e) => setEnabled(e.target.checked)} className="size-4 accent-primary" />
        Show countdown on the home page
      </label>

      <div className="flex flex-wrap items-center gap-3">
        <button
          type="submit"
          disabled={saving}
          className="inline-flex h-10 items-center gap-2 rounded-full bg-primary px-5 text-sm font-bold text-primary-foreground transition-opacity hover:opacity-90 disabled:opacity-50"
        >
          {saving && <Loader2 className="size-4 animate-spin" aria-hidden="true" />}
          Save countdown
        </button>
        {saved && !error && <p role="status" className="text-sm text-muted-foreground">Saved.</p>}
        {error && <p role="alert" className="text-sm font-medium text-destructive">{error}</p>}
      </div>
    </form>
  )
}
