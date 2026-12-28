"use client"

import Image from "next/image"
import { useEffect, useRef } from "react"

const PARALLAX_PX = 28
const TILT_DEG = 4

export function HeroLogo() {
  const imageRef = useRef<HTMLImageElement>(null)

  useEffect(() => {
    const image = imageRef.current
    if (!image) return

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    const finePointer = window.matchMedia("(pointer: fine)").matches
    const target = { x: 0.2, y: -0.3 }
    const current = { x: 0.2, y: -0.3 }
    let width = window.innerWidth
    let height = window.innerHeight
    let frame = 0
    let last = performance.now()

    const onPointerMove = (event: PointerEvent) => {
      if (event.pointerType !== "mouse") return
      target.x = (event.clientX / width) * 2 - 1
      target.y = (event.clientY / height) * 2 - 1
    }

    const onResize = () => {
      width = window.innerWidth
      height = window.innerHeight
    }

    const draw = (time: number) => {
      if (!finePointer) {
        target.x = Math.sin(time / 6000) * 0.5
        target.y = Math.cos(time / 8000) * 0.4
      }
      const dt = Math.min((time - last) / 1000, 0.05)
      last = time
      const ease = reduceMotion ? 1 : Math.min(1, dt * 3)
      current.x += (target.x - current.x) * ease
      current.y += (target.y - current.y) * ease

      image.style.transform = `translate3d(${-current.x * PARALLAX_PX}px, ${-current.y * PARALLAX_PX}px, 0) rotateY(${current.x * TILT_DEG}deg) rotateX(${-current.y * TILT_DEG}deg)`

      if (!reduceMotion) frame = requestAnimationFrame(draw)
    }

    window.addEventListener("resize", onResize)
    if (reduceMotion) {
      draw(performance.now())
    } else {
      window.addEventListener("pointermove", onPointerMove, { passive: true })
      frame = requestAnimationFrame(draw)
    }

    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener("resize", onResize)
      window.removeEventListener("pointermove", onPointerMove)
    }
  }, [])

  return (
    <Image
      ref={imageRef}
      src="/emo-neon-logo.png"
      alt="Emo's Radio"
      width={597}
      height={575}
      priority
      className="neon-shine h-auto w-[min(80vw,420px)] will-change-transform"
    />
  )
}
