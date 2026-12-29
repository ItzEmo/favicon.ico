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

const START_INDEX = 1

const NEW_BADGE_DURATION_MS = 14 * 24 * 60 * 60 * 1000
const NEW_BADGES_ADDED_AT = Date.parse('2026-12-29T00:00:00Z')
const NEW_BADGES_EXPIRE_AT = NEW_BADGES_ADDED_AT + NEW_BADGE_DURATION_MS

export function WelcomePopup({ onClose }: { onClose: () => void }) {
  const [showNewBadges] = useState(() => Date.now() < NEW_BADGES_EXPIRE_AT)
  const [mascotReady, setMascotReady] = useState(false)
  const handleReady = useCallback(() => setMascotReady(true), [])
  const primaryRef = useRef<HTMLAnchorElement>(null)
  const wheelRef = useRef<HTMLUListElement>(null)

  useEffect(() => {
    const wheel = wheelRef.current
    if (!wheel) return
    const reduceMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    let frame = 0
    let activeIndex = START_INDEX
    let audio: AudioContext | null = null

    const playClick = () => {
      try {
        audio ??= new AudioContext()
        if (audio.state === 'suspended') void audio.resume()
        const now = audio.currentTime
        const osc = audio.createOscillator()
        const gain = audio.createGain()
        osc.type = 'square'
        osc.frequency.setValueAtTime(1800, now)
        osc.frequency.exponentialRampToValueAtTime(600, now + 0.03)
        gain.gain.setValueAtTime(0.06, now)
        gain.gain.exponentialRampToValueAtTime(0.0001, now + 0.04)
        osc.connect(gain).connect(audio.destination)
        osc.start(now)
        osc.stop(now + 0.05)
      } catch {
        // Audio can be unavailable (autoplay policy, old browsers); the wheel still works silently.
      }
    }

    const update = () => {
      frame = 0
      const box = wheel.getBoundingClientRect()
      const center = box.top + box.height / 2
      const half = box.height / 2
      let closestIndex = activeIndex
      let closestDistance = Infinity
      for (const [index, item] of (Array.from(wheel.children) as HTMLElement[]).entries()) {
        const rect = item.getBoundingClientRect()
        const distance = Math.max(-1.6, Math.min(1.6, (rect.top + rect.height / 2 - center) / half))
        const depth = Math.abs(distance)
        const lift = Math.max(0, 1 - depth / 0.45)
        item.style.opacity = String(Math.max(0.15, 1 - depth * 0.6))
        item.style.zIndex = String(lift > 0 ? 10 + Math.round(lift * 10) : 1)
        item.style.transform = reduceMotion
          ? lift > 0.5
            ? 'scale(1.04)'
            : ''
          : `perspective(420px) rotateX(${-distance * 55}deg) translateZ(${lift * 26 - depth * 18}px) scale(${1 - depth * 0.08 + lift * 0.06})`
        item.dataset.active = depth < 0.3 ? 'true' : 'false'
        if (depth < closestDistance) {
          closestDistance = depth
          closestIndex = index
        }
      }
      return closestIndex
    }

    const onScroll = () => {
      if (frame) return
      frame = requestAnimationFrame(() => {
        const next = update()
        if (next !== activeIndex) {
          activeIndex = next
          playClick()
        }
      })
    }

    const startItem = wheel.children[START_INDEX] as HTMLElement | undefined
    if (startItem) {
      wheel.scrollTop = startItem.offsetTop - (wheel.clientHeight - startItem.offsetHeight) / 2
    }
    update()
    wheel.addEventListener('scroll', onScroll, { passive: true })
    window.addEventListener('resize', onScroll)
    return () => {
      cancelAnimationFrame(frame)
      void audio?.close()
      wheel.removeEventListener('scroll', onScroll)
      window.removeEventListener('resize', onScroll)
    }
  }, [])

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
          ref={wheelRef}
          aria-label="Quick links, scroll for more"
          className="relative z-10 -mx-10 flex h-48 w-[calc(100%+5rem)] snap-y snap-mandatory flex-col gap-1.5 overflow-y-auto overscroll-contain px-13 py-18 text-left text-sm leading-snug [mask-image:linear-gradient(to_bottom,transparent,black_30%,black_70%,transparent)] [scrollbar-width:none] [&::-webkit-scrollbar]:hidden"
        >
          {WELCOME_LINKS.map(({ href, icon: Icon, label, description, isNew }, index) => (
            <li
              key={href}
              data-active={index === START_INDEX ? 'true' : 'false'}
              className="group relative shrink-0 snap-center snap-always will-change-transform"
            >
              <Link
                ref={index === START_INDEX ? primaryRef : undefined}
                href={href}
                onClick={onClose}
                className="flex items-center gap-3 rounded-2xl border border-transparent bg-muted/60 px-3 py-2 transition-colors hover:bg-muted focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-primary group-data-[active=true]:border-primary/50 group-data-[active=true]:bg-card group-data-[active=true]:shadow-xl group-data-[active=true]:shadow-primary/30"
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
