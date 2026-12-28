import { NextResponse, type NextRequest } from "next/server"
import { readChatVote } from "@/lib/chat-webhook"
import { chatVoter, parseSide } from "@/lib/arena-votes"
import { castBattleVote } from "@/lib/arena-decide"

export const dynamic = "force-dynamic"

// Arena battle webhook: chat messages "A" or "B" vote in the battle that is on stage.
async function handle(req: NextRequest) {
  const input = await readChatVote(req)
  if (input instanceof NextResponse) return input

  const side = parseSide(input.message)
  if (!side) return NextResponse.json({ ok: false, error: "No A or B in message" })

  const result = await castBattleVote(chatVoter(input.voter), side)
  return NextResponse.json(result, { status: result.ok ? 200 : 409 })
}

export const GET = handle
export const POST = handle
