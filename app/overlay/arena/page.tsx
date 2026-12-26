import { ArenaOverlay, type OverlayView } from "@/components/arena-overlay"

export const metadata = {
  title: "Arena Battles Overlay",
  robots: { index: false, follow: false },
}

export default async function ArenaOverlayPage({ searchParams }: { searchParams: Promise<{ view?: string }> }) {
  const { view } = await searchParams
  const mode: OverlayView = view === "matchup" || view === "bracket" ? view : "full"
  return <ArenaOverlay view={mode} />
}
