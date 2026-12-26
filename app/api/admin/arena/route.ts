import { NextResponse } from "next/server"
import { isAdmin } from "@/lib/admin-auth"
import { getAdminArenaState } from "@/lib/arena"

export const dynamic = "force-dynamic"

// Includes signup contact details, so admins only.
export async function GET() {
  if (!(await isAdmin())) return NextResponse.json({ error: "Unauthorized" }, { status: 401 })
  return NextResponse.json(await getAdminArenaState(), { headers: { "Cache-Control": "no-store" } })
}
