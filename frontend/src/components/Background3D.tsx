import React, { useEffect, useRef, useState } from 'react'
import * as THREE from 'three'

const GRID_COLS = 200
const GRID_ROWS = 175
const DOT_COUNT = GRID_COLS * GRID_ROWS

function createCrispDotTexture(): THREE.CanvasTexture | null {
  const sprite = document.createElement('canvas')
  sprite.width = 64
  sprite.height = 64
  const ctx = sprite.getContext('2d')
  if (!ctx) return null

  const grad = ctx.createRadialGradient(32, 32, 0, 32, 32, 32)
  grad.addColorStop(0, 'rgba(255, 255, 255, 1)')
  grad.addColorStop(0.45, 'rgba(255, 255, 255, 0.92)')
  grad.addColorStop(0.8, 'rgba(255, 255, 255, 0.25)')
  grad.addColorStop(1, 'rgba(255, 255, 255, 0)')
  ctx.fillStyle = grad
  ctx.fillRect(0, 0, 64, 64)

  const texture = new THREE.CanvasTexture(sprite)
  texture.needsUpdate = true
  return texture
}

export const Background3D: React.FC = () => {
  const canvasRef = useRef<HTMLCanvasElement | null>(null)
  const [webglFailed, setWebglFailed] = useState(false)

  useEffect(() => {
    const canvas = canvasRef.current
    if (!canvas) return

    let renderer: THREE.WebGLRenderer | null = null
    try {
      renderer = new THREE.WebGLRenderer({
        canvas,
        alpha: true,
        antialias: true,
        powerPreference: 'high-performance',
      })
    } catch {
      setWebglFailed(true)
      return
    }

    renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
    renderer.setSize(window.innerWidth, window.innerHeight, false)
    renderer.setClearColor(0x05070f, 1)

    const scene = new THREE.Scene()
    scene.background = new THREE.Color('#05070F')
    scene.fog = new THREE.Fog('#05070F', 28, 75)

    const camera = new THREE.PerspectiveCamera(
      48,
      window.innerWidth / Math.max(1, window.innerHeight),
      0.1,
      120,
    )
    camera.position.set(0, 0, 26)
    camera.lookAt(0, 0, 0)

    // Edge-to-edge 80 x 80 spacetime dot-matrix sheet (35,000 crisp dots)
    const positions = new Float32Array(DOT_COUNT * 3)
    const baseXY = new Float32Array(DOT_COUNT * 2)
    const colors = new Float32Array(DOT_COUNT * 3)

    const skyCyan = new THREE.Color('#38BDF8')
    const slateWhite = new THREE.Color('#E2E8F0')
    const orangeAccent = new THREE.Color('#FF5722')

    const span = 80

    for (let r = 0; r < GRID_ROWS; r++) {
      const y = (r / (GRID_ROWS - 1) - 0.5) * span
      for (let c = 0; c < GRID_COLS; c++) {
        const i = r * GRID_COLS + c
        const idx = i * 3
        const x = (c / (GRID_COLS - 1) - 0.5) * span

        baseXY[i * 2] = x
        baseXY[i * 2 + 1] = y

        positions[idx] = x
        positions[idx + 1] = y
        positions[idx + 2] = 0

        const isOrangeIntersection = r % 12 === 0 && c % 12 === 0
        const isCyanLine = r % 4 === 0 || c % 4 === 0
        const dotColor = isOrangeIntersection
          ? orangeAccent
          : isCyanLine
            ? skyCyan
            : slateWhite

        colors[idx] = dotColor.r
        colors[idx + 1] = dotColor.g
        colors[idx + 2] = dotColor.b
      }
    }

    const geometry = new THREE.BufferGeometry()
    const posAttr = new THREE.BufferAttribute(positions, 3)
    geometry.setAttribute('position', posAttr)
    geometry.setAttribute('color', new THREE.BufferAttribute(colors, 3))

    const dotTexture = createCrispDotTexture()
    const material = new THREE.PointsMaterial({
      size: 0.09,
      map: dotTexture,
      vertexColors: true,
      sizeAttenuation: true,
      transparent: true,
      opacity: 0.85,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      fog: true,
    })

    const spacetimeGrid = new THREE.Points(geometry, material)
    spacetimeGrid.rotation.x = -0.58
    scene.add(spacetimeGrid)

    // Calm passive scroll & pointer drift (lerp = 0.03)
    let scrollTarget = 0
    const pointerTarget = { x: 0, y: 0 }
    const camState = { x: 0, y: 0, z: 26 }

    const updateScroll = () => {
      const maxScroll = Math.max(1, document.documentElement.scrollHeight - window.innerHeight)
      scrollTarget = Math.min(1, Math.max(0, window.scrollY / maxScroll))
    }
    updateScroll()

    const onPointerMove = (e: PointerEvent) => {
      pointerTarget.x = (e.clientX / Math.max(1, window.innerWidth)) * 2 - 1
      pointerTarget.y = -((e.clientY / Math.max(1, window.innerHeight)) * 2 - 1)
    }

    const onResize = () => {
      if (!renderer) return
      const w = window.innerWidth
      const h = Math.max(1, window.innerHeight)
      camera.aspect = w / h
      camera.updateProjectionMatrix()
      renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 2))
      renderer.setSize(w, h, false)
    }

    window.addEventListener('scroll', updateScroll, { passive: true })
    window.addEventListener('pointermove', onPointerMove, { passive: true })
    window.addEventListener('resize', onResize)

    const clock = new THREE.Clock()
    let rafId = 0

    const animate = () => {
      rafId = window.requestAnimationFrame(animate)

      const t = clock.getElapsedTime()
      const speed = 0.35
      const amplitude = 0.28

      // Slow, calm, passive spacetime ripples across all 35,000 dots
      for (let i = 0; i < DOT_COUNT; i++) {
        const bx = baseXY[i * 2]
        const by = baseXY[i * 2 + 1]
        const ripple =
          Math.sin(bx * 0.22 + t * speed) * Math.cos(by * 0.22 + t * (speed * 0.8)) * amplitude +
          Math.sin((bx - by) * 0.32 + t * (speed * 0.65)) * (amplitude * 0.38)
        positions[i * 3 + 2] = ripple
      }
      posAttr.needsUpdate = true

      // Whisper-soft camera drift on scroll & pointer (no abrupt jumps)
      const targetX = pointerTarget.x * 0.45
      const targetY = -scrollTarget * 2.2 + pointerTarget.y * 0.3
      const targetZ = 26 - scrollTarget * 1.6

      camState.x += (targetX - camState.x) * 0.03
      camState.y += (targetY - camState.y) * 0.03
      camState.z += (targetZ - camState.z) * 0.03

      camera.position.set(camState.x, camState.y, camState.z)
      camera.lookAt(camState.x * 0.15, camState.y * 0.35, 0)

      renderer?.render(scene, camera)
    }

    animate()

    return () => {
      window.cancelAnimationFrame(rafId)
      window.removeEventListener('scroll', updateScroll)
      window.removeEventListener('pointermove', onPointerMove)
      window.removeEventListener('resize', onResize)

      geometry.dispose()
      material.dispose()
      dotTexture?.dispose()
      renderer?.dispose()
    }
  }, [])

  // Calm 2D fallback canvas if WebGL context is unavailable
  useEffect(() => {
    if (!webglFailed) return
    const canvas = canvasRef.current
    if (!canvas) return
    const ctx = canvas.getContext('2d')
    if (!ctx) return

    const resize = () => {
      canvas.width = window.innerWidth
      canvas.height = window.innerHeight
    }
    resize()
    window.addEventListener('resize', resize)

    let t = 0
    let rafId = 0
    const render2D = () => {
      t += 0.01
      ctx.fillStyle = '#05070F'
      ctx.fillRect(0, 0, canvas.width, canvas.height)

      const cols = 46
      const rows = 30
      for (let r = 0; r < rows; r++) {
        for (let c = 0; c < cols; c++) {
          const x = ((c + 0.5) / cols) * canvas.width
          const wave = Math.sin(c * 0.35 + t) * Math.cos(r * 0.35 + t * 0.8) * 6
          const y = ((r + 0.5) / rows) * canvas.height + wave
          ctx.beginPath()
          ctx.arc(x, y, 1.35, 0, Math.PI * 2)
          ctx.fillStyle =
            r % 6 === 0 && c % 6 === 0 ? '#FF5722' : (r + c) % 3 === 0 ? '#38BDF8' : '#E2E8F0'
          ctx.globalAlpha = 0.65
          ctx.fill()
        }
      }
      ctx.globalAlpha = 1
      rafId = window.requestAnimationFrame(render2D)
    }
    rafId = window.requestAnimationFrame(render2D)

    return () => {
      window.removeEventListener('resize', resize)
      window.cancelAnimationFrame(rafId)
    }
  }, [webglFailed])

  return (
    <canvas
      ref={canvasRef}
      aria-hidden="true"
      className="pointer-events-none fixed inset-0 z-0 h-full w-full"
    />
  )
}
