'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import dynamic from 'next/dynamic'
import Link from 'next/link'
import {
  CalendarDays,
  Compass,
  Gauge,
  ListMusic,
  Music2,
  SlidersHorizontal,
  UserPlus,
  X,
  type LucideIcon,
} from 'lucide-react'
import { cn } from '@/lib/utils'

const WelcomeCharacter = dynamic(() => import('@/components/welcome-character'), { ssr: false })

type WelcomeLink = {
  href: string
  icon: LucideIcon
  label: string
  description: string
  isNew?: boolean
}

const WELCOME_LINKS: WelcomeLink[] = [
  { href: '/submit', icon: Music2, label: 'Submit', description: 'to send in your music' },
  { href: '/tools/loudness-check', icon: Gauge, label: 'Mastering Check', description: 'to test your master' },
  { href: '/tutorial', icon: Compass, label: 'Tour', description: 'to see how it all works', isNew: true },
  { href: '/queue', icon: ListMusic, label: 'Queue', description: "to see what's up next", isNew: true },
  { href: '/schedule', icon: CalendarDays, label: 'Schedule', description: 'to catch the next stream', isNew: true },
  { href: '/mix-master', icon: SlidersHorizontal, label: 'Mix & Master', description: 'to get your track pro-ready', isNew: true },
  { href: '/sign-up', icon: UserPlus, label: 'Sign up', description: 'for a free account' },
]

const NEW_BADGE_DURATION_MS = 14 * 24 * 60 * 60 * 1000
const NEW_BADGES_ADDED_AT = Date.parse('2026-12-29T00:00:00Z')
const NEW_BADGES_EXPIRE_AT = NEW_BADGES_ADDED_AT + NEW_BADGE_DURATION_MS

export function WelcomePopup({ onClose }: { onClose: () => void }) {
  const [showNewBadges] = useState(() => Date.now() < NEW_BADGES_EXPIRE_AT)
  const [mascotReady, setMascotReady] = useState(false)
  const handleReady = useCallback(() => setMascotReady(true), [])
  const primaryRef = useRef<HTMLAnchorElement>(null)

  useEffect(() => {
    primaryRef.current?.focus({ preventScroll: true })
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose()
    }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [onClose])

  return (
    <div className="welcome-popup fixed inset-0 z-[110] flex items-center justify-center p-5">
      <button
        type="button"
        aria-label="Close welcome message"
        onClick={onClose}
        className="absolute inset-0 cursor-default bg-background/60 backdrop-blur-sm"
      />
      <div
        role="dialog"
        aria-modal="true"
        aria-labelledby="welcome-popup-title"
        className="welcome-popup__card relative flex w-full max-w-xs flex-col items-center gap-4 rounded-3xl border border-border bg-card px-6 pt-6 pb-20 text-center text-card-foreground shadow-2xl"
      >
        <button
          type="button"
          onClick={onClose}
          aria-label="Close"
          className="absolute top-3 right-3 flex h-8 w-8 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-muted hover:text-foreground focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
        >
          <X className="h-4 w-4" aria-hidden="true" />
        </button>

        <h2 id="welcome-popup-title" className="flex w-full flex-col items-center gap-1 text-xl font-bold">
          <span>Welcome to</span>
          <span className="logo-shine relative block w-full max-w-56">
            <img
              src="/images/emos-radio-logo.webp"
              alt="Emo's Radio"
              width={1117}
              height={702}
              className="h-auto w-full select-none"
              draggable={false}
            />
          </span>
        </h2>

        <ul
          aria-label="Quick links"
          className="flex max-h-48 w-full snap-y snap-mandatory scroll-py-3 flex-col gap-1.5 overflow-y-auto overscroll-contain py-3 pr-1 text-left text-sm leading-snug [mask-image:linear-gradient(to_bottom,transparent,black_12px,black_calc(100%-24px),transparent)] [scrollbar-color:var(--color-primary)_transparent] [scrollbar-width:thin]"
        >
          {WELCOME_LINKS.map(({ href, icon: Icon, label, description, isNew }, index) => (
            <li key={href} className="shrink-0 snap-start">
              <Link
                ref={index === 0 ? primaryRef : undefined}
                href={href}
                onClick={onClose}
                className="flex items-center gap-3 rounded-2xl bg-muted/60 px-3 py-2 transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary"
              >
                <Icon className="h-4 w-4 shrink-0 text-primary" aria-hidden="true" />
                <span className="min-w-0 flex-1">
                  <span className="font-semibold">{label}</span>
                  <span className="text-muted-foreground"> {description}</span>
                </span>
                  {isNew && showNewBadges && (
                  <span className="shrink-0 rounded-full bg-primary/20 px-1.5 py-0.5 text-[9px] font-bold uppercase leading-none tracking-wider text-primary">
                    New
                  </span>
                )}
              </Link>
            </li>
          ))}
        </ul>

        <div
          aria-hidden="true"
          className={cn(
            'welcome-popup__sticker absolute -bottom-12 left-1/2 h-28 w-28 overflow-hidden rounded-full border-4 border-card bg-primary/25 shadow-xl',
            mascotReady && 'welcome-popup__sticker--ready',
          )}
        >
          <div className="absolute inset-x-0 -top-2 -bottom-6">
            <WelcomeCharacter onReady={handleReady} />
          </div>
        </div>
      </div>
    </div>
  )
}
