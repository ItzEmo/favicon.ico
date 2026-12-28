import { NextResponse, type NextRequest } from "next/server"
import { isValidVoteKey, parseScore, recordLiveVote } from "@/lib/live-poll"
import { chatVoter, parseSide } from "@/lib/arena-votes"
import { castBattleVote } from "@/lib/arena-decide"

export const dynamic = "force-dynamic"

// Webhook for TikTok chat bridges (TikFinity, Streamer.bot, Social Stream Ninja...).
// Accepts GET query params or a POST JSON/form body with:
//   key      - the vote key shown in the admin console
//   user     - the viewer's TikTok username (also: username, nickname, uniqueId, userId)
//   vote     - the score or chat message, e.g. 5, "9" or "10/10" (also: comment, message, score),
//              or "A" / "B" to vote in the Arena battle that is on stage
// Extra fields such as platform or pollId are ignored; votes go to the poll that is currently open.
async function handle(req: NextRequest) {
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
      { ok: false, error: "Missing vote key. Use the POST URL from the admin console (it ends in ?key=...)." },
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
  // "A" / "B" goes to the Arena battle on stage; numbers go to the track poll.
  const side = parseSide(message)
  if (side) {
    const result = await castBattleVote(chatVoter(voter), side)
    return NextResponse.json(result, { status: result.ok ? 200 : 409 })
  }

  const score = parseScore(message)
  if (score === null) return NextResponse.json({ ok: false, error: "No 1-10 score in message" })

  const result = await recordLiveVote(voter, score)
  return NextResponse.json(result, { status: result.ok ? 200 : 409 })
}

export const GET = handle
export const POST = handle
