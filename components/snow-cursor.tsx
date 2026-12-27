'use client'

import { useEffect, useRef } from 'react'

type Flake = {
  x: number
  y: number
  vx: number
  vy: number
  size: number
  life: number
  maxLife: number
  rotation: number
  spin: number
  crystal: boolean
}

const MAX_FLAKES = 160
const SPAWN_DISTANCE = 6

function drawCrystal(ctx: CanvasRenderingContext2D, size: number) {
  ctx.beginPath()
  for (let i = 0; i < 6; i++) {
    const angle = (Math.PI / 3) * i
    const cos = Math.cos(angle)
    const sin = Math.sin(angle)
    ctx.moveTo(0, 0)
    ctx.lineTo(cos * size, sin * size)
    const bx = cos * size * 0.55
    const by = sin * size * 0.55
    const branch = size * 0.3
    ctx.moveTo(bx, by)
    ctx.lineTo(bx + Math.cos(angle + 0.7) * branch, by + Math.sin(angle + 0.7) * branch)
    ctx.moveTo(bx, by)
    ctx.lineTo(bx + Math.cos(angle - 0.7) * branch, by + Math.sin(angle - 0.7) * branch)
  }
  ctx.stroke()
}

export function SnowCursor() {
  const canvasRef = useRef<HTMLCanvasElement>(null)

  useEffect(() => {
    const reducedMotion = window.matchMedia('(prefers-reduced-motion: reduce)').matches
    const root = document.documentElement

    const canvas = canvasRef.current
    const ctx = canvas?.getContext('2d')
    if (!canvas || !ctx) return

    const flakes: Flake[] = []
    let frame = 0
    let lastX = -1
    let lastY = -1
    let lastTime = 0

    const resize = () => {
      const dpr = Math.min(window.devicePixelRatio || 1, 2)
      canvas.width = window.innerWidth * dpr
      canvas.height = window.innerHeight * dpr
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0)
    }
    resize()

    const spawn = (x: number, y: number, dx: number, dy: number) => {
      if (flakes.length >= MAX_FLAKES) flakes.shift()
      const crystal = Math.random() < 0.35
      const maxLife = 50 + Math.random() * 50
      flakes.push({
        x: x + (Math.random() - 0.5) * 10,
        y: y + (Math.random() - 0.5) * 10,
        vx: -dx * 0.04 + (Math.random() - 0.5) * 0.6,
        vy: -dy * 0.04 + Math.random() * 0.4 + 0.3,
        size: crystal ? 3 + Math.random() * 3 : 1 + Math.random() * 2,
        life: maxLife,
        maxLife,
        rotation: Math.random() * Math.PI,
        spin: (Math.random() - 0.5) * 0.06,
        crystal,
      })
    }

    const tick = (time: number) => {
      const t = time / 1000
      ctx.clearRect(0, 0, window.innerWidth, window.innerHeight)

      for (let i = flakes.length - 1; i >= 0; i--) {
        const f = flakes[i]
        f.life -= 1
        if (f.life <= 0) {
          flakes.splice(i, 1)
          continue
        }
        f.vy = Math.min(f.vy + 0.015, 1.4)
        f.vx *= 0.98
        f.x += f.vx + Math.sin(t * 2 + f.maxLife) * 0.25
        f.y += f.vy
        f.rotation += f.spin

        const alpha = Math.min(1, f.life / (f.maxLife * 0.5))
        ctx.save()
        ctx.globalAlpha = alpha
        ctx.translate(f.x, f.y)
        ctx.rotate(f.rotation)
        if (f.crystal) {
          ctx.strokeStyle = 'rgba(235, 228, 255, 1)'
          ctx.lineWidth = 1
          ctx.shadowColor = 'rgba(190, 160, 255, 0.9)'
          ctx.shadowBlur = 6
          drawCrystal(ctx, f.size)
        } else {
          ctx.fillStyle = 'rgba(245, 242, 255, 1)'
          ctx.shadowColor = 'rgba(190, 160, 255, 0.8)'
          ctx.shadowBlur = 4
          ctx.beginPath()
          ctx.arc(0, 0, f.size, 0, Math.PI * 2)
          ctx.fill()
        }
        ctx.restore()
      }

      frame = flakes.length > 0 ? requestAnimationFrame(tick) : 0
    }

    const onMove = (e: PointerEvent) => {
      if (e.pointerType !== 'mouse') {
        root.classList.remove('snow-cursor')
        return
      }
      root.classList.add('snow-cursor')
      if (reducedMotion) return
      const { clientX: x, clientY: y } = e
      if (lastX < 0) {
        lastX = x
        lastY = y
        return
      }
      const dx = x - lastX
      const dy = y - lastY
      const distance = Math.hypot(dx, dy)
      const now = performance.now()
      if (distance < SPAWN_DISTANCE && now - lastTime < 120) return

      const count = Math.min(4, 1 + Math.floor(distance / 18))
      for (let i = 0; i < count; i++) spawn(x, y, dx, dy)
      lastX = x
      lastY = y
      lastTime = now
      if (!frame) frame = requestAnimationFrame(tick)
    }

    window.addEventListener('pointermove', onMove, { passive: true })
    window.addEventListener('resize', resize)
    return () => {
      window.removeEventListener('pointermove', onMove)
      window.removeEventListener('resize', resize)
      cancelAnimationFrame(frame)
      root.classList.remove('snow-cursor')
    }
  }, [])

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-[9999] h-screen w-screen"
    />
  )
}
