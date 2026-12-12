import React, { useEffect, useRef } from 'react'

/* 1. Fatigue-Aware Dispatch: Dot-matrix strain curve & penalty-free pit-stop safety ceiling */
export const FatigueGuardrailVisual: React.FC<{ active?: boolean }> = ({ active = false }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let rafId = 0
    let t = 0

    const render = () => {
      const w = canvas.width
      const h = canvas.height
      ctx.clearRect(0, 0, w, h)

      const cols = 28
      const rows = 13
      const capY = h * 0.34

      for (let r = 1; r <= rows; r++) {
        for (let c = 1; c <= cols; c++) {
          const x = (c / (cols + 1)) * w
          const y = (r / (rows + 1)) * h
          const waveY =
            h * 0.56 +
            Math.sin(c * 0.34 - t * (active ? 2.2 : 1.2)) * 34 +
            Math.cos(c * 0.18 + t * 0.8) * 14
          const nearCurve = Math.abs(y - waveY) < 12
          const aboveCap = waveY < capY && nearCurve

          ctx.beginPath()
          ctx.arc(x, y, nearCurve ? 2.0 : 1.15, 0, Math.PI * 2)
          ctx.fillStyle = aboveCap
            ? '#FF5722'
            : nearCurve
              ? 'rgba(255, 255, 255, 0.85)'
              : 'rgba(148, 163, 184, 0.2)'
          ctx.fill()
        }
      }

      // 75% fatigue cap threshold line
      ctx.beginPath()
      ctx.setLineDash([4, 4])
      ctx.moveTo(16, capY)
      ctx.lineTo(w - 16, capY)
      ctx.strokeStyle = 'rgba(255, 87, 34, 0.75)'
      ctx.lineWidth = 1.2
      ctx.stroke()
      ctx.setLineDash([])

      t += 0.02
      rafId = window.requestAnimationFrame(render)
    }

    rafId = window.requestAnimationFrame(render)
    return () => window.cancelAnimationFrame(rafId)
  }, [active])

  return <canvas ref={canvasRef} width={360} height={180} className="h-40 w-full bg-transparent" />
}

/* 2. Intelligent Order Batching: Dot-matrix network graph linking co-located drops */
export const NetworkGraphVisual: React.FC<{ active?: boolean }> = ({ active = false }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const hubs = [
      { bx: 0.2, by: 0.3, p: 0.2 },
      { bx: 0.24, by: 0.68, p: 1.4 },
      { bx: 0.5, by: 0.26, p: 2.3 },
      { bx: 0.68, by: 0.72, p: 3.2 },
    ]
    const drops = [
      { bx: 0.42, by: 0.48, p: 0.9 },
      { bx: 0.62, by: 0.36, p: 1.9 },
      { bx: 0.8, by: 0.52, p: 2.8 },
      { bx: 0.5, by: 0.66, p: 3.8 },
    ]
    const links: Array<[number, number]> = [
      [0, 0],
      [1, 0],
      [1, 3],
      [2, 1],
      [3, 2],
      [3, 3],
      [2, 2],
    ]

    let rafId = 0
    let t = 0

    const render = () => {
      const w = canvas.width
      const h = canvas.height
      ctx.clearRect(0, 0, w, h)

      for (let r = 1; r <= 11; r++) {
        for (let c = 1; c <= 24; c++) {
          ctx.beginPath()
          ctx.arc((c / 25) * w, (r / 12) * h, 1, 0, Math.PI * 2)
          ctx.fillStyle = 'rgba(148, 163, 184, 0.18)'
          ctx.fill()
        }
      }

      const hPts = hubs.map((n) => ({
        x: n.bx * w + Math.cos(t * 1.1 + n.p) * 5,
        y: n.by * h + Math.sin(t * 1.3 + n.p) * 5,
      }))
      const dPts = drops.map((n) => ({
        x: n.bx * w + Math.sin(t * 1.0 + n.p) * 5,
        y: n.by * h + Math.cos(t * 1.2 + n.p) * 5,
      }))

      links.forEach(([hi, di], idx) => {
        const a = hPts[hi]
        const b = dPts[di]
        ctx.beginPath()
        ctx.moveTo(a.x, a.y)
        ctx.lineTo(b.x, b.y)
        ctx.strokeStyle = active ? 'rgba(255, 87, 34, 0.6)' : 'rgba(148, 163, 184, 0.35)'
        ctx.lineWidth = 1.15
        ctx.stroke()

        const prog = (t * (active ? 0.9 : 0.5) + idx * 0.18) % 1
        ctx.beginPath()
        ctx.arc(a.x + (b.x - a.x) * prog, a.y + (b.y - a.y) * prog, 2.1, 0, Math.PI * 2)
        ctx.fillStyle = '#FF5722'
        ctx.fill()
      })

      hPts.forEach((p) => {
        ctx.beginPath()
        ctx.arc(p.x, p.y, 3.6, 0, Math.PI * 2)
        ctx.fillStyle = '#FFFFFF'
        ctx.fill()
      })
      dPts.forEach((p) => {
        ctx.beginPath()
        ctx.arc(p.x, p.y, 4.2, 0, Math.PI * 2)
        ctx.fillStyle = '#FF5722'
        ctx.fill()
      })

      t += 0.02
      rafId = window.requestAnimationFrame(render)
    }

    rafId = window.requestAnimationFrame(render)
    return () => window.cancelAnimationFrame(rafId)
  }, [active])

  return <canvas ref={canvasRef} width={360} height={180} className="h-40 w-full bg-transparent" />
}

/* 3. Optimized Route Simulation: Dot-matrix NH-648 corridor spine with >5km amenity beacons */
export const CorridorRouteVisual: React.FC<{ active?: boolean }> = ({ active = false }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let rafId = 0
    let t = 0

    const render = () => {
      const w = canvas.width
      const h = canvas.height
      ctx.clearRect(0, 0, w, h)

      for (let r = 1; r <= 11; r++) {
        for (let c = 1; c <= 24; c++) {
          ctx.beginPath()
          ctx.arc((c / 25) * w, (r / 12) * h, 1, 0, Math.PI * 2)
          ctx.fillStyle = 'rgba(148, 163, 184, 0.18)'
          ctx.fill()
        }
      }

      const routePts = [
        { x: w * 0.12, y: h * 0.72 },
        { x: w * 0.34, y: h * 0.56 },
        { x: w * 0.58, y: h * 0.44 },
        { x: w * 0.86, y: h * 0.24 },
      ]

      ctx.beginPath()
      ctx.moveTo(routePts[0].x, routePts[0].y)
      routePts.slice(1).forEach((p) => ctx.lineTo(p.x, p.y))
      ctx.strokeStyle = active ? '#FF5722' : 'rgba(255, 87, 34, 0.55)'
      ctx.lineWidth = 2
      ctx.stroke()

      // Moving pulse along NH-648
      const segProgress = (t * (active ? 0.6 : 0.35)) % 1
      const segIdx = Math.min(2, Math.floor(segProgress * 3))
      const localT = (segProgress * 3) % 1
      const a = routePts[segIdx]
      const b = routePts[segIdx + 1]
      const px = a.x + (b.x - a.x) * localT
      const py = a.y + (b.y - a.y) * localT

      ctx.beginPath()
      ctx.arc(px, py, 4.5, 0, Math.PI * 2)
      ctx.fillStyle = '#FFFFFF'
      ctx.fill()

      // >5km verified amenity beacons (EV, Petrol, Toilet)
      routePts.forEach((p, idx) => {
        ctx.beginPath()
        ctx.arc(p.x, p.y, idx === 0 || idx === 3 ? 4.2 : 3.2, 0, Math.PI * 2)
        ctx.fillStyle = '#FF5722'
        ctx.fill()
        if (idx === 1 || idx === 2) {
          const ringR = ((t * 18 + idx * 8) % 18) + 6
          ctx.beginPath()
          ctx.arc(p.x, p.y, ringR, 0, Math.PI * 2)
          ctx.strokeStyle = `rgba(255, 87, 34, ${(1 - ringR / 24).toFixed(2)})`
          ctx.lineWidth = 1
          ctx.stroke()
        }
      })

      t += 0.02
      rafId = window.requestAnimationFrame(render)
    }

    rafId = window.requestAnimationFrame(render)
    return () => window.cancelAnimationFrame(rafId)
  }, [active])

  return <canvas ref={canvasRef} width={360} height={180} className="h-40 w-full bg-transparent" />
}

/* 4. Demand Forecasting: 3D dot-matrix topographic wave with orange contour rings */
export const ContourWaveVisual: React.FC<{ active?: boolean }> = ({ active = false }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let rafId = 0
    let t = 0

    const render = () => {
      const w = canvas.width
      const h = canvas.height
      ctx.clearRect(0, 0, w, h)

      const cols = 30
      const rows = 14

      for (let r = 0; r < rows; r++) {
        const depth = r / (rows - 1)
        const perspectiveScale = 0.62 + depth * 0.45
        const baseY = 28 + depth * (h - 44)
        for (let c = 0; c < cols; c++) {
          const normX = c / (cols - 1) - 0.5
          const x = w * 0.5 + normX * w * 0.88 * perspectiveScale
          const peak1 = Math.exp(-((normX + 0.16) ** 2 + (depth - 0.55) ** 2) * 14)
          const peak2 = Math.exp(-((normX - 0.22) ** 2 + (depth - 0.42) ** 2) * 18)
          const ripple = Math.sin(c * 0.45 - t * (active ? 2.6 : 1.5) + r * 0.35) * 4.2
          const elevation = (peak1 * 26 + peak2 * 20) * (active ? 1.25 : 1.0) + ripple
          const y = baseY - elevation

          const isPeak = peak1 > 0.42 || peak2 > 0.45
          ctx.beginPath()
          ctx.arc(x, y, isPeak ? 2.1 : 1.25, 0, Math.PI * 2)
          ctx.fillStyle = isPeak
            ? 'rgba(255, 87, 34, 0.95)'
            : `rgba(148, 163, 184, ${(0.2 + depth * 0.24).toFixed(2)})`
          ctx.fill()
        }
      }

      const cx = w * 0.38
      const cy = h * 0.48
      for (let ring = 0; ring < 2; ring++) {
        const radius = ((t * (active ? 28 : 18) + ring * 22) % 42) + 10
        const alpha = Math.max(0, 1 - radius / 52) * (active ? 0.9 : 0.65)
        ctx.beginPath()
        ctx.ellipse(cx, cy, radius * 1.25, radius * 0.72, 0, 0, Math.PI * 2)
        ctx.strokeStyle = `rgba(255, 87, 34, ${alpha.toFixed(2)})`
        ctx.lineWidth = 1.25
        ctx.stroke()
      }

      t += 0.02
      rafId = window.requestAnimationFrame(render)
    }

    rafId = window.requestAnimationFrame(render)
    return () => window.cancelAnimationFrame(rafId)
  }, [active])

  return <canvas ref={canvasRef} width={360} height={180} className="h-40 w-full bg-transparent" />
}

/* 5. Rider Positioning: Spatial radar with concentric orange rings guiding idle dots */
export const SpatialRadarVisual: React.FC<{ active?: boolean }> = ({ active = false }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const idleDots = Array.from({ length: 10 }, (_, idx) => ({
      angle: (idx / 10) * Math.PI * 2,
      offset: idx * 0.13,
    }))

    let rafId = 0
    let t = 0

    const render = () => {
      const w = canvas.width
      const h = canvas.height
      ctx.clearRect(0, 0, w, h)

      const cx = w * 0.5
      const cy = h * 0.5
      const cols = 26
      const rows = 13

      for (let r = 1; r <= rows; r++) {
        for (let c = 1; c <= cols; c++) {
          const x = (c / (cols + 1)) * w
          const y = (r / (rows + 1)) * h
          const d = Math.hypot(x - cx, y - cy)
          const ang = Math.atan2(y - cy, x - cx)
          const sweep = Math.abs(Math.sin((ang - t * (active ? 2.1 : 1.3)) * 0.5))
          const lit = d < 72 && sweep > 0.91

          ctx.beginPath()
          ctx.arc(x, y, lit ? 2.1 : 1.2, 0, Math.PI * 2)
          ctx.fillStyle = lit
            ? 'rgba(255, 87, 34, 0.92)'
            : d < 72
              ? 'rgba(226, 232, 240, 0.35)'
              : 'rgba(100, 116, 139, 0.22)'
          ctx.fill()
        }
      }

      ;[22, 44, 66].forEach((radius, idx) => {
        ctx.beginPath()
        ctx.arc(cx, cy, radius, 0, Math.PI * 2)
        ctx.strokeStyle = `rgba(255, 87, 34, ${(active ? 0.82 : 0.6) - idx * 0.16})`
        ctx.lineWidth = 1.1
        ctx.stroke()
      })

      idleDots.forEach((dot) => {
        const progress = (t * (active ? 0.45 : 0.25) + dot.offset) % 1
        const radius = 74 * (1 - progress * 0.78)
        const px = cx + Math.cos(dot.angle + progress * 0.4) * radius
        const py = cy + Math.sin(dot.angle + progress * 0.4) * radius

        ctx.beginPath()
        ctx.arc(px, py, 2.4, 0, Math.PI * 2)
        ctx.fillStyle = progress > 0.6 ? '#FF5722' : '#FFFFFF'
        ctx.fill()
      })

      t += 0.022
      rafId = window.requestAnimationFrame(render)
    }

    rafId = window.requestAnimationFrame(render)
    return () => window.cancelAnimationFrame(rafId)
  }, [active])

  return <canvas ref={canvasRef} width={360} height={180} className="h-40 w-full bg-transparent" />
}

/* 6. Constantly Learning: Animated horizontal bar-and-pulse telemetry matrix */
export const LearningTelemetryVisual: React.FC<{ active?: boolean }> = ({ active = false }) => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    let rafId = 0
    let t = 0

    const render = () => {
      const w = canvas.width
      const h = canvas.height
      ctx.clearRect(0, 0, w, h)

      const lanes = 7
      const cols = 28

      for (let lane = 0; lane < lanes; lane++) {
        const y = 26 + lane * ((h - 52) / (lanes - 1))
        const barSpan =
          0.35 +
          0.45 * (0.5 + 0.5 * Math.sin(t * (active ? 1.8 : 1.0) + lane * 0.9))
        const activeCols = Math.floor(barSpan * cols)

        for (let c = 0; c < cols; c++) {
          const x = 24 + c * ((w - 48) / (cols - 1))
          const isLit = c <= activeCols
          const isHead = c === activeCols

          ctx.beginPath()
          if (isHead) {
            ctx.arc(x, y, 2.8, 0, Math.PI * 2)
            ctx.fillStyle = '#FF5722'
          } else if (isLit) {
            ctx.roundRect(x - 3, y - 1.5, 6, 3, 1.5)
            ctx.fillStyle =
              lane % 2 === 0 ? 'rgba(255, 255, 255, 0.82)' : 'rgba(255, 87, 34, 0.72)'
          } else {
            ctx.arc(x, y, 1.1, 0, Math.PI * 2)
            ctx.fillStyle = 'rgba(148, 163, 184, 0.2)'
          }
          ctx.fill()
        }
      }

      t += 0.025
      rafId = window.requestAnimationFrame(render)
    }

    rafId = window.requestAnimationFrame(render)
    return () => window.cancelAnimationFrame(rafId)
  }, [active])

  return <canvas ref={canvasRef} width={360} height={180} className="h-40 w-full bg-transparent" />
}
