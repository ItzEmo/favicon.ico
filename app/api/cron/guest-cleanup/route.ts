import { type NextRequest, NextResponse } from "next/server"
import { purgePlayedHistory, purgePreviousYearRankings } from "@/lib/guest-cleanup"
import { purgeOrphanMarkers } from "@/lib/track-markers"

export async function GET(request: NextRequest) {
  const secret = process.env.CRON_SECRET
  if (secret && request.headers.get("authorization") !== `Bearer ${secret}`) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }
  const deleted = await purgePlayedHistory()
  const rankings = await purgePreviousYearRankings()
  const markers = await purgeOrphanMarkers()
  return NextResponse.json({ deleted, rankings, markers })
}
