import { ArenaOverlay, type OverlayView } from "@/components/arena-overlay"

export const metadata = {
  title: "Arena Battles Overlay",
  robots: { index: false, follow: false },
}

export default async function ArenaOverlayPage({
  searchParams,
}: {
  searchParams: Promise<{ view?: string; sound?: string; volume?: string; indicator?: string }>
}) {
  const { view, sound, volume, indicator } = await searchParams
  const mode: OverlayView = view === "matchup" || view === "bracket" ? view : "full"
  const parsed = Number.parseInt(volume ?? "", 10)
  const level = sound === "off" ? 0 : Number.isFinite(parsed) ? Math.min(100, Math.max(0, parsed)) / 100 : 0.8
  return <ArenaOverlay view={mode} volume={level} indicator={indicator !== "off"} />
}
