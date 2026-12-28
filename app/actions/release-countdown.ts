"use server"

import { revalidatePath } from "next/cache"
import { isAdmin } from "@/lib/admin-auth"
import { getReleaseCountdown, setReleaseCountdown } from "@/lib/release-countdown"

type Input = {
  enabled: boolean
  title: string
  endsAt: string
  link: string
  linkLabel: string
}

export async function saveReleaseCountdown(input: Input): Promise<{ ok: true } | { ok: false; error: string }> {
  if (!(await isAdmin())) return { ok: false, error: "Unauthorized" }

  const title = String(input.title ?? "").trim().slice(0, 120)
  const linkLabel = String(input.linkLabel ?? "").trim().slice(0, 40) || "Pre-save"
  const enabled = input.enabled === true

  const endsDate = new Date(String(input.endsAt ?? ""))
  if (Number.isNaN(endsDate.getTime())) return { ok: false, error: "Pick a valid end date and time" }

  let link: string | null = null
  const rawLink = String(input.link ?? "").trim()
  if (rawLink) {
    try {
      const url = new URL(rawLink.length < 2000 ? rawLink : "")
      if (url.protocol !== "https:" && url.protocol !== "http:") throw new Error()
      link = url.toString()
    } catch {
      return { ok: false, error: "Enter a valid link starting with https://" }
    }
  }

  if (enabled && !title) return { ok: false, error: "Add a release title before turning the countdown on" }

  const current = await getReleaseCountdown()
  await setReleaseCountdown({ ...current, enabled, title, endsAt: endsDate.toISOString(), link, linkLabel })
  revalidatePath("/")
  revalidatePath("/admin")
  return { ok: true }
}
