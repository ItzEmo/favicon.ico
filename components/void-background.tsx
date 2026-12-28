"use client"

import type { CSSProperties } from "react"
import { useEffect, useRef } from "react"

type Star = { x: number; y: number; z: number; hue: number; sparkle: boolean }

type GlossyStar = {
  src: string
  className: string
  depth: number
  rotate: number
  floatAmp: number
  floatSpeed: number
  phase: number
}

const STAR_COUNT = 220
const SPEED = 0.06
const PARALLAX_PX = 28
const TILT_DEG = 4
const CLUSTER_DEPTH = 1.9

const GLOSSY_STARS: GlossyStar[] = [
  { src: "/images/stars/star-a.webp", className: "void-star--a", depth: 2.1, rotate: 0, floatAmp: 10, floatSpeed: 0.5, phase: 0 },
  { src: "/images/stars/star-b.webp", className: "void-star--b", depth: 2.5, rotate: 0, floatAmp: 8, floatSpeed: 0.66, phase: 1.9 },
  { src: "/images/stars/star-c.webp", className: "void-star--c", depth: 2.9, rotate: 0, floatAmp: 7, floatSpeed: 0.8, phase: 3.4 },
]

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
  const smokeRefs = useRef<(HTMLDivElement | null)[]>([])
  const lightRef = useRef<HTMLDivElement>(null)
  const clusterSmokeRef = useRef<HTMLDivElement>(null)
  const anchorRefs = useRef<(HTMLDivElement | null)[]>([])
  const bodyRefs = useRef<(HTMLDivElement | null)[]>([])
  const shadowRefs = useRef<(HTMLDivElement | null)[]>([])

  useEffect(() => {
    const canvas = canvasRef.current
    const image = imageRef.current
    const light = lightRef.current
    const ctx = canvas?.getContext("2d")
    if (!canvas || !image || !light || !ctx) return

    const reduceMotion = window.matchMedia("(prefers-reduced-motion: reduce)").matches
    const finePointer = window.matchMedia("(pointer: fine)").matches
    const stars = Array.from({ length: STAR_COUNT }, () => makeStar())
    let centers: { x: number; y: number }[] = []

    let width = 0
    let height = 0
    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      width = window.innerWidth
      height = window.innerHeight
      canvas.width = Math.round(width * dpr)
      canvas.height = Math.round(height * dpr)
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
      centers = anchorRefs.current.map((el) => {
        const r = el?.getBoundingClientRect()
        return r ? { x: r.left + r.width / 2, y: r.top + r.height / 2 } : { x: 0, y: 0 }
      })
    }
    resize()

    const target = { x: 0.2, y: -0.3 }
    const current = { x: 0.2, y: -0.3 }
    const onPointerMove = (e: PointerEvent) => {
      if (e.pointerType !== "mouse") return
      target.x = (e.clientX / width) * 2 - 1
      target.y = (e.clientY / height) * 2 - 1
    }

    const drawGlossyStars = (time: number) => {
      const lightX = ((current.x + 1) / 2) * width
      const lightY = ((current.y + 1) / 2) * height
      const reach = Math.max(width, height) * 1.2

      const clusterSmoke = clusterSmokeRef.current
      if (clusterSmoke) {
        clusterSmoke.style.transform = `translate3d(${-current.x * PARALLAX_PX * CLUSTER_DEPTH}px, ${-current.y * PARALLAX_PX * CLUSTER_DEPTH}px, 0)`
      }

      GLOSSY_STARS.forEach((star, i) => {
        const body = bodyRefs.current[i]
        const shadow = shadowRefs.current[i]
        const center = centers[i]
        if (!body || !shadow || !center) return

        const wave = Math.sin((time / 1000) * star.floatSpeed + star.phase)
        const lift = (wave + 1) / 2
        const floatY = -wave * star.floatAmp
        const sway = Math.sin((time / 1000) * star.floatSpeed * 0.6 + star.phase) * 3

        const px = -current.x * PARALLAX_PX * star.depth
        const py = -current.y * PARALLAX_PX * star.depth

        const dx = lightX - center.x
        const dy = lightY - center.y
        const dist = Math.hypot(dx, dy) || 1
        const nx = dx / dist
        const ny = dy / dist
        const intensity = Math.max(0.2, 1 - dist / reach)

        body.style.transform = `translate3d(${px}px, ${py + floatY}px, 0) rotateX(${-current.y * 12}deg) rotateY(${current.x * 12}deg) rotate(${star.rotate + sway}deg)`
        body.style.setProperty("--glow", intensity.toFixed(3))
        body.style.setProperty("--lx", `${(50 + nx * 32).toFixed(1)}%`)
        body.style.setProperty("--ly", `${(50 + ny * 32).toFixed(1)}%`)

        const castX = -nx * (8 + lift * 16)
        const castY = -ny * (8 + lift * 16) + 10
        const shadowScale = 0.95 - lift * 0.1
        shadow.style.transform = `translate3d(${px * 0.8 + castX}px, ${py * 0.8 + castY}px, 0) rotate(${star.rotate + sway}deg) scale(${shadowScale})`
        shadow.style.opacity = (0.75 - lift * 0.3).toFixed(3)
      })

      light.style.transform = `translate3d(${lightX}px, ${lightY}px, 0) translate(-50%, -50%)`
    }

    const draw = (dt: number, time: number) => {
      // Touch screens get a slow orbit instead of mouse tracking.
      if (!finePointer) {
        target.x = Math.sin(time / 6000) * 0.5
        target.y = Math.cos(time / 8000) * 0.4
      }
      const ease = reduceMotion ? 1 : Math.min(1, dt * 3)
      current.x += (target.x - current.x) * ease
      current.y += (target.y - current.y) * ease

      image.style.transform = `translate3d(${-current.x * PARALLAX_PX}px, ${-current.y * PARALLAX_PX}px, 0) rotateY(${current.x * TILT_DEG}deg) rotateX(${-current.y * TILT_DEG}deg) scale(1.12)`
      smokeRefs.current.forEach((el, i) => {
        if (!el) return
        const depth = 1.4 + i * 0.5
        el.style.transform = `translate3d(${-current.x * PARALLAX_PX * depth}px, ${-current.y * PARALLAX_PX * depth}px, 0)`
      })

      drawGlossyStars(time)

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

    const onResize = () => {
      resize()
      if (reduceMotion) draw(0, 0)
    }

    window.addEventListener("resize", onResize)
    if (reduceMotion) {
      draw(0, 0)
    } else {
      window.addEventListener("pointermove", onPointerMove, { passive: true })
      document.addEventListener("visibilitychange", onVisibility)
      frame = requestAnimationFrame(loop)
    }

    return () => {
      cancelAnimationFrame(frame)
      window.removeEventListener("resize", onResize)
      window.removeEventListener("pointermove", onPointerMove)
      document.removeEventListener("visibilitychange", onVisibility)
    }
  }, [])

  return (
    <div aria-hidden="true" className="void-bg pointer-events-none fixed inset-0 -z-10 overflow-hidden">
      <div ref={imageRef} className="void-bg__image absolute inset-0" />

      {["void-smoke--a", "void-smoke--b"].map((variant, i) => (
        <div
          key={variant}
          ref={(el) => {
            smokeRefs.current[i] = el
          }}
          className="absolute inset-0"
        >
          <div className={`void-smoke ${variant}`} />
        </div>
      ))}

      <div ref={lightRef} className="void-bg__light absolute left-0 top-0" />
      <canvas ref={canvasRef} className="absolute inset-0 size-full" />
      <div className="void-bg__vignette absolute inset-0" />

      <div className="void-cluster">
        <div ref={clusterSmokeRef} className="void-cluster__smoke" />
        {GLOSSY_STARS.map((star, i) => {
          const texture = { "--star-src": `url("${star.src}")` } as CSSProperties
          return (
            <div
              key={star.className}
              ref={(el) => {
                anchorRefs.current[i] = el
              }}
              className={`void-star ${star.className}`}
              style={texture}
            >
              <div
                ref={(el) => {
                  shadowRefs.current[i] = el
                }}
                className="void-star__shadow"
              />
              <div
                ref={(el) => {
                  bodyRefs.current[i] = el
                }}
                className="void-star__body"
              >
                <div className="void-star__sheen" />
              </div>
            </div>
          )
        })}
      </div>
    </div>
  )
}
