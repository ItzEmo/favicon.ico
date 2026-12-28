"use client"

import { useEffect, useId, useRef } from "react"

type Star = { x: number; y: number; z: number; hue: number; sparkle: boolean }

type GlossyStar = {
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

const GLOSSY_STARS: GlossyStar[] = [
  { className: "void-star--a", depth: 2.2, rotate: -8, floatAmp: 12, floatSpeed: 0.55, phase: 0 },
  { className: "void-star--b", depth: 2.6, rotate: 7, floatAmp: 9, floatSpeed: 0.7, phase: 1.9 },
  { className: "void-star--c", depth: 1.8, rotate: 4, floatAmp: 11, floatSpeed: 0.48, phase: 3.4 },
]

// Slim, deeply concave arms like the reference artwork.
const STAR_PATH = "M50 2 C54 36 64 46 98 50 C64 54 54 64 50 98 C46 64 36 54 2 50 C36 46 46 36 50 2Z"

// Each arm is split along its ridge into two bevelled faces; a face's normal points toward its valley.
const FACETS = [-90, 0, 90, 180].flatMap((tip) =>
  [-1, 1].map((side) => {
    const toPoint = (deg: number, r: number) => {
      const rad = (deg * Math.PI) / 180
      return `${(50 + Math.cos(rad) * r).toFixed(2)},${(50 + Math.sin(rad) * r).toFixed(2)}`
    }
    const normal = ((tip + side * 90) * Math.PI) / 180
    return {
      points: `50,50 ${toPoint(tip, 80)} ${toPoint(tip + side * 45, 80)}`,
      nx: Math.cos(normal),
      ny: Math.sin(normal),
    }
  }),
)
const RIDGES = [-90, 0, 90, 180].map((deg) => {
  const rad = (deg * Math.PI) / 180
  return { x: 50 + Math.cos(rad) * 44, y: 50 + Math.sin(rad) * 44 }
})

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
  const uid = useId().replace(/:/g, "")
  const canvasRef = useRef<HTMLCanvasElement>(null)
  const imageRef = useRef<HTMLDivElement>(null)
  const smokeRefs = useRef<(HTMLDivElement | null)[]>([])
  const lightRef = useRef<HTMLDivElement>(null)
  const anchorRefs = useRef<(HTMLDivElement | null)[]>([])
  const bodyRefs = useRef<(HTMLDivElement | null)[]>([])
  const shadowRefs = useRef<(HTMLDivElement | null)[]>([])
  const shadeRefs = useRef<(SVGLinearGradientElement | null)[]>([])
  const rimRefs = useRef<(SVGLinearGradientElement | null)[]>([])
  const glossRefs = useRef<(SVGRadialGradientElement | null)[]>([])
  const facetRefs = useRef<(SVGPolygonElement | null)[][]>([])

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

      GLOSSY_STARS.forEach((star, i) => {
        const body = bodyRefs.current[i]
        const shadow = shadowRefs.current[i]
        const center = centers[i]
        if (!body || !shadow || !center) return

        const wave = Math.sin((time / 1000) * star.floatSpeed + star.phase)
        const lift = (wave + 1) / 2
        const floatY = -wave * star.floatAmp
        const sway = Math.sin((time / 1000) * star.floatSpeed * 0.6 + star.phase) * 4

        const px = -current.x * PARALLAX_PX * star.depth
        const py = -current.y * PARALLAX_PX * star.depth

        const dx = lightX - center.x
        const dy = lightY - center.y
        const dist = Math.hypot(dx, dy) || 1
        const nx = dx / dist
        const ny = dy / dist
        const intensity = Math.max(0.25, 1 - dist / reach)

        body.style.transform = `translate3d(${px}px, ${py + floatY}px, 0) rotateX(${-current.y * 14}deg) rotateY(${current.x * 14}deg) rotate(${star.rotate + sway}deg)`
        body.style.setProperty("--glow", intensity.toFixed(3))

        const castX = -nx * (10 + lift * 18)
        const castY = -ny * (10 + lift * 18) + 8
        const shadowScale = 0.96 - lift * 0.12
        shadow.style.transform = `translate3d(${px * 0.8 + castX}px, ${py * 0.8 + castY}px, 0) rotate(${star.rotate + sway}deg) scale(${shadowScale})`
        shadow.style.opacity = (0.7 - lift * 0.3).toFixed(3)

        FACETS.forEach((facet, k) => {
          const el = facetRefs.current[i]?.[k]
          if (!el) return
          const lit = Math.max(0, facet.nx * nx + facet.ny * ny)
          el.style.opacity = (0.03 + lit * lit * 0.45 * (0.5 + intensity * 0.5)).toFixed(3)
        })

        const angle = (Math.atan2(ny, nx) * 180) / Math.PI + 180
        const rotation = `rotate(${angle.toFixed(1)} 0.5 0.5)`
        shadeRefs.current[i]?.setAttribute("gradientTransform", rotation)
        rimRefs.current[i]?.setAttribute("gradientTransform", rotation)
        const gloss = glossRefs.current[i]
        if (gloss) {
          const gx = (0.5 + nx * 0.2).toFixed(3)
          const gy = (0.5 + ny * 0.2).toFixed(3)
          gloss.setAttribute("cx", gx)
          gloss.setAttribute("cy", gy)
          gloss.setAttribute("fx", gx)
          gloss.setAttribute("fy", gy)
        }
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

      {GLOSSY_STARS.map((star, i) => {
        const shadeId = `${uid}-shade-${i}`
        const rimId = `${uid}-rim-${i}`
        const glossId = `${uid}-gloss-${i}`
        const clipId = `${uid}-clip-${i}`
        const ridgeId = `${uid}-ridge-${i}`
        return (
          <div
            key={star.className}
            ref={(el) => {
              anchorRefs.current[i] = el
            }}
            className={`void-star ${star.className}`}
          >
            <div className="void-star__haze" />
            <div
              ref={(el) => {
                shadowRefs.current[i] = el
              }}
              className="void-star__shadow"
            >
              <svg viewBox="0 0 100 100" className="size-full">
                <path d={STAR_PATH} className="void-star__shadow-shape" />
              </svg>
            </div>
            <div
              ref={(el) => {
                bodyRefs.current[i] = el
              }}
              className="void-star__body"
            >
              <svg viewBox="0 0 100 100" className="size-full overflow-visible">
                <defs>
                  <linearGradient
                    id={shadeId}
                    ref={(el) => {
                      shadeRefs.current[i] = el
                    }}
                    x1="0"
                    y1="0.5"
                    x2="1"
                    y2="0.5"
                  >
                    <stop offset="0%" className="void-star__stop-lit" />
                    <stop offset="50%" className="void-star__stop-mid" />
                    <stop offset="100%" className="void-star__stop-dark" />
                  </linearGradient>
                  <linearGradient
                    id={rimId}
                    ref={(el) => {
                      rimRefs.current[i] = el
                    }}
                    x1="0"
                    y1="0.5"
                    x2="1"
                    y2="0.5"
                  >
                    <stop offset="0%" className="void-star__stop-rim-hot" />
                    <stop offset="45%" className="void-star__stop-rim" />
                    <stop offset="100%" className="void-star__stop-rim-cool" />
                  </linearGradient>
                  <radialGradient
                    id={glossId}
                    ref={(el) => {
                      glossRefs.current[i] = el
                    }}
                    cx="0.5"
                    cy="0.5"
                    r="0.22"
                  >
                    <stop offset="0%" className="void-star__stop-gloss" />
                    <stop offset="100%" className="void-star__stop-clear" />
                  </radialGradient>
                  <radialGradient id={ridgeId} cx="0.5" cy="0.5" r="0.5">
                    <stop offset="0%" className="void-star__stop-gloss" />
                    <stop offset="60%" className="void-star__stop-rim" />
                    <stop offset="100%" className="void-star__stop-ridge-end" />
                  </radialGradient>
                  <clipPath id={clipId}>
                    <path d={STAR_PATH} />
                  </clipPath>
                </defs>
                <path d={STAR_PATH} fill={`url(#${shadeId})`} />
                <g clipPath={`url(#${clipId})`}>
                  {FACETS.map((facet, k) => (
                    <polygon
                      key={facet.points}
                      ref={(el) => {
                        facetRefs.current[i] ??= []
                        facetRefs.current[i][k] = el
                      }}
                      points={facet.points}
                      className="void-star__facet"
                    />
                  ))}
                  <path d={STAR_PATH} stroke={`url(#${rimId})`} className="void-star__tube" />
                  {RIDGES.map((ridge) => (
                    <line
                      key={`${ridge.x}-${ridge.y}`}
                      x1="50"
                      y1="50"
                      x2={ridge.x}
                      y2={ridge.y}
                      stroke={`url(#${ridgeId})`}
                      className="void-star__ridge"
                    />
                  ))}
                </g>
                <path d={STAR_PATH} fill={`url(#${glossId})`} className="void-star__gloss" />
                <path d={STAR_PATH} className="void-star__outline" />
                <path d={STAR_PATH} stroke={`url(#${rimId})`} className="void-star__rim" />
              </svg>
            </div>
            <span className="void-sparkle void-sparkle--1" />
            <span className="void-sparkle void-sparkle--2" />
            <span className="void-sparkle void-sparkle--3" />
            <span className="void-mote void-mote--1" />
            <span className="void-mote void-mote--2" />
          </div>
        )
      })}
    </div>
  )
}
