"use client"

import { useEffect, useRef } from "react"

type Star = { x: number; y: number; z: number; hue: number; sparkle: boolean }

const STAR_COUNT = 220
const SPEED = 0.06
const PARALLAX_PX = 28
const TILT_DEG = 4

function makeStar(z = Math.random()): Star {
  return {
    x: (Math.random() * 2 - 1) * 1.4,
    y: (Math.random() * 2 - 1) * 1.4,
    z: Math.max(z, 0.02),
    hue: 270 + Math.random() * 40,
    sparkle: Math.random() < 0.12,
  }
}

export function VoidBackground() {
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const imageRef = useRef<HTMLDivElement>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    const image = imageRef.current
    const ctx = canvas?.getContext("2d")
    if (!canvas || !image || !ctx) return

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    const finePointer = window.matchMedia("(pointer: fine)").matches
    const stars = Array.from({ length: STAR_COUNT }, () => makeStar())

    let width = 0
    let height = 0
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      width = window.innerWidth
      height = window.innerHeight
      canvas.width = Math.round(width * dpr)
      canvas.height = Math.round(height * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    resize()

    const target = { x: 0, y: 0 }
    const current = { x: 0, y: 0 }
    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return
      target.x = (e.clientX / width) * 2 - 1
      target.y = (e.clientY / height) * 2 - 1
    }

    const draw = (dt: number, time: number) => {
      // Touch screens get a slow orbit instead of mouse tracking.
      if (!finePointer) {
        target.x = Math.sin(time / 6000) * 0.5
        target.y = Math.cos(time / 8000) * 0.4
      }
      current.x += (target.x - current.x) * Math.min(1, dt * 3)
      current.y += (target.y - current.y) * Math.min(1, dt * 3)

      image.style.transform = `translate3d(${-current.x * PARALLAX_PX}px, ${-current.y * PARALLAX_PX}px, 0) rotateY(${current.x * TILT_DEG}deg) rotateX(${-current.y * TILT_DEG}deg) scale(1.12)`

      ctx.clearRect(0, 0, width, height)
      const cx = width / 2 - current.x * PARALLAX_PX * 2.5
      const cy = height / 2 - current.y * PARALLAX_PX * 2.5
      const fov = Math.max(width, height) * 0.5

      for (const star of stars) {
        star.z -= SPEED * dt
        if (star.z <= 0.02) Object.assign(star, makeStar(1))

        const sx = cx + (star.x / star.z) * fov
        const sy = cy + (star.y / star.z) * fov
        if (sx < -40 || sx > width + 40 || sy < -40 || sy > height + 40) {
          Object.assign(star, makeStar(1))
          continue
        }

        const depth = 1 - star.z
        const alpha = Math.min(1, depth * 1.4) * (star.z > 0.9 ? (1 - star.z) * 10 : 1)
        const size = 0.4 + depth * 1.8
        ctx.fillStyle = `hsla(${star.hue}, 90%, 80%, ${alpha})`

        if (star.sparkle) {
          const arm = size * 5
          ctx.globalAlpha = alpha * 0.8
          ctx.fillRect(sx - arm, sy - 0.5, arm * 2, 1)
          ctx.fillRect(sx - 0.5, sy - arm, 1, arm * 2)
          ctx.globalAlpha = 1
        }
        ctx.beginPath()
        ctx.arc(sx, sy, size, 0, Math.PI * 2)
        ctx.fill()
      }
    }

    let frame = 0
    let last = performance.now()
    const loop = (now: number) => {
      const dt = Math.min((now - last) / 1000, 0.05)
      last = now
      draw(dt, now)
      frame = requestAnimationFrame(loop)
    }

    const onVisibility = () => {
      cancelAnimationFrame(frame)
      if (!document.hidden && !reduceMotion) {
        last = performance.now()
        frame = requestAnimationFrame(loop)
      }
    }

    window.addEventListener("resize", resize)
    if (reduceMotion) {
      draw(0, 0)
    } else {
      window.addEventListener("pointermove", onPointerMove, { passive: true })
      document.addEventListener("visibilitychange", onVisibility)
      frame = requestAnimationFrame(loop)
    }

    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener("resize", resize)
      window.removeEventListener("pointermove", onPointerMove)
      document.removeEventListener("visibilitychange", onVisibility)
    }
  }, [])

  return (
    <div aria-hidden="true" className="void-bg pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <div ref={imageRef} className="void-bg__image absolute inset-0" />
      <canvas ref={canvasRef} className="absolute inset-0 size-full" />
      <div className="void-bg__vignette absolute inset-0" />
    </div>
  )
}
