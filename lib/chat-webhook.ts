import { NextResponse, type NextRequest } from "next/server"
import { isValidVoteKey } from "@/lib/live-poll"

export type ChatVote = { voter: string; message: string }

// Shared parsing for TikTok chat bridges (TikFinity, Streamer.bot, Social Stream Ninja...).
// Accepts GET query params or a POST JSON/form body with:
//   key      - the vote key shown in the admin console (also x-vote-key header or Bearer token)
//   user     - the viewer's username (also: username, uniqueId, nickname, userId)
//   vote     - the chat message (also: comment, message, score)
export async function readChatVote(req: NextRequest): Promise<ChatVote | NextResponse> {
  const params = new URLSearchParams(req.nextUrl.searchParams)
  if (req.method === "POST") {
    const type = req.headers.get("content-type") ?? ""
    try {
      if (type.includes("application/json")) {
        const body = (await req.json()) as Record<string, unknown>
        for (const [k, v] of Object.entries(body)) if (v != null) params.set(k, String(v))
      } else if (type.includes("form")) {
        const form = await req.formData()
        for (const [k, v] of form.entries()) params.set(k, String(v))
      }
    } catch {
      return NextResponse.json({ ok: false, error: "Bad body" }, { status: 400 })
    }
  }

  const bearer = req.headers.get("authorization")?.replace(/^Bearer\s+/i, "") ?? null
  const key = params.get("key") ?? req.headers.get("x-vote-key") ?? bearer
  if (!key) {
    return NextResponse.json(
      { ok: false, error: "Missing vote key. Use the URL from the admin console (it ends in ?key=...)." },
      { status: 401 },
    )
  }
  if (!isValidVoteKey(key)) {
    return NextResponse.json({ ok: false, error: "Wrong vote key" }, { status: 401 })
  }

  const voter =
    params.get("user") ??
    params.get("username") ??
    params.get("uniqueId") ??
    params.get("nickname") ??
    params.get("userId") ??
    ""
  const message =
    params.get("vote") ?? params.get("comment") ?? params.get("message") ?? params.get("score") ?? ""
  return { voter, message }
}
