import { NextResponse } from "next/server"
import { getArenaState } from "@/lib/arena"

export const dynamic = "force-dynamic"

// Polled by the stream overlay and the public Arena page. No contact info.
export async function GET() {
  return NextResponse.json(await getArenaState(), { headers: { "Cache-Control": "no-store" } })
}
