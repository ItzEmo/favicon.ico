import { NextResponse, type NextRequest } from "next/server"
import { parseScore, recordLiveVote } from "@/lib/live-poll"
import { readChatVote } from "@/lib/chat-webhook"

export const dynamic = "force-dynamic"

// Track rating webhook: chat messages with a 1-10 score go to the poll that is currently open.
// Arena battle votes (A / B) use their own webhook at /api/arena/vote.
async function handle(req: NextRequest) {
  const input = await readChatVote(req)
  if (input instanceof NextResponse) return input

  const score = parseScore(input.message)
  if (score === null) return NextResponse.json({ ok: false, error: "No 1-10 score in message" })

  const result = await recordLiveVote(input.voter, score)
  return NextResponse.json(result, { status: result.ok ? 200 : 409 })
}

export const GET = handle
export const POST = handle
