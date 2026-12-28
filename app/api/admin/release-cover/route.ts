import { type NextRequest, NextResponse } from "next/server"
import { del, get, head } from "@vercel/blob"
import { handleUpload, type HandleUploadBody } from "@vercel/blob/client"
import { revalidatePath } from "next/cache"
import { isAdmin } from "@/lib/admin-auth"
import {
  RELEASE_COVER_PREFIX,
  getReleaseCountdown,
  isCoverPath,
  setReleaseCountdown,
} from "@/lib/release-countdown"

const MAX_BYTES = 20 * 1024 * 1024
const IMAGE_TYPES = ["image/jpeg", "image/png", "image/webp", "image/gif", "image/avif"]
const EXTENSIONS = ["jpg", "jpeg", "png", "webp", "gif", "avif"]

async function deleteStored(url: string | null) {
  if (!url?.startsWith(RELEASE_COVER_PREFIX)) return
  const path = decodeURIComponent(url.slice(RELEASE_COVER_PREFIX.length))
  if (isCoverPath(path)) await del(path).catch(() => {})
}

async function saveCover(cover: string | null) {
  const current = await getReleaseCountdown()
  await setReleaseCountdown({ ...current, cover })
  if (current.cover !== cover) await deleteStored(current.cover)
  revalidatePath("/")
  revalidatePath("/admin")
  return NextResponse.json({ url: cover })
}

// The countdown is public, so the stored cover is served to everyone.
export async function GET(request: NextRequest) {
  const pathname = request.nextUrl.searchParams.get("p") ?? ""
  if (!isCoverPath(pathname)) return new NextResponse("Not found", { status: 404 })
  const result = await get(pathname, { access: "private" })
  if (!result?.stream) return new NextResponse("Not found", { status: 404 })
  return new NextResponse(result.stream, {
    headers: {
      "Content-Type": result.blob.contentType ?? "image/jpeg",
      "Cache-Control": "public, max-age=31536000, immutable",
    },
  })
}

export async function POST(request: NextRequest) {
  if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })

  const body = (await request.json().catch(() => null)) as HandleUploadBody | { pathname?: string } | null
  if (!body) return NextResponse.json({ error: "Invalid request" }, { status: 400 })

  if ("type" in body && typeof body.type === "string" && body.type.startsWith("blob.")) {
    try {
      const json = await handleUpload({
        body: body as HandleUploadBody,
        request,
        onBeforeGenerateToken: async (pathname) => {
          const ext = pathname.toLowerCase().split(".").pop() ?? ""
          if (!isCoverPath(pathname) || !EXTENSIONS.includes(ext)) throw new Error("Use a JPG, PNG, WEBP or GIF file")
          return { allowedContentTypes: IMAGE_TYPES, maximumSizeInBytes: MAX_BYTES, addRandomSuffix: true }
        },
        onUploadCompleted: async () => {},
      })
      return NextResponse.json(json)
    } catch (error) {
      return NextResponse.json({ error: (error as Error).message }, { status: 400 })
    }
  }

  const { pathname } = body as { pathname?: string }
  if (typeof pathname !== "string" || !isCoverPath(pathname)) {
    return NextResponse.json({ error: "Upload not found" }, { status: 400 })
  }
  const info = await head(pathname).catch(() => null)
  if (!info) return NextResponse.json({ error: "Upload not found" }, { status: 400 })
  if (info.size > MAX_BYTES || !IMAGE_TYPES.includes(info.contentType)) {
    await del(pathname).catch(() => {})
    return NextResponse.json({ error: "Use an image under 20 MB" }, { status: 400 })
  }
  return saveCover(`${RELEASE_COVER_PREFIX}${encodeURIComponent(pathname)}`)
}

export async function DELETE() {
  if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  return saveCover(null)
}
