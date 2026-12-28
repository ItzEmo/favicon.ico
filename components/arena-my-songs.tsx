"use client"

import { useRef, useState, useTransition } from "react"
import { upload } from "@vercel/blob/client"
import { Check, Lock, Music, Pencil, X } from "lucide-react"
import { Button } from "@/components/ui/button"
import { cn } from "@/lib/utils"
import { ARENA_SONG_PREFIX, MAX_ARENA_SONG_BYTES } from "@/lib/arena-song"
import { saveMyArenaSong, type MyArenaSongs } from "@/app/actions/arena"

type Entry = NonNullable<Extract<MyArenaSongs, { signedIn: true }>["entry"]>
type Round = Entry["rounds"][number]

const field =
  "min-w-0 rounded-lg border border-input bg-background px-3 py-2 text-sm text-foreground placeholder:text-muted-foreground"

export function ArenaMySongs({ entry, onSaved }: { entry: Entry; onSaved: () => void }) {
  const missing = entry.rounds.filter((r) => !r.locked && !r.songTitle).length
  return (
    <section aria-labelledby="my-battle-songs" className="flex flex-col gap-3 rounded-2xl border border-primary/40 bg-primary/5 p-4">
      <div className="flex flex-wrap items-baseline justify-between gap-2">
        <h3 id="my-battle-songs" className="text-sm font-black uppercase tracking-widest text-foreground">
          Your battle songs
        </h3>
        <span className="text-xs text-muted-foreground">
          {missing > 0 ? `${missing} still needed` : "All set"}
        </span>
      </div>
      <p className="text-pretty text-sm leading-relaxed text-muted-foreground">
        Pick a song for every round you could reach. You can change each one until your battle before it ends, then it locks
        in.
      </p>
      <ul className="flex flex-col gap-2">
        {entry.rounds.map((r) => (
          <RoundRow key={r.round} round={r} onSaved={onSaved} />
        ))}
      </ul>
    </section>
  )
}

function RoundRow({ round: r, onSaved }: { round: Round; onSaved: () => void }) {
  const [editing, setEditing] = useState(false)
  const [pending, startTransition] = useTransition()
  const [error, setError] = useState<string | null>(null)
  const [file, setFile] = useState<File | null>(null)
  const [keepFile, setKeepFile] = useState(r.hasFile)
  const fileRef = useRef<HTMLInputElement>(null)

  function pick(e: React.ChangeEvent<HTMLInputElement>) {
    const f = e.target.files?.[0] ?? null
    if (f && f.size > MAX_ARENA_SONG_BYTES) {
      setError("Song file must be under 50 MB.")
      e.target.value = ""
      return
    }
    setError(null)
    setFile(f)
  }

  function save(fd: FormData) {
    setError(null)
    startTransition(async () => {
      let songPath: string | null = null
      if (file) {
        try {
          const safeName = file.name.replace(/[^\w.\- ]+/g, "_")
          const blob = await upload(`${ARENA_SONG_PREFIX}${safeName}`, file, {
            access: "private",
            handleUploadUrl: "/api/arena/song",
            multipart: file.size > 8 * 1024 * 1024,
          })
          songPath = blob.pathname
        } catch (err) {
          setError(err instanceof Error ? err.message : "Couldn't upload your song file.")
          return
        }
      }
      const res = await saveMyArenaSong({
        round: r.round,
        songTitle: fd.get("songTitle"),
        songUrl: fd.get("songUrl"),
        songPath,
        keepFile,
      })
      if (!res.ok) {
        setError(res.error ?? "Couldn't save.")
        onSaved()
        return
      }
      setFile(null)
      setEditing(false)
      onSaved()
    })
  }

  return (
    <li className="flex flex-col gap-3 rounded-xl border border-border bg-card px-3 py-2.5">
      <div className="flex items-center gap-3">
        <div className="flex min-w-0 flex-1 flex-col">
          <span className="text-xs font-black uppercase tracking-wider text-muted-foreground">{r.name}</span>
          <span className={cn("truncate text-sm font-bold", r.songTitle ? "text-foreground" : "italic text-muted-foreground")}>
            {r.songTitle ?? "No song yet"}
          </span>
          {r.hasFile || r.songUrl ? (
            <span className="text-xs text-muted-foreground">
              {[r.hasFile ? "File uploaded" : null, r.songUrl ? "Link added" : null].filter(Boolean).join(" · ")}
            </span>
          ) : null}
        </div>
        {r.locked ? (
          <span className="flex shrink-0 items-center gap-1.5 rounded-full bg-muted px-2.5 py-1 text-xs font-bold text-muted-foreground">
            <Lock className="size-3.5" aria-hidden="true" />
            Locked
          </span>
        ) : !editing ? (
          <Button type="button" size="sm" variant="outline" onClick={() => setEditing(true)} className="shrink-0">
            <Pencil aria-hidden="true" />
            {r.songTitle ? "Change" : "Add song"}
            <span className="sr-only">{` for ${r.name}`}</span>
          </Button>
        ) : null}
      </div>

      {editing && !r.locked ? (
        <form action={save} className="flex flex-col gap-3">
          <div className="grid gap-3 sm:grid-cols-2">
            <label className="flex flex-col gap-1.5 text-sm font-bold text-foreground">
              Song title
              <input name="songTitle" required maxLength={120} defaultValue={r.songTitle ?? ""} className={field} />
            </label>
            <label className="flex flex-col gap-1.5 text-sm font-bold text-foreground">
              Song link <span className="font-normal text-muted-foreground">(optional)</span>
              <input name="songUrl" type="url" maxLength={500} placeholder="https://" defaultValue={r.songUrl ?? ""} className={field} />
            </label>
          </div>
          <div className="flex flex-col gap-1.5 text-sm font-bold text-foreground">
            <label htmlFor={`arena-round-file-${r.round}`}>
              Song file <span className="font-normal text-muted-foreground">(optional, under 50 MB)</span>
            </label>
            {file || keepFile ? (
              <div className="flex min-w-0 items-center gap-2 rounded-lg border border-input bg-background px-3 py-2">
                <Music className="size-4 shrink-0 text-primary" aria-hidden="true" />
                <span className="min-w-0 flex-1 truncate font-normal">{file ? file.name : "Current file"}</span>
                <button
                  type="button"
                  onClick={() => {
                    setFile(null)
                    setKeepFile(false)
                    if (fileRef.current) fileRef.current.value = ""
                  }}
                  className="shrink-0 rounded-md p-1 text-muted-foreground hover:text-foreground"
                >
                  <X className="size-4" aria-hidden="true" />
                  <span className="sr-only">Remove song file</span>
                </button>
              </div>
            ) : null}
            <input
              ref={fileRef}
              id={`arena-round-file-${r.round}`}
              type="file"
              accept=".mp3,.m4a,.aac,.wav,.flac,.ogg,audio/*"
              onChange={pick}
              className={cn(
                field,
                "font-normal file:mr-3 file:rounded-md file:border-0 file:bg-primary file:px-2 file:py-1 file:text-xs file:font-bold file:text-primary-foreground",
                (file || keepFile) && "sr-only",
              )}
            />
          </div>
          {error ? (
            <p role="alert" className="text-sm text-destructive">
              {error}
            </p>
          ) : null}
          <div className="flex flex-wrap gap-2">
            <Button type="submit" size="sm" disabled={pending}>
              <Check aria-hidden="true" />
              {pending ? "Saving..." : "Save song"}
            </Button>
            <Button
              type="button"
              size="sm"
              variant="ghost"
              disabled={pending}
              onClick={() => {
                setEditing(false)
                setFile(null)
                setKeepFile(r.hasFile)
                setError(null)
              }}
            >
              Cancel
            </Button>
          </div>
        </form>
      ) : null}
      {!editing && error ? (
        <p role="alert" className="text-sm text-destructive">
          {error}
        </p>
      ) : null}
    </li>
  )
}
