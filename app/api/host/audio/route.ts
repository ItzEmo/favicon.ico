import { type NextRequest, NextResponse } from "next/server"
import { get } from "@vercel/blob"
import { isAdmin } from "@/lib/admin-auth"

const RANGE_PATTERN = /^bytes=\d*-\d*$/

// Streams a private audio blob to the authenticated host only. Byte-range
// requests are forwarded to Blob storage so the browser can seek and buffer
// in chunks instead of holding one long download open.
export async function GET(request: NextRequest) {
  if (!(await isAdmin())) {
    return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  }

  const pathname = request.nextUrl.searchParams.get("pathname")
  if (!pathname) {
    return NextResponse.json({ error: "Missing pathname" }, { status: 400 })
  }

  const rawRange = request.headers.get("range")
  const range = rawRange && RANGE_PATTERN.test(rawRange) && rawRange !== "bytes=-" ? rawRange : null

  try {
    const result = await get(pathname, {
      access: "private",
      ifNoneMatch: range ? undefined : (request.headers.get("if-none-match") ?? undefined),
      headers: range ? { Range: range } : undefined,
    })

    if (!result) {
      return new NextResponse("Not found", { status: 404 })
    }

    if (result.statusCode === 304) {
      return new NextResponse(null, {
        status: 304,
        headers: {
          ETag: result.blob.etag,
          "Cache-Control": "private, no-cache",
        },
      })
    }

    const headers = new Headers({
      "Content-Type": result.blob.contentType,
      ETag: result.blob.etag,
      "Cache-Control": "private, no-cache",
      "Accept-Ranges": "bytes",
    })

    const contentLength = result.headers.get("content-length")
    if (contentLength) headers.set("Content-Length", contentLength)

    const contentRange = result.headers.get("content-range")
    if (contentRange) {
      headers.set("Content-Range", contentRange)
      return new NextResponse(result.stream, { status: 206, headers })
    }

    return new NextResponse(result.stream, { status: 200, headers })
  } catch (error) {
    const message = (error as Error).message
    if (range && /416|range not satisfiable/i.test(message)) {
      return new NextResponse(null, { status: 416, headers: { "Accept-Ranges": "bytes" } })
    }
    console.error("audio stream error:", message)
    return NextResponse.json({ error: "Failed to serve audio" }, { status: 500 })
  }
}
