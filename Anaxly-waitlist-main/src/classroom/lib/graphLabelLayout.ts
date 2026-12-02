export interface GraphLabelBox {
  minX: number
  maxX: number
  minY: number
  maxY: number
}

export interface PlaceLabelOptions {
  preferredOffset?: [number, number]
  fontSize?: number
  avoidAxes?: boolean
  paddingFactor?: number
}

/**
 * Deterministic 2D label collision & axis-clearance placer for Mafs Cartesian graphs.
 * Deduplicates shared vertex coordinate badges and nudges colliding labels to nearby clear positions.
 */
export function createGraphLabelPlacer(spanX: number, spanY: number) {
  const safeSpanX = Math.max(1e-3, Math.abs(spanX))
  const safeSpanY = Math.max(1e-3, Math.abs(spanY))
  const placedBoxes: GraphLabelBox[] = []
  const claimedVertices = new Set<string>()

  const makeVertexKey = (x: number, y: number): string =>
    `${Math.round(x * 1000)}:${Math.round(y * 1000)}`

  const estimateBox = (cx: number, cy: number, text: string, fontSize = 11, paddingFactor = 1): GraphLabelBox => {
    const cleanLen = Math.max(2, String(text || '').trim().length)
    const wUnits = Math.max(0.055, (cleanLen * fontSize * 0.68) / 400) * safeSpanX * paddingFactor
    const hUnits = Math.max(0.048, (fontSize * 1.65) / 380) * safeSpanY * paddingFactor
    return {
      minX: cx - wUnits / 2,
      maxX: cx + wUnits / 2,
      minY: cy - hUnits / 2,
      maxY: cy + hUnits / 2,
    }
  }

  const overlapsPlaced = (box: GraphLabelBox): boolean => {
    for (const existing of placedBoxes) {
      if (
        box.minX < existing.maxX &&
        box.maxX > existing.minX &&
        box.minY < existing.maxY &&
        box.maxY > existing.minY
      ) {
        return true
      }
    }
    return false
  }

  const overlapsAxisTicks = (box: GraphLabelBox): boolean => {
    const xBand = 0.038 * safeSpanY
    const yBand = 0.038 * safeSpanX
    const hitsXAxis = box.minY < xBand && box.maxY > -xBand
    const hitsYAxis = box.minX < yBand && box.maxX > -yBand
    return hitsXAxis || hitsYAxis
  }

  const tryClaimVertex = (x: number, y: number): boolean => {
    const key = makeVertexKey(x, y)
    if (claimedVertices.has(key)) return false
    claimedVertices.add(key)
    return true
  }

  const hasVertex = (x: number, y: number): boolean => claimedVertices.has(makeVertexKey(x, y))

  const place = (
    anchorX: number,
    anchorY: number,
    text: string,
    options: PlaceLabelOptions = {}
  ): [number, number] => {
    const { preferredOffset = [0, 0], fontSize = 11, avoidAxes = true, paddingFactor = 1 } = options
    const stepX = 0.055 * safeSpanX
    const stepY = 0.055 * safeSpanY

    const baseOffsets: Array<[number, number]> = [
      preferredOffset,
      [0, stepY],
      [0, -stepY],
      [stepX, 0],
      [-stepX, 0],
      [stepX * 0.85, stepY * 0.85],
      [-stepX * 0.85, stepY * 0.85],
      [stepX * 0.85, -stepY * 0.85],
      [-stepX * 0.85, -stepY * 0.85],
      [preferredOffset[0] * 1.65, preferredOffset[1] * 1.65],
      [0, stepY * 1.75],
      [0, -stepY * 1.75],
      [stepX * 1.75, 0],
      [-stepX * 1.75, 0],
      [stepX * 1.5, stepY * 1.5],
      [-stepX * 1.5, -stepY * 1.5],
      [0, stepY * 2.45],
      [0, -stepY * 2.45],
    ]

    let bestFallback: { x: number; y: number; box: GraphLabelBox; score: number } | null = null

    for (let i = 0; i < baseOffsets.length; i++) {
      const [ox, oy] = baseOffsets[i]
      const cx = anchorX + ox
      const cy = anchorY + oy
      const box = estimateBox(cx, cy, text, fontSize, paddingFactor)
      const hitBox = overlapsPlaced(box)
      const hitAxis = avoidAxes ? overlapsAxisTicks(box) : false
      if (!hitBox && !hitAxis) {
        placedBoxes.push(box)
        return [cx, cy]
      }
      const penalty = (hitBox ? 1000 : 0) + (hitAxis ? 50 : 0) + i
      if (!bestFallback || penalty < bestFallback.score) {
        bestFallback = { x: cx, y: cy, box, score: penalty }
      }
    }

    const chosen = bestFallback || {
      x: anchorX + preferredOffset[0],
      y: anchorY + preferredOffset[1],
      box: estimateBox(anchorX + preferredOffset[0], anchorY + preferredOffset[1], text, fontSize, paddingFactor),
    }
    placedBoxes.push(chosen.box)
    return [chosen.x, chosen.y]
  }

  return { tryClaimVertex, hasVertex, place, estimateBox }
}

/**
 * Computes an outward-normal midpoint label anchor for a segment so labels sit cleanly off the line.
 */
export function computeSegmentMidpointOffset(
  start: [number, number],
  end: [number, number],
  spanX: number,
  spanY: number,
  centroid?: [number, number] | null
): [number, number] {
  const mx = (start[0] + end[0]) / 2
  const my = (start[1] + end[1]) / 2
  const dx = end[0] - start[0]
  const dy = end[1] - start[1]
  const len = Math.hypot(dx, dy) || 1
  let nx = -dy / len
  let ny = dx / len
  if (centroid) {
    const outX = mx - centroid[0]
    const outY = my - centroid[1]
    if (nx * outX + ny * outY < 0) {
      nx = -nx
      ny = -ny
    }
  } else if (ny < 0 || (Math.abs(ny) < 1e-4 && nx < 0)) {
    nx = -nx
    ny = -ny
  }
  return [nx * Math.max(0.15, spanX * 0.05), ny * Math.max(0.15, spanY * 0.05)]
}
