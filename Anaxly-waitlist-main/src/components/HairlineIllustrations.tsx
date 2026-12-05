import { useEffect, useRef } from 'react'
import {
  clamp,
  convexHull,
  easeLift,
  facingCam,
  fillet,
  fitCam,
  makeCam,
  openD,
  polyD,
  prismPaths,
  projector,
  rings,
  rrect,
  segD,
  stepSpring,
  svgPointerViewBox,
  unprojGround,
  type SpringState,
} from '../lib/hairlineEngine'

/**
 * 1. Isometric Chalkboard (Landing Point 1):
 * Upright bevelled classroom board with chalk ledge and 4 sliding proof steps.
 */
export function HairlineChalkboard({ className = '' }: { className?: string }) {
  const svgRef = useRef<SVGSVGElement | null>(null)

  useEffect(() => {
    const svg = svgRef.current
    if (!svg) return

    const BW = 104,
      BH = 64,
      BT = 8,
      ROWS = 4,
      RW = 84,
      RH = 8,
      RG = 12
    const C = makeCam(45, 0.5, 1.54)
    fitCam(C, [[-4, -4, 0], [BW + 4, BT + 18, 0], [BW + 4, -4, BH + 16], [-4, BT + 18, BH + 10]], 200, 166)
    const P = projector(C)
    const front = facingCam(C)
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

    const [br, bi] = rings(0, 0, BW, BT, 4, 1.5)
    const board = prismPaths(P, front, br, bi, 0, BH)
    svg.querySelector<SVGPathElement>('[data-hl="board-sil"]')?.setAttribute('d', board.sil)
    svg.querySelector<SVGPathElement>('[data-hl="board-cr"]')?.setAttribute('d', board.cr)

    const [lr, li] = rings(4, BT, BW - 4, BT + 10, 2.8, 1)
    const ledge = prismPaths(P, front, lr, li, 2, 7)
    svg.querySelector<SVGPathElement>('[data-hl="ledge-sil"]')?.setAttribute('d', ledge.sil)
    svg.querySelector<SVGPathElement>('[data-hl="ledge-cr"]')?.setAttribute('d', ledge.cr)

    const rows = Array.from({ length: ROWS }, (_, i) => {
      const restZ = i === 1 ? 3 : 0
      const restP = i === 1 ? 3.5 : 0.8
      const mid = P(10 + RW * 0.5, BT + restP, BH - 14 - i * RG + RH * 0.5)
      return {
        i,
        restZ,
        restP,
        sy: mid[1],
        zFrom: restZ,
        zTo: i === 1 ? 4 : restZ,
        zStart: performance.now(),
        pFrom: restP,
        pTo: i === 1 ? 7 : restP,
        pStart: performance.now(),
        silEl: svg.querySelector<SVGPathElement>(`[data-hl="row-${i}-sil"]`),
        lineEl: svg.querySelector<SVGPathElement>(`[data-hl="row-${i}-line"]`),
      }
    })

    let active = 1
    let raf = 0

    const valAt = (from: number, to: number, start: number, now: number) => {
      if (reduced || now - start >= 700) return to
      if (now <= start) return from
      return from + (to - from) * easeLift((now - start) / 700)
    }

    const paint = (now: number) => {
      let busy = false
      for (const r of rows) {
        const zv = valAt(r.zFrom, r.zTo, r.zStart, now)
        const pv = valAt(r.pFrom, r.pTo, r.pStart, now)
        if (!reduced && (now - r.zStart < 700 || now - r.pStart < 700)) busy = true
        const z0 = BH - 14 - r.i * RG + zv
        const slat = rrect(10, BT + pv, 10 + RW, BT + pv + 2.2, 1, 4)
        const pts = slat.map((q) => P(q.u, q.v, z0))
        const top = slat.map((q) => P(q.u, q.v, z0 + RH))
        r.silEl?.setAttribute('d', polyD(convexHull(pts.concat(top))))
        r.silEl?.classList.toggle('is-hi', r.i === active)
        r.lineEl?.setAttribute(
          'd',
          segD(P(14, BT + pv + 2.2, z0 + RH * 0.5), P(10 + RW - 8 - (r.i % 2) * 14, BT + pv + 2.2, z0 + RH * 0.5))
        )
      }
      if (busy) raf = requestAnimationFrame(paint)
    }

    const retarget = (idx: number) => {
      active = idx
      const now = performance.now()
      for (const r of rows) {
        const dist = idx < 0 ? 0 : Math.abs(r.i - idx)
        r.zFrom = valAt(r.zFrom, r.zTo, r.zStart, now)
        r.pFrom = valAt(r.pFrom, r.pTo, r.pStart, now)
        r.zTo = idx === r.i ? 4 : r.restZ
        r.pTo = idx === r.i ? 7.5 : idx < 0 ? r.restP : 1.2
        r.zStart = now + dist * 45
        r.pStart = now + dist * 45
      }
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(paint)
    }

    const onMove = (e: globalThis.PointerEvent) => {
      const [, sy] = svgPointerViewBox(svg, e.clientX, e.clientY)
      let best = -1
      let bestD = Infinity
      for (const r of rows) {
        const d = Math.abs(sy - r.sy)
        if (d < bestD && d < 28) {
          bestD = d
          best = r.i
        }
      }
      if (best !== active && best >= 0) retarget(best)
    }

    const onLeave = () => retarget(1)

    svg.addEventListener('pointermove', onMove)
    svg.addEventListener('pointerleave', onLeave)
    raf = requestAnimationFrame(paint)

    return () => {
      svg.removeEventListener('pointermove', onMove)
      svg.removeEventListener('pointerleave', onLeave)
      cancelAnimationFrame(raf)
    }
  }, [])

  return (
    <svg ref={svgRef} viewBox="0 0 400 320" className={`hl-figure ${className}`} aria-label="Interactive isometric chalkboard" role="img">
      <g>
        <path data-hl="board-sil" className="hl-sil" />
        <path data-hl="board-cr" className="hl-cr" />
        <path data-hl="ledge-sil" className="hl-sil" />
        <path data-hl="ledge-cr" className="hl-cr" />
        {[0, 1, 2, 3].map((i) => (
          <g key={i}>
            <path data-hl={`row-${i}-sil`} className="hl-sil" />
            <path data-hl={`row-${i}-line`} className="hl-nf hl-lo" />
          </g>
        ))}
      </g>
    </svg>
  )
}

/**
 * 2. Isometric Socratic Grid (Landing Point 2):
 * Acoustic dialogue resonance columns reacting across the field with springs.
 */
export function HairlineSocratic({ className = '' }: { className?: string }) {
  const svgRef = useRef<SVGSVGElement | null>(null)

  useEffect(() => {
    const svg = svgRef.current
    if (!svg) return

    const NX = 5,
      NY = 4,
      STEP = 18,
      FOOT = 12,
      PB = 4
    const extX = NX * STEP,
      extY = NY * STEP
    const C = makeCam(45, 0.5, 1.56)
    fitCam(C, [[-6, -6, -PB], [extX + 6, extY + 6, -PB], [extX + 6, -6, 36], [-6, extY + 6, 36]], 200, 166)
    const P = projector(C)
    const front = facingCam(C)
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

    const [pr, pi] = rings(-4, -4, extX + 4, extY + 4, 7, 1.8)
    const plinth = prismPaths(P, front, pr, pi, -PB, 0)
    svg.querySelector<SVGPathElement>('[data-hl="plinth-sil"]')?.setAttribute('d', plinth.sil)
    svg.querySelector<SVGPathElement>('[data-hl="plinth-cr"]')?.setAttribute('d', plinth.cr)

    const falloff = (u: number) =>
      u <= 0 ? 1 : u <= 0.45 ? 1 - (u / 0.45) * 0.65 : u <= 1 ? 0.35 - ((u - 0.45) / 0.55) * 0.27 : 0.08

    const order: { i: number; j: number }[] = []
    for (let s = 0; s <= NX + NY - 2; s++) {
      for (let i = 0; i < NX; i++) {
        const j = s - i
        if (j >= 0 && j < NY) order.push({ i, j })
      }
    }

    const bars = order.map(({ i, j }, k) => {
      const cx = i * STEP + STEP * 0.5
      const cy = j * STEP + STEP * 0.5
      const wave = 8 + 16 * Math.exp(-((i - 1.4) ** 2 + (j - 1.5) ** 2) / 2.2) + (i === 3 && j === 2 ? 9 : 0)
      const [ring, inner] = rings(cx - FOOT * 0.5, cy - FOOT * 0.5, cx + FOOT * 0.5, cy + FOOT * 0.5, 3, 1)
      return {
        i,
        j,
        cx,
        cy,
        wave,
        ring,
        inner,
        sp: { x: wave, v: 0, t: wave } as SpringState,
        silEl: svg.querySelector<SVGPathElement>(`[data-hl="bar-${k}-sil"]`),
        crEl: svg.querySelector<SVGPathElement>(`[data-hl="bar-${k}-cr"]`),
      }
    })

    let focusIdx = -1
    let raf = 0
    let lastTs = performance.now()

    const paint = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.004, (now - lastTs) / 1000))
      lastTs = now
      let moving = false
      for (let k = 0; k < bars.length; k++) {
        const b = bars[k]
        if (reduced) {
          b.sp.x = b.sp.t
          b.sp.v = 0
        } else if (stepSpring(b.sp, dt)) {
          moving = true
        }
        const p = prismPaths(P, front, b.ring, b.inner, 0, clamp(b.sp.x, 4, 42))
        b.silEl?.setAttribute('d', p.sil)
        b.crEl?.setAttribute('d', p.cr)
        b.silEl?.classList.toggle('is-hi', focusIdx >= 0 ? k === focusIdx : b.i === 1 && b.j === 1)
      }
      if (moving) raf = requestAnimationFrame(paint)
    }

    const onMove = (e: globalThis.PointerEvent) => {
      const [sx, sy] = svgPointerViewBox(svg, e.clientX, e.clientY)
      const [wx, wy] = unprojGround(C, sx, sy, 0)
      let bestK = -1
      let bestD = Infinity
      const R = 2.4 * STEP
      for (let k = 0; k < bars.length; k++) {
        const b = bars[k]
        const d = Math.hypot(wx - b.cx, wy - b.cy)
        if (d < bestD) {
          bestD = d
          bestK = k
        }
        b.sp.t = b.wave + 18 * falloff(d / R)
      }
      focusIdx = bestD < STEP * 1.4 ? bestK : -1
      cancelAnimationFrame(raf)
      lastTs = performance.now()
      raf = requestAnimationFrame(paint)
    }

    const onLeave = () => {
      focusIdx = -1
      for (const b of bars) b.sp.t = b.wave
      cancelAnimationFrame(raf)
      lastTs = performance.now()
      raf = requestAnimationFrame(paint)
    }

    svg.addEventListener('pointermove', onMove)
    svg.addEventListener('pointerleave', onLeave)
    raf = requestAnimationFrame(paint)

    return () => {
      svg.removeEventListener('pointermove', onMove)
      svg.removeEventListener('pointerleave', onLeave)
      cancelAnimationFrame(raf)
    }
  }, [])

  return (
    <svg ref={svgRef} viewBox="0 0 400 320" className={`hl-figure ${className}`} aria-label="Interactive isometric Socratic grid" role="img">
      <g>
        <path data-hl="plinth-sil" className="hl-sil" />
        <path data-hl="plinth-cr" className="hl-cr" />
        {Array.from({ length: 20 }, (_, k) => (
          <g key={k}>
            <path data-hl={`bar-${k}-sil`} className="hl-sil" />
            <path data-hl={`bar-${k}-cr`} className="hl-cr" />
          </g>
        ))}
      </g>
    </svg>
  )
}

/**
 * 3. Isometric Syllabus Volumes (Landing Point 3):
 * Four layered chapter modules sliding forward from their lectern tray on hover.
 */
export function HairlineSyllabus({ className = '' }: { className?: string }) {
  const svgRef = useRef<SVGSVGElement | null>(null)

  useEffect(() => {
    const svg = svgRef.current
    if (!svg) return

    const N = 4,
      BW = 72,
      BH = 46,
      THK = 7.5,
      GAP = 11.5
    const C = makeCam(45, 0.5, 1.66)
    fitCam(C, [[-10, -10, -4], [BW + 28, BH + 10, -4], [BW + 28, -10, 44], [-10, BH + 10, 44]], 200, 166)
    const P = projector(C)
    const front = facingCam(C)
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

    const [br, bi] = rings(-6, -6, BW + 12, BH + 6, 7, 1.8)
    const tray = prismPaths(P, front, br, bi, -4, 0)
    svg.querySelector<SVGPathElement>('[data-hl="tray-sil"]')?.setAttribute('d', tray.sil)
    svg.querySelector<SVGPathElement>('[data-hl="tray-cr"]')?.setAttribute('d', tray.cr)

    const vols = Array.from({ length: N }, (_, i) => {
      const restX = i === 2 ? 7 : i * 1.2
      const z0 = 2 + i * GAP
      const mid = P(BW * 0.5 + restX, BH * 0.5, z0 + THK * 0.5)
      return {
        i,
        z0,
        restX,
        sy: mid[1],
        fromX: restX,
        toX: i === 2 ? 15 : restX,
        start: performance.now(),
        silEl: svg.querySelector<SVGPathElement>(`[data-hl="vol-${i}-sil"]`),
        crEl: svg.querySelector<SVGPathElement>(`[data-hl="vol-${i}-cr"]`),
      }
    })

    let active = 2
    let raf = 0

    const valAt = (from: number, to: number, start: number, now: number) => {
      if (reduced || now - start >= 700) return to
      if (now <= start) return from
      return from + (to - from) * easeLift((now - start) / 700)
    }

    const paint = (now: number) => {
      let busy = false
      for (const v of vols) {
        const xv = valAt(v.fromX, v.toX, v.start, now)
        if (!reduced && now - v.start < 700) busy = true
        const [ring, inner] = rings(xv, 0, xv + BW, BH, 4, 1.4)
        const p = prismPaths(P, front, ring, inner, v.z0, v.z0 + THK)
        v.silEl?.setAttribute('d', p.sil)
        v.crEl?.setAttribute('d', p.cr)
        v.silEl?.classList.toggle('is-hi', v.i === active)
      }
      if (busy) raf = requestAnimationFrame(paint)
    }

    const retarget = (idx: number) => {
      active = idx
      const now = performance.now()
      for (const v of vols) {
        v.fromX = valAt(v.fromX, v.toX, v.start, now)
        v.toX = idx < 0 ? v.restX : v.i === idx ? 16 : v.i * 1.2
        v.start = now + Math.abs(v.i - idx) * 40
      }
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(paint)
    }

    const onMove = (e: globalThis.PointerEvent) => {
      const [, sy] = svgPointerViewBox(svg, e.clientX, e.clientY)
      let best = -1
      let bestD = Infinity
      for (const v of vols) {
        const d = Math.abs(sy - v.sy)
        if (d < bestD && d < 22) {
          bestD = d
          best = v.i
        }
      }
      if (best !== active && best >= 0) retarget(best)
    }

    const onLeave = () => retarget(2)

    svg.addEventListener('pointermove', onMove)
    svg.addEventListener('pointerleave', onLeave)
    raf = requestAnimationFrame(paint)

    return () => {
      svg.removeEventListener('pointermove', onMove)
      svg.removeEventListener('pointerleave', onLeave)
      cancelAnimationFrame(raf)
    }
  }, [])

  return (
    <svg ref={svgRef} viewBox="0 0 400 320" className={`hl-figure ${className}`} aria-label="Interactive isometric chapter modules" role="img">
      <g>
        <path data-hl="tray-sil" className="hl-sil" />
        <path data-hl="tray-cr" className="hl-cr" />
        {[0, 1, 2, 3].map((i) => (
          <g key={i}>
            <path data-hl={`vol-${i}-sil`} className="hl-sil" />
            <path data-hl={`vol-${i}-cr`} className="hl-cr" />
          </g>
        ))}
      </g>
    </svg>
  )
}

/**
 * 4. Adopted Origami Glider (Closing Landing Section):
 * Adopted from our 4-facet origami plane SVG via /hairline-adopt into 3D isometric rounded solids.
 */
export function HairlineGlider({ className = '' }: { className?: string }) {
  const svgRef = useRef<SVGSVGElement | null>(null)

  useEffect(() => {
    const svg = svgRef.current
    if (!svg) return

    const BX0 = 12,
      BX1 = 96,
      BY0 = 8,
      BY1 = 68
    const C = makeCam(45, 0.5, 1.58)
    fitCam(C, [[BX0 - 8, BY0 - 8, -4], [BX1 + 8, BY1 + 8, -4], [BX1 + 8, BY0 - 8, 38], [BX0 - 8, BY1 + 8, 38]], 200, 166)
    const P = projector(C)
    const front = facingCam(C)
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

    const [br, bi] = rings(BX0, BY0, BX1, BY1, 8, 2)
    const plinth = prismPaths(P, front, br, bi, -4, 1)
    svg.querySelector<SVGPathElement>('[data-hl="dock-sil"]')?.setAttribute('d', plinth.sil)
    svg.querySelector<SVGPathElement>('[data-hl="dock-cr"]')?.setAttribute('d', plinth.cr)

    const rollSp: SpringState = { x: 12, v: 0, t: 12 }
    const pitchSp: SpringState = { x: -6, v: 0, t: -6 }
    const liftSp: SpringState = { x: 18, v: 0, t: 18 }
    let activeWing: 'port' | 'stbd' = 'stbd'
    let raf = 0
    let lastTs = performance.now()

    const keelEl = svg.querySelector<SVGPathElement>('[data-hl="keel"]')
    const stbdEl = svg.querySelector<SVGPathElement>('[data-hl="stbd"]')
    const portEl = svg.querySelector<SVGPathElement>('[data-hl="port"]')
    const spineEl = svg.querySelector<SVGPathElement>('[data-hl="spine"]')

    const paint = (now: number) => {
      const dt = Math.min(0.05, Math.max(0.004, (now - lastTs) / 1000))
      lastTs = now
      let moving = false
      if (reduced) {
        rollSp.x = rollSp.t
        pitchSp.x = pitchSp.t
        liftSp.x = liftSp.t
      } else {
        if (stepSpring(rollSp, dt)) moving = true
        if (stepSpring(pitchSp, dt)) moving = true
        if (stepSpring(liftSp, dt)) moving = true
      }

      const th = (rollSp.x * Math.PI) / 180
      const ph = (pitchSp.x * Math.PI) / 180
      const sr = Math.sin(th),
        cr = Math.cos(th),
        sp = Math.sin(ph),
        cp = Math.cos(ph)
      const wPt = (x: number, y: number, z: number): [number, number] => {
        const cx = x - 54,
          cy = y - 38
        const rx = cx * cp - z * sp
        const ry = cy * cr - z * sr
        const rz = z * cr + cy * sr + cx * sp * 0.35 + liftSp.x
        return P(rx + 54, ry + 38, rz)
      }

      const port = fillet([[96, 38], [26, 12], [10, 34], [38, 38]], [1.8, 2.5, 2.5, 1.5], 4).map(([x, y]) => wPt(x, y, 2))
      const keel = fillet([[96, 38], [38, 38], [22, 42], [28, 36]], [1.5, 1.5, 2, 1.5], 3).map(([x, y]) => wPt(x, y, -4))
      const stbd = fillet([[96, 38], [38, 38], [16, 46], [30, 66]], [1.8, 1.5, 2.5, 2.5], 4).map(([x, y]) => wPt(x, y, 2))

      keelEl?.setAttribute('d', polyD(keel))
      stbdEl?.setAttribute('d', polyD(stbd))
      portEl?.setAttribute('d', polyD(port))
      spineEl?.setAttribute('d', openD([wPt(38, 38, 2.5), wPt(93, 38, 2.2)]))
      stbdEl?.classList.toggle('is-hi', activeWing === 'stbd')
      portEl?.classList.toggle('is-hi', activeWing === 'port')

      if (moving) raf = requestAnimationFrame(paint)
    }

    const onMove = (e: globalThis.PointerEvent) => {
      const [sx, sy] = svgPointerViewBox(svg, e.clientX, e.clientY)
      const nx = clamp((sx - 200) / 110, -1, 1)
      const ny = clamp((sy - 166) / 90, -1, 1)
      rollSp.t = nx * 22
      pitchSp.t = ny * 12
      liftSp.t = 22 - ny * 4
      activeWing = nx >= 0 ? 'stbd' : 'port'
      cancelAnimationFrame(raf)
      lastTs = performance.now()
      raf = requestAnimationFrame(paint)
    }

    const onLeave = () => {
      rollSp.t = 12
      pitchSp.t = -6
      liftSp.t = 18
      activeWing = 'stbd'
      cancelAnimationFrame(raf)
      lastTs = performance.now()
      raf = requestAnimationFrame(paint)
    }

    svg.addEventListener('pointermove', onMove)
    svg.addEventListener('pointerleave', onLeave)
    raf = requestAnimationFrame(paint)

    return () => {
      svg.removeEventListener('pointermove', onMove)
      svg.removeEventListener('pointerleave', onLeave)
      cancelAnimationFrame(raf)
    }
  }, [])

  return (
    <svg ref={svgRef} viewBox="0 0 400 320" className={`hl-figure ${className}`} aria-label="Interactive isometric origami glider" role="img">
      <g>
        <path data-hl="dock-sil" className="hl-sil" />
        <path data-hl="dock-cr" className="hl-cr" />
        <path data-hl="keel" className="hl-sil" />
        <path data-hl="stbd" className="hl-sil" />
        <path data-hl="port" className="hl-sil" />
        <path data-hl="spine" className="hl-cr" />
      </g>
    </svg>
  )
}

/**
 * 5. Isometric Enrollment Pass Dock (Join Checkout Aside):
 * Three raised admission seals (Email OTP, Code Check, Seat Lock) tracking live enrollment state & hover.
 */
export function HairlinePassDesk({
  activeSeal = 0,
  className = '',
}: {
  activeSeal?: 0 | 1 | 2
  className?: string
}) {
  const svgRef = useRef<SVGSVGElement | null>(null)
  const activeRef = useRef(activeSeal)
  activeRef.current = activeSeal

  useEffect(() => {
    const svg = svgRef.current
    if (!svg) return

    const DW = 104,
      DH = 56,
      KEYS = 3,
      KW = 24,
      KD = 34,
      KG = 31
    const C = makeCam(45, 0.5, 1.58)
    fitCam(C, [[-6, -6, -4], [DW + 6, DH + 6, -4], [DW + 6, -6, 36], [-6, DH + 6, 36]], 200, 166)
    const P = projector(C)
    const front = facingCam(C)
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

    const [dr, di] = rings(0, 0, DW, DH, 7, 1.8)
    const dock = prismPaths(P, front, dr, di, -4, 4)
    svg.querySelector<SVGPathElement>('[data-hl="dock-sil"]')?.setAttribute('d', dock.sil)
    svg.querySelector<SVGPathElement>('[data-hl="dock-cr"]')?.setAttribute('d', dock.cr)

    const tokens = Array.from({ length: KEYS }, (_, i) => {
      const x0 = 10 + i * KG
      const [ring, inner] = rings(x0, 11, x0 + KW, 11 + KD, 3.6, 1.2)
      const mid = P(x0 + KW * 0.5, 11 + KD * 0.5, 8)
      const restH = i <= activeRef.current ? 12 : 7
      return {
        i,
        ring,
        inner,
        restH,
        sx: mid[0],
        fromH: restH,
        toH: i === activeRef.current ? 18 : restH,
        start: performance.now(),
        silEl: svg.querySelector<SVGPathElement>(`[data-hl="seal-${i}-sil"]`),
        crEl: svg.querySelector<SVGPathElement>(`[data-hl="seal-${i}-cr"]`),
      }
    })

    let active: number = activeRef.current
    let raf = 0

    const valAt = (from: number, to: number, start: number, now: number) => {
      if (reduced || now - start >= 700) return to
      if (now <= start) return from
      return from + (to - from) * easeLift((now - start) / 700)
    }

    const paint = (now: number) => {
      let busy = false
      for (const tk of tokens) {
        const hv = valAt(tk.fromH, tk.toH, tk.start, now)
        if (!reduced && now - tk.start < 700) busy = true
        const p = prismPaths(P, front, tk.ring, tk.inner, 4, 4 + hv)
        tk.silEl?.setAttribute('d', p.sil)
        tk.crEl?.setAttribute('d', p.cr)
        tk.silEl?.classList.toggle('is-hi', tk.i === active)
      }
      if (busy) raf = requestAnimationFrame(paint)
    }

    const retarget = (idx: number) => {
      active = idx
      const now = performance.now()
      for (const tk of tokens) {
        tk.fromH = valAt(tk.fromH, tk.toH, tk.start, now)
        tk.toH = tk.i === idx ? 19 : tk.i < activeRef.current ? 12 : 7
        tk.start = now + Math.abs(tk.i - idx) * 45
      }
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(paint)
    }

    const onMove = (e: globalThis.PointerEvent) => {
      const [sx] = svgPointerViewBox(svg, e.clientX, e.clientY)
      let best = -1
      let bestD = Infinity
      for (const tk of tokens) {
        const d = Math.abs(sx - tk.sx)
        if (d < bestD && d < 42) {
          bestD = d
          best = tk.i
        }
      }
      if (best !== active && best >= 0) retarget(best)
    }

    const onLeave = () => retarget(activeRef.current)

    svg.addEventListener('pointermove', onMove)
    svg.addEventListener('pointerleave', onLeave)
    retarget(activeSeal)

    return () => {
      svg.removeEventListener('pointermove', onMove)
      svg.removeEventListener('pointerleave', onLeave)
      cancelAnimationFrame(raf)
    }
  }, [activeSeal])

  return (
    <svg ref={svgRef} viewBox="0 0 400 320" className={`hl-figure ${className}`} aria-label="Interactive isometric admission seals" role="img">
      <g>
        <path data-hl="dock-sil" className="hl-sil" />
        <path data-hl="dock-cr" className="hl-cr" />
        {[0, 1, 2].map((i) => (
          <g key={i}>
            <path data-hl={`seal-${i}-sil`} className="hl-sil" />
            <path data-hl={`seal-${i}-cr`} className="hl-cr" />
          </g>
        ))}
      </g>
    </svg>
  )
}
