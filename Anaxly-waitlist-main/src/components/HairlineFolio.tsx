import { useEffect, useRef } from 'react'
import {
  easeLift,
  facingCam,
  fitCam,
  makeCam,
  openD,
  polyD,
  prismPaths,
  projector,
  rings,
  runSlice,
  segD,
  svgPointerViewBox,
} from '../lib/hairlineEngine'

const SHEET_COUNT = 5
const SHEET_W = 74
const SHEET_H = 48
const SHEET_DY = 15
const TRAY_B = 5
const X0 = -6
const X1 = SHEET_W + 6
const Y0 = -10
const Y1 = (SHEET_COUNT - 1) * SHEET_DY + SHEET_H + 8

export default function HairlineFolio({ className = '' }: { className?: string }) {
  const svgRef = useRef<SVGSVGElement | null>(null)

  useEffect(() => {
    const svg = svgRef.current
    if (!svg) return

    const C = makeCam(45, 0.5, 1.72)
    fitCam(C, [[X0, Y0, -TRAY_B], [X1, Y1, 0], [X0, Y1, 0], [X1, Y0, 26]], 200, 166)
    const P = projector(C)
    const front = facingCam(C)

    const [trayR, trayI] = rings(X0, Y0, X1, Y1, 7, 1.8)
    const trayPaths = prismPaths(P, front, trayR, trayI, -TRAY_B, 0)
    svg.querySelector<SVGPathElement>('[data-hl="tray-sil"]')?.setAttribute('d', trayPaths.sil)
    svg.querySelector<SVGPathElement>('[data-hl="tray-cr"]')?.setAttribute('d', trayPaths.cr)

    const [outerR, innerR] = rings(0, 0, SHEET_W, SHEET_H, 4.5, 1.3)
    const reduced = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches ?? false

    const sheets = Array.from({ length: SHEET_COUNT }, (_, i) => {
      const restZ = 4 + (SHEET_COUNT - 1 - i) * 1.4
      const restA = 14 - i * 1.2
      const yb = i * SHEET_DY
      const b0 = P(0, yb, restZ)
      const b1 = P(SHEET_W, yb + SHEET_H * 0.4, restZ)
      return {
        i,
        yb,
        restZ,
        restA,
        ys: Math.min(b0[1], b1[1]) - 6,
        ye: Math.max(b0[1], b1[1]) + 6,
        xm: (b0[0] + b1[0]) * 0.5,
        zFrom: restZ,
        zTo: i === SHEET_COUNT - 1 ? restZ + 12 : restZ,
        zStart: performance.now(),
        aFrom: restA,
        aTo: i === SHEET_COUNT - 1 ? 24 : restA,
        aStart: performance.now(),
        silEl: svg.querySelector<SVGPathElement>(`[data-hl="s${i}-sil"]`),
        crEl: svg.querySelector<SVGPathElement>(`[data-hl="s${i}-cr"]`),
        r1El: svg.querySelector<SVGPathElement>(`[data-hl="s${i}-r1"]`),
        r2El: svg.querySelector<SVGPathElement>(`[data-hl="s${i}-r2"]`),
      }
    })

    let activeIdx = SHEET_COUNT - 1
    let raf = 0

    const valAt = (from: number, to: number, start: number, now: number) => {
      if (reduced || now - start >= 680) return to
      if (now <= start) return from
      return from + (to - from) * easeLift((now - start) / 680)
    }

    const renderFrame = (now: number) => {
      let busy = false
      for (let i = 0; i < SHEET_COUNT; i++) {
        const s = sheets[i]
        const zv = valAt(s.zFrom, s.zTo, s.zStart, now)
        const av = valAt(s.aFrom, s.aTo, s.aStart, now)
        if (!reduced && (now - s.zStart < 680 || now - s.aStart < 680)) busy = true

        const th = (av * Math.PI) / 180
        const sinT = Math.sin(th)
        const cosT = Math.cos(th)
        const wPt = (u: number, v: number, z: number) => P(u, s.yb + v * cosT - z * sinT, v * sinT + z * cosT + zv)

        s.silEl?.setAttribute('d', polyD(outerR.map((q) => wPt(q.u, q.v, 0))))
        s.silEl?.classList.toggle('is-hi', i === activeIdx)
        const crPts = runSlice(innerR, (q) => q.v > SHEET_H * 0.45).map((q) => wPt(q.u, q.v, 0))
        s.crEl?.setAttribute('d', crPts.length > 1 ? openD(crPts) : openD(innerR.slice(0, 6).map((q) => wPt(q.u, q.v, 0))))
        s.r1El?.setAttribute('d', segD(wPt(8, SHEET_H - 10, 0), wPt(SHEET_W - 8, SHEET_H - 10, 0)))
        s.r2El?.setAttribute('d', segD(wPt(8, SHEET_H - 16, 0), wPt(SHEET_W * 0.62, SHEET_H - 16, 0)))
      }
      if (busy) raf = requestAnimationFrame(renderFrame)
    }

    const retarget = (idx: number) => {
      activeIdx = idx
      const now = performance.now()
      for (const s of sheets) {
        const curZ = valAt(s.zFrom, s.zTo, s.zStart, now)
        const curA = valAt(s.aFrom, s.aTo, s.aStart, now)
        const dist = idx < 0 ? 0 : Math.abs(s.i - idx)
        s.zFrom = curZ
        s.aFrom = curA
        s.zTo = idx < 0 ? s.restZ : s.i === idx ? s.restZ + 12 : s.restZ + Math.max(0, 4 - dist * 2)
        s.aTo = idx < 0 ? s.restA : s.i === idx ? 25 : s.i < idx ? s.restA - 6 : s.restA + 5
        s.zStart = now + dist * 42
        s.aStart = now + dist * 42
      }
      cancelAnimationFrame(raf)
      raf = requestAnimationFrame(renderFrame)
    }

    const onMove = (e: globalThis.PointerEvent) => {
      const [sx, sy] = svgPointerViewBox(svg, e.clientX, e.clientY)
      let best = -1
      let bestD = Infinity
      for (const s of sheets) {
        if (sy >= s.ys - 8 && sy <= s.ye + 8) {
          const dist = Math.abs(sx - s.xm)
          if (dist < bestD) {
            bestD = dist
            best = s.i
          }
        }
      }
      if (best !== activeIdx && best >= 0) retarget(best)
    }

    const onLeave = () => retarget(SHEET_COUNT - 1)

    svg.addEventListener('pointermove', onMove)
    svg.addEventListener('pointerleave', onLeave)
    raf = requestAnimationFrame(renderFrame)

    return () => {
      svg.removeEventListener('pointermove', onMove)
      svg.removeEventListener('pointerleave', onLeave)
      cancelAnimationFrame(raf)
    }
  }, [])

  return (
    <svg ref={svgRef} viewBox="0 0 400 320" className={`hl-figure hl-folio ${className}`} aria-label="Interactive isometric folio sheets" role="img">
      <g>
        <path data-hl="tray-sil" className="hl-sil" />
        <path data-hl="tray-cr" className="hl-cr" />
        {[0, 1, 2, 3, 4].map((i) => (
          <g key={i}>
            <path data-hl={`s${i}-sil`} className="hl-sil" />
            <path data-hl={`s${i}-cr`} className="hl-cr" />
            <path data-hl={`s${i}-r1`} className="hl-nf hl-lo" />
            <path data-hl={`s${i}-r2`} className="hl-nf hl-lo" />
          </g>
        ))}
      </g>
    </svg>
  )
}
