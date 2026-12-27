import type { Metadata } from "next"
import Link from "next/link"
import { Clapperboard } from "lucide-react"
import { PageHeader } from "@/components/page-header"
import { TutorialPlayer } from "@/components/tutorial/tutorial-player"
import { TUTORIAL_CHAPTERS } from "@/lib/tutorial-chapters"

export const metadata: Metadata = {
  title: "Site Tour",
  description:
    "Watch Emo walk you through Emo's Radio — the queue, submitting tracks, the Vault, producer tools, the Arena, Ranks, and more.",
}

export default function TutorialPage() {
  return (
    <>
      <PageHeader
        icon={Clapperboard}
        eyebrow="Watch the tour"
        title="Site"
        accent="Tour"
        description="New here? Let Emo walk you through every corner of the station, from dropping your first track to climbing the Ranks."
      />

      <section className="mx-auto flex w-full max-w-5xl flex-col gap-10 px-4 py-12 sm:px-6">
        <TutorialPlayer />

        <details className="group rounded-2xl border border-border bg-card p-5 sm:p-6">
          <summary className="cursor-pointer list-none text-sm font-bold uppercase tracking-wider text-foreground marker:hidden">
            <span className="text-primary">+</span> Read the transcript
          </summary>
          <ol className="mt-6 flex flex-col gap-6">
            {TUTORIAL_CHAPTERS.map((chapter) => (
              <li key={chapter.id} className="flex flex-col gap-2">
                <h2 className="text-base font-bold text-foreground">
                  <Link href={chapter.href} className="hover:text-primary hover:underline">
                    {chapter.title}
                  </Link>
                </h2>
                <p className="text-pretty leading-relaxed text-muted-foreground">{chapter.lines.join(" ")}</p>
              </li>
            ))}
          </ol>
        </details>
      </section>
    </>
  )
}
