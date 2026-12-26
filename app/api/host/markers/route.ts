import { type NextRequest, NextResponse } from "next/server"
import { isAdmin } from "@/lib/admin-auth"
import { listTrackMarkers, parseTrackId } from "@/lib/track-markers"

export async function GET(request: NextRequest) {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  let trackId: string
  try {
    trackId = parseTrackId(request.nextUrl.searchParams.get("trackId"))
  } catch {
    return NextResponse.json({ error: "Invalid track" }, { status: 400 })
  }

  const markers = await listTrackMarkers(trackId)
  return NextResponse.json({ markers }, { headers: { "Cache-Control": "no-store" } })
}
