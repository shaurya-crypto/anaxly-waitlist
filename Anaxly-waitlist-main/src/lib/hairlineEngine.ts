// Shared 2:1 isometric projection, rounded solid geometry, and spring/tween helpers
// matching @lucasmarkes/hairline kernel primitives.

export interface IsoPt2 {
  u: number
  v: number
  nu: number
  nv: number
}

export interface IsoCam {
  ca: number
  sa: number
  k: number
  S: number
  ox: number
  oy: number
}

export type IsoProjector = (x: number, y: number, z: number) => [number, number]

export function makeCam(azDeg: number, k: number, S: number): IsoCam {
  const a = (azDeg * Math.PI) / 180
  return { ca: Math.cos(a), sa: Math.sin(a), k, S, ox: 0, oy: 0 }
}

function projRaw(c: IsoCam, x: number, y: number, z: number): [number, number] {
  return [(x * c.ca - y * c.sa) * c.S, ((x * c.sa + y * c.ca) * c.k - z) * c.S]
}

export function fitCam(c: IsoCam, pts: [number, number, number][], cx: number, cy: number): void {
  let minX = Infinity
  let maxX = -Infinity
  let minY = Infinity
  let maxY = -Infinity
  for (const [x, y, z] of pts) {
    const [sx, sy] = projRaw(c, x, y, z)
    if (sx < minX) minX = sx
    if (sx > maxX) maxX = sx
    if (sy < minY) minY = sy
    if (sy > maxY) maxY = sy
  }
  c.ox = cx - (minX + maxX) * 0.5
  c.oy = cy - (minY + maxY) * 0.5
}

export function projector(c: IsoCam): IsoProjector {
  return (x, y, z) => {
    const [sx, sy] = projRaw(c, x, y, z)
    return [sx + c.ox, sy + c.oy]
  }
}

export function unprojGround(c: IsoCam, sx: number, sy: number, z = 0): [number, number] {
  const px = (sx - c.ox) / c.S
  const py = ((sy - c.oy) / c.S + z) / c.k
  return [px * c.ca + py * c.sa, py * c.ca - px * c.sa]
}

export function facingCam(c: IsoCam): (q: IsoPt2) => boolean {
  return (q) => q.nu * c.sa + q.nv * c.ca > 0
}

export function clamp(v: number, a: number, b: number): number {
  return Math.min(b, Math.max(a, v))
}

export function rrect(u0: number, v0: number, u1: number, v1: number, r: number, n = 5): IsoPt2[] {
  const rc = Math.min(r, Math.abs(u1 - u0) * 0.49, Math.abs(v1 - v0) * 0.49)
  const corners: [number, number, number][] = [
    [u1 - rc, v1 - rc, 0],
    [u0 + rc, v1 - rc, Math.PI * 0.5],
    [u0 + rc, v0 + rc, Math.PI],
    [u1 - rc, v0 + rc, Math.PI * 1.5],
  ]
  const out: IsoPt2[] = []
  for (const [cx, cy, a0] of corners) {
    for (let i = 0; i <= n; i++) {
      const a = a0 + (i / n) * (Math.PI * 0.5)
      const nu = Math.cos(a)
      const nv = Math.sin(a)
      out.push({ u: cx + rc * nu, v: cy + rc * nv, nu, nv })
    }
  }
  return out
}

export function rings(x0: number, y0: number, x1: number, y1: number, r: number, b: number): [IsoPt2[], IsoPt2[]] {
  return [rrect(x0, y0, x1, y1, r, 5), rrect(x0 + b, y0 + b, x1 - b, y1 - b, Math.max(0.5, r - b), 5)]
}

export function fillet(pts: [number, number][], radii: number[], n = 4): [number, number][] {
  const m = pts.length
  const out: [number, number][] = []
  for (let i = 0; i < m; i++) {
    const prev = pts[(i - 1 + m) % m]
    const curr = pts[i]
    const next = pts[(i + 1) % m]
    const v1x = prev[0] - curr[0]
    const v1y = prev[1] - curr[1]
    const v2x = next[0] - curr[0]
    const v2y = next[1] - curr[1]
    const l1 = Math.hypot(v1x, v1y) || 1
    const l2 = Math.hypot(v2x, v2y) || 1
    const r = Math.min(radii[i] ?? 2, l1 * 0.45, l2 * 0.45)
    const p1: [number, number] = [curr[0] + (v1x / l1) * r, curr[1] + (v1y / l1) * r]
    const p2: [number, number] = [curr[0] + (v2x / l2) * r, curr[1] + (v2y / l2) * r]
    for (let k = 0; k <= n; k++) {
      const t = k / n
      const u = 1 - t
      out.push([
        u * u * p1[0] + 2 * u * t * curr[0] + t * t * p2[0],
        u * u * p1[1] + 2 * u * t * curr[1] + t * t * p2[1],
      ])
    }
  }
  return out
}

export function convexHull(points: [number, number][]): [number, number][] {
  const pts = points.slice().sort((a, b) => (a[0] !== b[0] ? a[0] - b[0] : a[1] - b[1]))
  if (pts.length <= 2) return pts
  const cross = (o: [number, number], a: [number, number], b: [number, number]) =>
    (a[0] - o[0]) * (b[1] - o[1]) - (a[1] - o[1]) * (b[0] - o[0])
  const lower: [number, number][] = []
  for (const p of pts) {
    while (lower.length >= 2 && cross(lower[lower.length - 2], lower[lower.length - 1], p) <= 0) lower.pop()
    lower.push(p)
  }
  const upper: [number, number][] = []
  for (let i = pts.length - 1; i >= 0; i--) {
    const p = pts[i]
    while (upper.length >= 2 && cross(upper[upper.length - 2], upper[upper.length - 1], p) <= 0) upper.pop()
    upper.push(p)
  }
  lower.pop()
  upper.pop()
  return lower.concat(upper)
}

const r2 = (n: number) => Math.round(n * 100) / 100

export const polyD = (pts: [number, number][]): string =>
  pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${r2(p[0])} ${r2(p[1])}`).join('') + 'Z'

export const openD = (pts: [number, number][]): string =>
  pts.map((p, i) => `${i === 0 ? 'M' : 'L'}${r2(p[0])} ${r2(p[1])}`).join('')

export const segD = (a: [number, number], b: [number, number]): string =>
  `M${r2(a[0])} ${r2(a[1])}L${r2(b[0])} ${r2(b[1])}`

export function ringAt(P: IsoProjector, ring: IsoPt2[], z: number): [number, number][] {
  return ring.map((q) => P(q.u, q.v, z))
}

export function runSlice(ring: IsoPt2[], keep: (q: IsoPt2) => boolean): IsoPt2[] {
  const n = ring.length
  const idx = ring.findIndex((_, i) => keep(ring[i]) && !keep(ring[(i - 1 + n) % n]))
  if (idx < 0) return ring.filter(keep)
  const out: IsoPt2[] = []
  for (let k = 0; k < n; k++) {
    const q = ring[(idx + k) % n]
    if (!keep(q)) break
    out.push(q)
  }
  return out
}

export function prismPaths(
  P: IsoProjector,
  front: (q: IsoPt2) => boolean,
  ring: IsoPt2[],
  inner: IsoPt2[],
  z0: number,
  z1: number
): { sil: string; cr: string } {
  const top = ringAt(P, ring, z1)
  const bot = ringAt(P, ring, z0)
  const fr = runSlice(inner, front)
  return {
    sil: polyD(convexHull(bot.concat(top))),
    cr: openD(ringAt(P, fr.length > 1 ? fr : inner.slice(0, 6), z1)),
  }
}

export function easeLift(t: number): number {
  const x = clamp(t, 0, 1)
  return 1 - Math.pow(1 - x, 3)
}

export interface SpringState {
  x: number
  v: number
  t: number
}

export function stepSpring(sp: SpringState, dt: number, k = 100, c = 18): boolean {
  const f = -k * (sp.x - sp.t) - c * sp.v
  sp.v += f * dt
  sp.x += sp.v * dt
  return Math.abs(sp.x - sp.t) > 0.03 || Math.abs(sp.v) > 0.03
}

export function svgPointerViewBox(svg: SVGSVGElement, clientX: number, clientY: number): [number, number] {
  const rect = svg.getBoundingClientRect()
  if (!rect.width || !rect.height) return [200, 166]
  return [((clientX - rect.left) / rect.width) * 400, ((clientY - rect.top) / rect.height) * 320]
}
