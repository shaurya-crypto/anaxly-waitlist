/**
 * Dynamic Graph Gating, Parsing & Payload Validation for Mathematics and Physics.
 *
 * User Mandates:
 * 1. "dont be fixed let the tutor call itself without any fixed thing" — do NOT restrict graph
 *    opening with a rigid keyword list; allow the AI tutor to dynamically invoke graphing whenever needed.
 * 2. "should also work with physics" — graphing capabilities and tool calls must support Physics
 *    as well as Mathematics whenever a graph is helpful.
 * 3. Under NO circumstances should Cartesian coordinate graphs open for non-STEM or non-mathematical
 *    topics (such as biology cell walls, histology, chemistry bonding, literature, history)
 *    where vector SVG diagrams or flowcharts are the proper visual medium.
 * 4. Strictly reject meaningless default graphs (e.g. y = x line passing through origin with no
 *    diagram, points, segments, or mathematical context).
 * 5. Robust multi-format parsing for formulas, bounded segments with stopping points, and key points
 *    across JSON objects, tuples, string arrays, and coordinate representations.
 */

export interface GraphFormulaItem {
  formula: string
  color?: string
  fillColor?: string
  fillOpacity?: number
  filled?: boolean
  label?: string
  domain?: [number, number]
}

export interface GraphSegmentItem {
  start: [number, number]
  end: [number, number]
  label?: string
  color?: string
  dashed?: boolean
}

export interface GraphPointItem {
  x: number
  y: number
  label?: string
  color?: string
  callout?: string
}

export interface GraphBarItem {
  label?: string
  x?: number
  x1?: number
  x2?: number
  height: number
  width?: number
  color?: string
  fillColor?: string
  fillOpacity?: number
}

export interface GraphVectorItem {
  tail?: [number, number]
  tip: [number, number]
  dx?: number
  dy?: number
  label?: string
  color?: string
  weight?: number
}

export interface GraphPolygonItem {
  points: [number, number][]
  label?: string
  color?: string
  fillColor?: string
  fillOpacity?: number
}

export interface GraphTextItem {
  x: number
  y: number
  text: string
  color?: string
  size?: number
}

export interface GraphCircleItem {
  center: [number, number]
  radius: number
  label?: string
  color?: string
  fillColor?: string
  fillOpacity?: number
}

export interface GraphPieSliceItem {
  label: string
  value: number
  color?: string
  fillOpacity?: number
}

export interface GraphLineSeriesItem {
  points: [number, number][]
  label?: string
  color?: string
  fillColor?: string
  fillOpacity?: number
  filled?: boolean
  dashed?: boolean
}

export interface GraphShadedRegionItem {
  formula?: string
  upperFormula?: string
  lowerFormula?: string
  domain?: [number, number]
  color?: string
  fillColor?: string
  fillOpacity?: number
  label?: string
}

export interface GraphPayload {
  formula?: string | string[] | GraphFormulaItem[]
  formulas?: Array<string | GraphFormulaItem>
  segments?: Array<GraphSegmentItem | string | [number, number][] | any>
  points?: Array<[number, number] | GraphPointItem | string> | string
  bars?: Array<GraphBarItem | [string, number] | string | any>
  vectors?: Array<GraphVectorItem | string | any>
  polygons?: Array<GraphPolygonItem | [number, number][] | string | any>
  circles?: Array<GraphCircleItem | string | any>
  texts?: Array<GraphTextItem | string | any>
  pies?: Array<GraphPieSliceItem | [string, number] | string | any> | string
  lineSeries?: Array<GraphLineSeriesItem | [number, number][] | string | any> | string
  shadedRegions?: Array<GraphShadedRegionItem | string | any> | string
  slope?: boolean
  // Live Gemini tool calls may provide these as strings (for example "[-5, 5]").
  domain?: [number, number] | string
  range?: [number, number] | string
  title?: string
  callout?: string
}

/**
 * Robustly parses key coordinate points from any format:
 * - Array of objects: { x, y, label, color, callout }
 * - Array of coordinate tuples: [x, y]
 * - Array of JSON strings: '{"x": 0, "y": 0, "label": "Origin"}'
 * - Array of coordinate strings: '(0, 0)', '(2, 4)'
 * - Single JSON string: '[{"x": 0, "y": 0}, {"x": 2, "y": 4}]'
 * - Single coordinate tuple string: "(0, -4), (2, 0), (-2, 0)"
 */
export function parseGraphPoints(raw: any): GraphPointItem[] {
  if (!raw) return []
  const result: GraphPointItem[] = []

  const parseSinglePoint = (p: any) => {
    if (!p) return
    if (typeof p === 'string') {
      const trimmed = p.trim()
      if (trimmed.startsWith('{')) {
        try {
          const parsed = JSON.parse(trimmed)
          if (parsed && typeof parsed === 'object') parseSinglePoint(parsed)
          return
        } catch {}
      }
      const tupleMatch = trimmed.match(/\(\s*([\-\d\.]+)\s*,\s*([\-\d\.]+)\s*\)/)
      if (tupleMatch) {
        const x = parseFloat(tupleMatch[1])
        const y = parseFloat(tupleMatch[2])
        if (!isNaN(x) && !isNaN(y)) {
          result.push({ x, y })
        }
      }
      return
    }

    if (Array.isArray(p) && p.length >= 2) {
      const x = Number(p[0])
      const y = Number(p[1])
      if (!isNaN(x) && !isNaN(y)) {
        result.push({ x, y })
      }
      return
    }

    if (typeof p === 'object' && 'x' in p && 'y' in p) {
      const x = Number(p.x)
      const y = Number(p.y)
      if (!isNaN(x) && !isNaN(y)) {
        result.push({
          x,
          y,
          label: typeof p.label === 'string' ? p.label : undefined,
          color: typeof p.color === 'string' ? p.color : undefined,
          callout: typeof p.callout === 'string' ? p.callout : undefined,
        })
      }
    }
  }

  if (Array.isArray(raw)) {
    raw.forEach(parseSinglePoint)
    return result
  }

  if (typeof raw === 'string') {
    const trimmed = raw.trim()
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed)
        if (Array.isArray(parsed)) {
          parsed.forEach(parseSinglePoint)
          return result
        }
      } catch {}
    }

    // Fallback coordinate tuple regex across entire string
    const matches = trimmed.matchAll(/\(\s*([\-\d\.]+)\s*,\s*([\-\d\.]+)\s*\)/g)
    for (const m of matches) {
      const px = parseFloat(m[1])
      const py = parseFloat(m[2])
      if (!isNaN(px) && !isNaN(py)) {
        result.push({ x: px, y: py })
      }
    }
    return result
  }

  if (typeof raw === 'object') {
    parseSinglePoint(raw)
  }

  return result
}

/**
 * Robustly parses line segments with start & end stopping points from any format:
 * - Array of objects: { start: [x,y] | {x,y}, end: [x,y] | {x,y}, label, color, dashed }
 * - Array of JSON strings: '{"start": [0,0], "end": [4,8], "label": "OA"}'
 * - Array of point tuples: [[x1, y1], [x2, y2]]
 * - Array of transition strings: '(0, 0) -> (4, 8)' or '[0,0] to [4,8]'
 * - Single JSON string of array of segments
 */
export function parseGraphSegments(raw: any): GraphSegmentItem[] {
  if (!raw) return []
  const result: GraphSegmentItem[] = []

  const extractCoords = (pt: any): [number, number] | null => {
    if (!pt) return null
    if (Array.isArray(pt) && pt.length >= 2) {
      const x = Number(pt[0])
      const y = Number(pt[1])
      return !isNaN(x) && !isNaN(y) ? [x, y] : null
    }
    if (typeof pt === 'object' && 'x' in pt && 'y' in pt) {
      const x = Number(pt.x)
      const y = Number(pt.y)
      return !isNaN(x) && !isNaN(y) ? [x, y] : null
    }
    if (typeof pt === 'string') {
      const m = pt.match(/\(?\s*([\-\d\.]+)\s*,\s*([\-\d\.]+)\s*\)?/)
      if (m) {
        const x = parseFloat(m[1])
        const y = parseFloat(m[2])
        return !isNaN(x) && !isNaN(y) ? [x, y] : null
      }
    }
    return null
  }

  const parseSingleSegment = (s: any) => {
    if (!s) return

    // 1. String segment item
    if (typeof s === 'string') {
      const trimmed = s.trim()
      if (trimmed.startsWith('{')) {
        try {
          const parsed = JSON.parse(trimmed)
          if (parsed && typeof parsed === 'object') parseSingleSegment(parsed)
          return
        } catch {}
      }

      // Check transition format like "(0, 0) -> (4, 8)" or "[0, 0] to [4, 8]"
      const matches = Array.from(trimmed.matchAll(/(?:\(|\[)\s*([\-\d\.]+)\s*,\s*([\-\d\.]+)\s*(?:\)|\])/g))
      if (matches.length >= 2) {
        const x1 = parseFloat(matches[0][1])
        const y1 = parseFloat(matches[0][2])
        const x2 = parseFloat(matches[1][1])
        const y2 = parseFloat(matches[1][2])
        if (!isNaN(x1) && !isNaN(y1) && !isNaN(x2) && !isNaN(y2)) {
          result.push({
            start: [x1, y1],
            end: [x2, y2],
          })
          return
        }
      }
      return
    }

    // 2. Object with start/end, from/to, or x1/y1/x2/y2
    if (typeof s === 'object' && s !== null && ('start' in s || 'end' in s || 'from' in s || 'to' in s || ('x1' in s && 'y1' in s && 'x2' in s && 'y2' in s))) {
      const start = extractCoords(s.start ?? s.from ?? (s.x1 !== undefined && s.y1 !== undefined ? [s.x1, s.y1] : null))
      const end = extractCoords(s.end ?? s.to ?? (s.x2 !== undefined && s.y2 !== undefined ? [s.x2, s.y2] : null))
      if (start && end) {
        result.push({
          start,
          end,
          label: typeof s.label === 'string' ? s.label : undefined,
          color: typeof s.color === 'string' ? s.color : undefined,
          dashed: Boolean(s.dashed),
        })
        return
      }
    }

    // 3. Raw tuple of points [[x1, y1], [x2, y2]]
    if (Array.isArray(s) && s.length >= 2) {
      const start = extractCoords(s[0])
      const end = extractCoords(s[1])
      if (start && end) {
        result.push({
          start,
          end,
        })
      }
    }
  }

  if (Array.isArray(raw)) {
    raw.forEach(parseSingleSegment)
    return result
  }

  if (typeof raw === 'string') {
    const trimmed = raw.trim()
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed)
        if (Array.isArray(parsed)) {
          parsed.forEach(parseSingleSegment)
          return result
        }
      } catch {}
    }

    // Split on pipe or newline if multiple segments represented as strings
    if (trimmed.includes('|') || trimmed.includes('\n') || trimmed.includes(';')) {
      const parts = trimmed.split(/[|\n;]+/).map((p) => p.trim()).filter(Boolean)
      parts.forEach(parseSingleSegment)
      return result
    }

    parseSingleSegment(trimmed)
    return result
  }

  if (typeof raw === 'object') {
    parseSingleSegment(raw)
  }

  return result
}

/**
 * Robustly parses mathematical formulas:
 * - Array of strings: ['2x + 1', '-x + 4']
 * - Array of objects: [{ formula: '2x + 1', label: 'L1', domain: [0, 5] }]
 * - Array of JSON strings: '{"formula": "2x + 1"}'
 * - Multi-formula string: "2x + 1, -x + 4" or "y = 2x + 1; y = -x + 4"
 */
export function parseGraphFormulas(formula?: any, formulas?: any): GraphFormulaItem[] {
  const result: GraphFormulaItem[] = []

  const addFormulaItem = (item: any) => {
    if (!item) return
    if (typeof item === 'string') {
      const trimmed = item.trim()
      if (!trimmed) return
      if (trimmed.startsWith('{')) {
        try {
          const parsed = JSON.parse(trimmed)
          if (parsed && typeof parsed === 'object') {
            addFormulaItem(parsed)
            return
          }
        } catch {}
      }
      result.push({ formula: trimmed })
      return
    }

    if (typeof item === 'object' && item !== null && item.formula) {
      const fStr = typeof item.formula === 'string' ? item.formula.trim() : ''
      if (fStr) {
        let domain: [number, number] | undefined = undefined
        if (Array.isArray(item.domain) && item.domain.length >= 2) {
          const d0 = Number(item.domain[0])
          const d1 = Number(item.domain[1])
          if (!isNaN(d0) && !isNaN(d1)) domain = [d0, d1]
        } else if (typeof item.domain === 'string') {
          const dm = item.domain.match(/\[\s*([\-\d\.]+)\s*,\s*([\-\d\.]+)\s*\]/)
          if (dm) {
            const d0 = parseFloat(dm[1])
            const d1 = parseFloat(dm[2])
            if (!isNaN(d0) && !isNaN(d1)) domain = [d0, d1]
          }
        }
        result.push({
          formula: fStr,
          color: typeof item.color === 'string' ? item.color : undefined,
          fillColor: typeof item.fillColor === 'string' ? item.fillColor : undefined,
          fillOpacity: typeof item.fillOpacity === 'number' ? item.fillOpacity : undefined,
          filled: Boolean(item.filled || item.fillColor),
          label: typeof item.label === 'string' ? item.label : undefined,
          domain,
        })
      }
    }
  }

  if (Array.isArray(formulas)) {
    formulas.forEach(addFormulaItem)
  }

  if (Array.isArray(formula)) {
    formula.forEach(addFormulaItem)
  } else if (typeof formula === 'string' && formula.trim()) {
    let parts: string[] = []
    if (formula.includes(';') || formula.includes('|') || formula.includes('\n')) {
      parts = formula.split(/[;|\n]+/).map((s) => s.trim()).filter(Boolean)
    } else if (formula.includes('and') || formula.includes('&')) {
      parts = formula.split(/\s*(?:and|&)\s*/i).map((s) => s.trim()).filter(Boolean)
    } else if (/y\s*=.*y\s*=/i.test(formula)) {
      parts = formula.split(/,\s*(?=y\s*=)/i).map((s) => s.trim()).filter(Boolean)
    } else if (formula.includes(',') && !formula.includes('(')) {
      parts = formula.split(',').map((s) => s.trim()).filter(Boolean)
    } else {
      parts = [formula.trim()]
    }

    parts.forEach(addFormulaItem)
  }

  return result
}

/**
 * Robustly parses bar chart items for statistical and science data graphs:
 * - Array of objects: [{ label: 'Maths', height: 85, color: '#2563EB' }]
 * - Array of tuples: [['Maths', 85], ['Science', 92]]
 * - Array of numbers: [10, 25, 40, 15]
 * - Histogram bins: [{ x1: 0, x2: 10, height: 5, label: '0-10' }]
 * - Delimited strings: "Maths: 85 | Science: 92 | English: 78"
 */
export function parseGraphBars(raw: any): GraphBarItem[] {
  if (!raw) return []
  const result: GraphBarItem[] = []

  const parseSingleBar = (b: any, index: number) => {
    if (!b) return
    if (typeof b === 'string') {
      const trimmed = b.trim()
      if (trimmed.startsWith('{')) {
        try {
          const parsed = JSON.parse(trimmed)
          if (parsed && typeof parsed === 'object') {
            parseSingleBar(parsed, index)
            return
          }
        } catch {}
      }
      // String format: "Label: 85" or "Label = 85" or "Label, 85"
      const m = trimmed.match(/^([^:=,]+)[:=,]\s*([\-\d\.]+)/)
      if (m) {
        const label = m[1].trim()
        const height = parseFloat(m[2])
        if (!isNaN(height)) {
          result.push({ label, height, x: index * 1.5 + 1, width: 0.85 })
          return
        }
      }
      const numOnly = parseFloat(trimmed)
      if (!isNaN(numOnly)) {
        result.push({ label: `Item ${index + 1}`, height: numOnly, x: index * 1.5 + 1, width: 0.85 })
      }
      return
    }

    if (Array.isArray(b) && b.length >= 2) {
      const label = typeof b[0] === 'string' ? b[0] : String(b[0])
      const height = Number(b[1])
      if (!isNaN(height)) {
        result.push({ label, height, x: index * 1.5 + 1, width: 0.85 })
      }
      return
    }

    if (typeof b === 'object' && b !== null) {
      const height = Number(b.height ?? b.value ?? b.y ?? b.frequency ?? b.count)
      if (!isNaN(height)) {
        const label = typeof b.label === 'string' ? b.label : (typeof b.category === 'string' ? b.category : (typeof b.name === 'string' ? b.name : undefined))
        const x = typeof b.x === 'number' ? b.x : index * 1.5 + 1
        const x1 = typeof b.x1 === 'number' ? b.x1 : undefined
        const x2 = typeof b.x2 === 'number' ? b.x2 : undefined
        const width = typeof b.width === 'number' ? b.width : 0.85
        const color = typeof b.color === 'string' ? b.color : undefined
        const fillColor = typeof b.fillColor === 'string' ? b.fillColor : undefined
        const fillOpacity = typeof b.fillOpacity === 'number' ? b.fillOpacity : undefined
        result.push({ label, height, x, x1, x2, width, color, fillColor, fillOpacity })
      }
    }
  }

  if (Array.isArray(raw)) {
    raw.forEach((item, idx) => parseSingleBar(item, idx))
    return result
  }

  if (typeof raw === 'string') {
    const trimmed = raw.trim()
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed)
        if (Array.isArray(parsed)) {
          parsed.forEach((item, idx) => parseSingleBar(item, idx))
          return result
        }
      } catch {}
    }
    if (trimmed.includes('|') || trimmed.includes(';') || trimmed.includes('\n')) {
      const parts = trimmed.split(/[|;\n]+/).map((s) => s.trim()).filter(Boolean)
      parts.forEach((p, idx) => parseSingleBar(p, idx))
      return result
    }
    parseSingleBar(trimmed, 0)
    return result
  }

  if (typeof raw === 'object' && raw !== null) {
    parseSingleBar(raw, 0)
  }

  return result
}

/**
 * Robustly parses physical vectors and force/velocity arrows:
 * - Array of objects: [{ tail: [0, 0], tip: [4, 3], label: 'F1 = 5 N' }]
 * - Array of string transitions: " (0, 0) -> (4, 3) [F1] "
 * - JSON strings
 */
export function parseGraphVectors(raw: any): GraphVectorItem[] {
  if (!raw) return []
  const result: GraphVectorItem[] = []

  const parseSingleVector = (v: any) => {
    if (!v) return
    if (typeof v === 'string') {
      const trimmed = v.trim()
      if (trimmed.startsWith('{')) {
        try {
          const parsed = JSON.parse(trimmed)
          if (parsed && typeof parsed === 'object') {
            parseSingleVector(parsed)
            return
          }
        } catch {}
      }
      const matches = Array.from(trimmed.matchAll(/(?:\(|\[)\s*([\-\d\.]+)\s*,\s*([\-\d\.]+)\s*(?:\)|\])/g))
      if (matches.length >= 2) {
        const x1 = parseFloat(matches[0][1])
        const y1 = parseFloat(matches[0][2])
        const x2 = parseFloat(matches[1][1])
        const y2 = parseFloat(matches[1][2])
        if (!isNaN(x1) && !isNaN(y1) && !isNaN(x2) && !isNaN(y2)) {
          const labelMatch = trimmed.match(/(?:\[|\()([a-zA-Z0-9_\s\=]+)(?:\]|\))$/)
          result.push({
            tail: [x1, y1],
            tip: [x2, y2],
            label: labelMatch ? labelMatch[1].trim() : undefined,
          })
          return
        }
      }
      return
    }

    if (typeof v === 'object' && v !== null && ('tip' in v || 'end' in v)) {
      const tipRaw = v.tip || v.end
      const tailRaw = v.tail || v.start || [0, 0]
      let tip: [number, number] | null = null
      let tail: [number, number] = [0, 0]
      if (Array.isArray(tipRaw) && tipRaw.length >= 2) tip = [Number(tipRaw[0]), Number(tipRaw[1])]
      else if (typeof tipRaw === 'object' && 'x' in tipRaw && 'y' in tipRaw) tip = [Number(tipRaw.x), Number(tipRaw.y)]

      if (Array.isArray(tailRaw) && tailRaw.length >= 2) tail = [Number(tailRaw[0]), Number(tailRaw[1])]
      else if (typeof tailRaw === 'object' && 'x' in tailRaw && 'y' in tailRaw) tail = [Number(tailRaw.x), Number(tailRaw.y)]

      if (tip && !isNaN(tip[0]) && !isNaN(tip[1]) && !isNaN(tail[0]) && !isNaN(tail[1])) {
        result.push({
          tail,
          tip,
          label: typeof v.label === 'string' ? v.label : undefined,
          color: typeof v.color === 'string' ? v.color : undefined,
          weight: typeof v.weight === 'number' ? v.weight : undefined,
        })
      }
    }
  }

  if (Array.isArray(raw)) {
    raw.forEach(parseSingleVector)
    return result
  }

  if (typeof raw === 'string') {
    const trimmed = raw.trim()
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed)
        if (Array.isArray(parsed)) {
          parsed.forEach(parseSingleVector)
          return result
        }
      } catch {}
    }
    if (trimmed.includes('|') || trimmed.includes('\n') || trimmed.includes(';')) {
      const parts = trimmed.split(/[|\n;]+/).map((s) => s.trim()).filter(Boolean)
      parts.forEach(parseSingleVector)
      return result
    }
    parseSingleVector(trimmed)
  }

  return result
}

/**
 * Robustly parses Cartesian polygon figures (triangles, quadrilaterals, shaded regions):
 */
export function parseGraphPolygons(raw: any): GraphPolygonItem[] {
  if (!raw) return []
  const result: GraphPolygonItem[] = []

  const parseSinglePolygon = (p: any) => {
    if (!p) return
    if (typeof p === 'string') {
      const trimmed = p.trim()
      if (trimmed.startsWith('{')) {
        try {
          const parsed = JSON.parse(trimmed)
          if (parsed && typeof parsed === 'object') {
            parseSinglePolygon(parsed)
            return
          }
        } catch {}
      }
      const tupleMatches = Array.from(trimmed.matchAll(/\(\s*([\-\d\.]+)\s*,\s*([\-\d\.]+)\s*\)/g))
      if (tupleMatches.length >= 3) {
        const pts: [number, number][] = tupleMatches
          .map((m) => [parseFloat(m[1]), parseFloat(m[2])] as [number, number])
          .filter(([x, y]) => !isNaN(x) && !isNaN(y))
        if (pts.length >= 3) {
          result.push({ points: pts })
        }
      }
      return
    }

    const extractVertexList = (src: any): [number, number][] => {
      const pts: [number, number][] = []
      if (typeof src === 'string') {
        const tupleMatches = Array.from(src.matchAll(/\(\s*([\-\d\.]+)\s*,\s*([\-\d\.]+)\s*\)/g))
        for (const m of tupleMatches) {
          const x = parseFloat(m[1])
          const y = parseFloat(m[2])
          if (!isNaN(x) && !isNaN(y)) pts.push([x, y])
        }
        return pts
      }
      if (!Array.isArray(src)) return pts
      for (const pt of src) {
        if (Array.isArray(pt) && pt.length >= 2) {
          const x = Number(pt[0])
          const y = Number(pt[1])
          if (!isNaN(x) && !isNaN(y)) pts.push([x, y])
        } else if (typeof pt === 'string') {
          const tupleMatch = pt.match(/\(\s*([\-\d\.]+)\s*,\s*([\-\d\.]+)\s*\)/)
          if (tupleMatch) {
            const x = parseFloat(tupleMatch[1])
            const y = parseFloat(tupleMatch[2])
            if (!isNaN(x) && !isNaN(y)) pts.push([x, y])
          }
        } else if (typeof pt === 'object' && pt !== null && 'x' in pt && 'y' in pt) {
          const x = Number(pt.x)
          const y = Number(pt.y)
          if (!isNaN(x) && !isNaN(y)) pts.push([x, y])
        }
      }
      return pts
    }

    if (Array.isArray(p) && p.length >= 3 && (Array.isArray(p[0]) || typeof p[0] === 'string' || (typeof p[0] === 'object' && p[0] !== null && 'x' in p[0] && 'y' in p[0]))) {
      const pts = extractVertexList(p)
      if (pts.length >= 3) {
        result.push({ points: pts })
      }
      return
    }

    const ptsSource = p?.points ?? p?.vertices ?? null
    if (typeof p === 'object' && p !== null && ptsSource) {
      const pts = extractVertexList(ptsSource)
      if (pts.length >= 3) {
        result.push({
          points: pts,
          label: typeof p.label === 'string' ? p.label : undefined,
          color: typeof p.color === 'string' ? p.color : undefined,
          fillColor: typeof p.fillColor === 'string' ? p.fillColor : undefined,
          fillOpacity: typeof p.fillOpacity === 'number' ? p.fillOpacity : undefined,
        })
      }
    }
  }

  if (Array.isArray(raw)) {
    if (raw.length >= 3 && Array.isArray(raw[0]) && typeof raw[0][0] === 'number') {
      parseSinglePolygon(raw)
      return result
    }
    raw.forEach(parseSinglePolygon)
    return result
  }

  if (typeof raw === 'string') {
    const trimmed = raw.trim()
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed)
        if (Array.isArray(parsed)) return parseGraphPolygons(parsed)
      } catch {}
    }
    parseSinglePolygon(trimmed)
  } else if (typeof raw === 'object' && raw !== null) {
    parseSinglePolygon(raw)
  }

  return result
}

/**
 * Robustly parses custom coordinate text annotations placed anywhere on the graph:
 * - Array of objects: [{ x: 2, y: 3, text: 'Local Maximum', color: '#DC2626' }]
 * - Coordinate string tuples: "(2, 3): Peak Amplitude"
 * - JSON string array
 */
export function parseGraphTexts(raw: any): GraphTextItem[] {
  if (!raw) return []
  const result: GraphTextItem[] = []

  const parseSingleText = (t: any) => {
    if (!t) return
    if (typeof t === 'string') {
      const trimmed = t.trim()
      if (trimmed.startsWith('{')) {
        try {
          const parsed = JSON.parse(trimmed)
          if (parsed && typeof parsed === 'object') {
            parseSingleText(parsed)
            return
          }
        } catch {}
      }
      const mCoords = trimmed.match(/\(\s*([\-\d\.]+)\s*,\s*([\-\d\.]+)\s*\)/)
      if (mCoords) {
        const x = parseFloat(mCoords[1])
        const y = parseFloat(mCoords[2])
        const textStr = trimmed.replace(mCoords[0], '').replace(/^[:\-–\s]+|[:\-–\s]+$/g, '').trim()
        if (!isNaN(x) && !isNaN(y) && textStr) {
          result.push({ x, y, text: textStr })
          return
        }
      }
      return
    }

    if (typeof t === 'object' && t !== null) {
      const x = Number(t.x ?? t.coords?.[0])
      const y = Number(t.y ?? t.coords?.[1])
      const text = typeof t.text === 'string' ? t.text : (typeof t.label === 'string' ? t.label : (typeof t.content === 'string' ? t.content : ''))
      if (!isNaN(x) && !isNaN(y) && text) {
        result.push({
          x,
          y,
          text,
          color: typeof t.color === 'string' ? t.color : undefined,
          size: typeof t.size === 'number' ? t.size : undefined,
        })
      }
    }
  }

  if (Array.isArray(raw)) {
    raw.forEach(parseSingleText)
    return result
  }

  if (typeof raw === 'string') {
    const trimmed = raw.trim()
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed)
        if (Array.isArray(parsed)) {
          parsed.forEach(parseSingleText)
          return result
        }
      } catch {}
    }
    if (trimmed.includes('|') || trimmed.includes('\n') || trimmed.includes(';')) {
      const parts = trimmed.split(/[|\n;]+/).map((s) => s.trim()).filter(Boolean)
      parts.forEach(parseSingleText)
      return result
    }
    parseSingleText(trimmed)
  }

  return result
}

/**
 * Robustly parses circles with center and radius in Cartesian space:
 * - Array of objects: [{ center: [0, 0], radius: 5, label: 'x² + y² = 25' }]
 * - JSON strings
 */
export function parseGraphCircles(raw: any): GraphCircleItem[] {
  if (!raw) return []
  const result: GraphCircleItem[] = []

  const parseSingleCircle = (c: any) => {
    if (!c) return
    if (typeof c === 'string') {
      const trimmed = c.trim()
      if (trimmed.startsWith('{')) {
        try {
          const parsed = JSON.parse(trimmed)
          if (parsed && typeof parsed === 'object') {
            parseSingleCircle(parsed)
            return
          }
        } catch {}
      }
      const mCenter = trimmed.match(/\(\s*([\-\d\.]+)\s*,\s*([\-\d\.]+)\s*\)/)
      const mR = trimmed.match(/(?:r|radius)\s*[:=]?\s*([\d\.]+)/i)
      if (mCenter && mR) {
        const cx = parseFloat(mCenter[1])
        const cy = parseFloat(mCenter[2])
        const r = parseFloat(mR[1])
        if (!isNaN(cx) && !isNaN(cy) && !isNaN(r) && r > 0) {
          result.push({ center: [cx, cy], radius: r })
          return
        }
      }
      return
    }

    if (typeof c === 'object' && c !== null) {
      let center: [number, number] = [0, 0]
      if (Array.isArray(c.center) && c.center.length >= 2) center = [Number(c.center[0]), Number(c.center[1])]
      else if (typeof c.x === 'number' && typeof c.y === 'number') center = [c.x, c.y]

      const radius = Number(c.radius ?? c.r)
      if (!isNaN(radius) && radius > 0 && !isNaN(center[0]) && !isNaN(center[1])) {
        result.push({
          center,
          radius,
          label: typeof c.label === 'string' ? c.label : undefined,
          color: typeof c.color === 'string' ? c.color : undefined,
          fillColor: typeof c.fillColor === 'string' ? c.fillColor : undefined,
          fillOpacity: typeof c.fillOpacity === 'number' ? c.fillOpacity : undefined,
        })
      }
    }
  }

  if (Array.isArray(raw)) {
    raw.forEach(parseSingleCircle)
    return result
  }

  if (typeof raw === 'string') {
    const trimmed = raw.trim()
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed)
        if (Array.isArray(parsed)) {
          parsed.forEach(parseSingleCircle)
          return result
        }
      } catch {}
    }
    parseSingleCircle(trimmed)
  }

  return result
}

/**
 * Parses Pie / Donut chart slices from JSON objects, tuples, or delimited "Label: value" strings.
 */
export function parseGraphPies(raw: any): GraphPieSliceItem[] {
  if (!raw) return []
  const result: GraphPieSliceItem[] = []

  const parseSlice = (s: any, idx: number) => {
    if (!s) return
    if (typeof s === 'string') {
      const trimmed = s.trim()
      if (trimmed.startsWith('{')) {
        try {
          parseSlice(JSON.parse(trimmed), idx)
          return
        } catch {}
      }
      const m = trimmed.match(/^([^:=,]+)[:=,]\s*([\d\.]+)/)
      if (m) {
        const val = parseFloat(m[2])
        if (!isNaN(val) && val > 0) {
          result.push({ label: m[1].trim(), value: val })
        }
      }
      return
    }
    if (Array.isArray(s) && s.length >= 2) {
      const val = Number(s[1])
      if (!isNaN(val) && val > 0) {
        result.push({ label: String(s[0] || `Slice ${idx + 1}`), value: val })
      }
      return
    }
    if (typeof s === 'object') {
      const val = Number(s.value ?? s.percent ?? s.percentage ?? s.count ?? s.height)
      const label = String(s.label ?? s.category ?? s.name ?? `Slice ${idx + 1}`).trim()
      if (!isNaN(val) && val > 0) {
        result.push({
          label,
          value: val,
          color: typeof s.color === 'string' ? s.color : typeof s.fillColor === 'string' ? s.fillColor : undefined,
          fillOpacity: typeof s.fillOpacity === 'number' ? s.fillOpacity : undefined,
        })
      }
    }
  }

  if (Array.isArray(raw)) {
    raw.forEach(parseSlice)
    return result
  }
  if (typeof raw === 'string') {
    const trimmed = raw.trim()
    if (trimmed.startsWith('[')) {
      try {
        const parsed = JSON.parse(trimmed)
        if (Array.isArray(parsed)) {
          parsed.forEach(parseSlice)
          return result
        }
      } catch {}
    }
    trimmed.split(/[|;\n]+/).map((p) => p.trim()).filter(Boolean).forEach(parseSlice)
  }
  return result
}

/**
 * Parses Line Graph series (point-to-point data lines with optional color fill under line).
 */
export function parseGraphLineSeries(raw: any): GraphLineSeriesItem[] {
  if (!raw) return []
  const result: GraphLineSeriesItem[] = []

  const extractPts = (ptsRaw: any): [number, number][] => {
    const out: [number, number][] = []
    if (Array.isArray(ptsRaw)) {
      for (const pt of ptsRaw) {
        if (Array.isArray(pt) && pt.length >= 2) {
          const x = Number(pt[0]); const y = Number(pt[1])
          if (!isNaN(x) && !isNaN(y)) out.push([x, y])
        } else if (pt && typeof pt === 'object' && 'x' in pt && 'y' in pt) {
          const x = Number(pt.x); const y = Number(pt.y)
          if (!isNaN(x) && !isNaN(y)) out.push([x, y])
        }
      }
    }
    return out
  }

  const parseSeries = (item: any) => {
    if (!item) return
    if (typeof item === 'string') {
      const trimmed = item.trim()
      if (trimmed.startsWith('{')) {
        try { parseSeries(JSON.parse(trimmed)); return } catch {}
      }
      return
    }
    if (Array.isArray(item)) {
      const pts = extractPts(item)
      if (pts.length >= 2) result.push({ points: pts })
      return
    }
    const rawSeriesPts = Array.isArray(item?.points) ? item.points : Array.isArray(item?.data) ? item.data : Array.isArray(item?.values) ? item.values : null
    if (typeof item === 'object' && rawSeriesPts) {
      const pts = extractPts(rawSeriesPts)
      if (pts.length >= 2) {
        result.push({
          points: pts,
          label: typeof item.label === 'string' ? item.label : undefined,
          color: typeof item.color === 'string' ? item.color : undefined,
          fillColor: typeof item.fillColor === 'string' ? item.fillColor : undefined,
          fillOpacity: typeof item.fillOpacity === 'number' ? item.fillOpacity : undefined,
          filled: Boolean(item.filled || item.fillColor),
          dashed: Boolean(item.dashed),
        })
      }
    }
  }

  if (Array.isArray(raw)) {
    if (raw.length >= 2 && Array.isArray(raw[0]) && typeof raw[0][0] === 'number') {
      parseSeries(raw)
    } else {
      raw.forEach(parseSeries)
    }
  } else if (typeof raw === 'string' && raw.trim().startsWith('[')) {
    try {
      const parsed = JSON.parse(raw.trim())
      if (Array.isArray(parsed)) parsed.forEach(parseSeries)
    } catch {}
  }
  return result
}

/**
 * Parses shaded area-under-curve / area-between-curves fill specs.
 */
export function parseGraphShadedRegions(raw: any): GraphShadedRegionItem[] {
  if (!raw) return []
  const result: GraphShadedRegionItem[] = []

  const parseOne = (r: any) => {
    if (!r) return
    if (typeof r === 'string') {
      const t = r.trim()
      if (t.startsWith('{')) {
        try { parseOne(JSON.parse(t)); return } catch {}
      }
      return
    }
    if (typeof r === 'object') {
      const formula = typeof r.formula === 'string' ? r.formula : (typeof r.fn === 'string' ? r.fn : undefined)
      const upperFormula = typeof r.upperFormula === 'string'
        ? r.upperFormula
        : (typeof r.upper === 'string' ? r.upper : formula)
      const lowerFormula = typeof r.lowerFormula === 'string'
        ? r.lowerFormula
        : (typeof r.lower === 'string' ? r.lower : undefined)
      if (!upperFormula) return
      let domain: [number, number] | undefined
      if (Array.isArray(r.domain) && r.domain.length >= 2) {
        const d0 = Number(r.domain[0]); const d1 = Number(r.domain[1])
        if (!isNaN(d0) && !isNaN(d1)) domain = [d0, d1]
      } else if (typeof r.domain === 'string') {
        const dm = r.domain.match(/\[\s*([\-\d\.]+)\s*,\s*([\-\d\.]+)\s*\]/)
        if (dm) {
          const d0 = parseFloat(dm[1]); const d1 = parseFloat(dm[2])
          if (!isNaN(d0) && !isNaN(d1)) domain = [d0, d1]
        }
      } else if (r.from !== undefined && r.to !== undefined) {
        const d0 = Number(r.from); const d1 = Number(r.to)
        if (!isNaN(d0) && !isNaN(d1)) domain = [d0, d1]
      } else if (r.xMin !== undefined && r.xMax !== undefined) {
        const d0 = Number(r.xMin); const d1 = Number(r.xMax)
        if (!isNaN(d0) && !isNaN(d1)) domain = [d0, d1]
      }
      result.push({
        formula,
        upperFormula,
        lowerFormula,
        domain,
        color: typeof r.color === 'string' ? r.color : undefined,
        fillColor: typeof r.fillColor === 'string' ? r.fillColor : undefined,
        fillOpacity: typeof r.fillOpacity === 'number' ? r.fillOpacity : undefined,
        label: typeof r.label === 'string' ? r.label : undefined,
      })
    }
  }

  if (Array.isArray(raw)) raw.forEach(parseOne)
  else if (typeof raw === 'string' && raw.trim().startsWith('[')) {
    try {
      const parsed = JSON.parse(raw.trim())
      if (Array.isArray(parsed)) parsed.forEach(parseOne)
    } catch {}
  } else if (typeof raw === 'object') {
    parseOne(raw)
  }
  return result
}

/**
 * Validates whether a graph payload has substantive mathematical purpose.
 * Rejects empty graphs, placeholder 'x' or 'linear' formulas with no segments or points,
 * or payloads with neither valid formulas nor segments.
 */
export function isValidGraphPayload(payload?: GraphPayload | null): boolean {
  if (!payload || typeof payload !== 'object') return false

  // 0. If pie chart slices, line series, or shaded regions are present, valid!
  if (parseGraphPies(payload.pies).length > 0) return true
  if (parseGraphLineSeries(payload.lineSeries).length > 0) return true
  if (parseGraphShadedRegions(payload.shadedRegions).length > 0) return true

  // 1. If bars are present, it's a valid bar graph / histogram
  const parsedBars = parseGraphBars(payload.bars)
  if (parsedBars.length > 0) return true

  // 2. If vectors are present, it's a valid physics vector plot
  const parsedVectors = parseGraphVectors(payload.vectors)
  if (parsedVectors.length > 0) return true

  // 3. If polygons are present, it's a valid coordinate geometry polygon plot
  const parsedPolygons = parseGraphPolygons(payload.polygons)
  if (parsedPolygons.length > 0) return true

  // 4. If circles are present, it's a valid circular figure plot
  const parsedCircles = parseGraphCircles(payload.circles)
  if (parsedCircles.length > 0) return true

  // 5. If custom coordinate texts are present, it's a valid annotated graph
  const parsedTexts = parseGraphTexts(payload.texts)
  if (parsedTexts.length > 0) return true

  // 6. If segments are present and non-empty with valid start/end coordinates, it's valid
  const parsedSegments = parseGraphSegments(payload.segments)
  if (parsedSegments.length > 0) {
    return true
  }

  // 5. Check points
  const parsedPoints = parseGraphPoints(payload.points)
  const hasPoints = parsedPoints.length > 0

  // 6. Collect all formulas
  const parsedFormulas = parseGraphFormulas(payload.formula, payload.formulas)
  const cleanFormulas = parsedFormulas.map((f) => f.formula.trim()).filter((f) => f.length > 0)

  // If no formulas and no segments and no points, reject
  if (cleanFormulas.length === 0 && !hasPoints) {
    return false
  }

  // Check if the only formula is a meaningless default line y = x or 'linear'
  const isMeaninglessLine = (f: string) => {
    const normalized = f.toLowerCase().replace(/\s+/g, '').replace(/^(?:y|f\(x\))=/, '')
    return normalized === 'x' || normalized === 'linear' || normalized === '+x' || normalized === '1*x' || normalized === 'y=x'
  }

  const allAreMeaningless = cleanFormulas.length > 0 && cleanFormulas.every(isMeaninglessLine)
  const hasFilledOrSlopeCurve = parsedFormulas.some((f) => f.filled) || Boolean(payload.slope && cleanFormulas.length > 0)

  // If the formulas are solely meaningless y = x lines AND there are no points, segments, fills, or slope teaching context, reject!
  if (allAreMeaningless && !hasPoints && !hasFilledOrSlopeCurve) {
    return false
  }

  // If there are points, even with a line through origin or no formula, it's a valid coordinate plot
  if (hasPoints) {
    return true
  }

  return cleanFormulas.length > 0
}

export function isLegitimateGraphTopic(
  topic: string,
  subject: string,
  payload?: GraphPayload
): boolean {
  const s = (subject || '').toLowerCase().trim();
  const t = (topic || '').toLowerCase().trim();

  // If the topic explicitly mentions graphs, plots, coordinates, bar graphs, histograms, vectors, or curves, it is ALWAYS allowed
  const explicitGraphPhrases = [
    'bar graph', 'bargraph', 'histogram', 'frequency polygon', 'ogive', 'pie chart',
    'line graph', 'shaded region', 'area under curve',
    'coordinate geometry', 'cartesian', 'plot', 'graph', 'curve', 'v-t', 's-t', 'a-t',
    'p-v diagram', 'rate of reaction', 'ohm\'s law', 'vector addition', 'vector diagram',
    'scatter', 'data handling', 'statistics'
  ];
  if (explicitGraphPhrases.some((phrase) => t.includes(phrase))) {
    return true;
  }

  // 1. Non-STEM subjects (Languages, Humanities) are unconditionally barred from graphing
  const nonStemSubjects = [
    'hist', 'civic', 'geog', 'politi',
    'social', 'eng', 'lit', 'lang', 'hindi', 'french', 'german'
  ];
  if (nonStemSubjects.some((sub) => s.includes(sub))) {
    return false;
  }

  const isMathSubject = s.includes('math') || s.includes('algebra') || s.includes('calculus') || s.includes('geometry') || s.includes('stat') || s.includes('arithmetic');
  const isPhysicsSubject = s.includes('physic') || s.includes('science') || s.includes('mechanic');
  const isChemistryPhysical = s.includes('chem') && (
    t.includes('graph') || t.includes('curve') || t.includes('rate') || t.includes('kinetics') ||
    t.includes('titrat') || t.includes('phase') || t.includes('temperature') || t.includes('boyle') || t.includes('charles') ||
    Boolean(payload && isValidGraphPayload(payload))
  );
  const isBioDataChart = s.includes('bio') && Boolean(
    payload && (
      parseGraphBars(payload.bars).length > 0 ||
      parseGraphPies(payload.pies).length > 0 ||
      parseGraphLineSeries(payload.lineSeries).length > 0 ||
      parseGraphShadedRegions(payload.shadedRegions).length > 0 ||
      (/\b(?:rate|growth|activity|population|distribution|concentration|enzyme|photosynthesis|transpiration)\b/i.test(t) && isValidGraphPayload(payload))
    )
  );

  if (!isMathSubject && !isPhysicsSubject && !isChemistryPhysical && !isBioDataChart) {
    return false;
  }

  // If Mathematics has an explicit valid geometric/quantitative payload, allow even if word-problem wording mentions everyday objects like "wall" or "cell tower"
  if (isMathSubject && payload && isValidGraphPayload(payload)) {
    return true;
  }

  // 2. Disallow topics containing purely non-mathematical, biological, or chemical keywords that have NO graphical component
  const strictlyNonMathKeywords = [
    'cell', 'wall', 'tissue', 'histolog', 'organ', 'plant', 'animal',
    'cellulose', 'pectin', 'lignin', 'photosynth', 'digest', 'xylem',
    'phloem', 'parenchyma', 'collenchyma', 'sclerenchyma', 'epithel',
    'covalent', 'ionic', 'bonding', 'periodic table',
    'valency', 'respiration', 'circulat', 'neuron', 'nephron', 'dna', 'rna',
    'chromosome', 'mitosis', 'meiosis', 'endocrine', 'hormone',
    'ecosystem', 'trophic'
  ];
  if (!isMathSubject && strictlyNonMathKeywords.some((kw) => t.includes(kw)) && !t.includes('graph') && !t.includes('plot') && !t.includes('curve') && !t.includes('rate')) {
    return false;
  }

  // 3. If a valid quantitative/Cartesian graph payload was supplied (circles, polygons, segments, vectors, points, formulas, bars) in Maths/Physics/quant-Chem, allow it
  if (payload && isValidGraphPayload(payload)) {
    return true;
  }

  // 4. In Mathematics, coordinate/analytic geometry topics (circles passing through points, radius/diameter, vertices, distance, midpoint, etc.) are valid graph topics
  if (isMathSubject) {
    const mathAnalyticCues = [
      'passing through', 'two points', 'three points', 'radius', 'diameter', 'distance',
      'midpoint', 'collinear', 'chord', 'tangent', 'secant', 'locus', 'conic',
      'parabola', 'ellipse', 'hyperbola', 'slope', 'segment', 'vertex', 'vertices',
      'circumcentre', 'circumcenter', 'centroid', 'orthocentre', 'orthocenter', 'incenter'
    ];
    if (mathAnalyticCues.some((cue) => t.includes(cue))) {
      return true;
    }
  }

  // 5. Purely non-coordinate physical apparatus/optics/circuit keywords without a valid plotted payload belong to SVG/search diagrams
  const geometricDiagramKeywords = [
    'triangle', 'circle', 'cylinder', 'cone', 'sphere', 'cube',
    'cuboid', 'angle', 'ray', 'optics', 'lens', 'mirror',
    'circuit', 'resistor', 'apparatus'
  ];
  if (geometricDiagramKeywords.some((kw) => t.includes(kw)) && !t.includes('coordinate') && !t.includes('graph') && !t.includes('plot') && !t.includes('cartesian')) {
    return false;
  }

  // Allow dynamic graph calls for both Mathematics and Physics topics without rigid keyword allowlists
  return true;
}

/**
 * Converts curriculum JSON `mafs_graph_config` objects into a `GraphPayload`
 * for `MafsGraphCanvas` (supports lines->segments, curves->formulas, points, circles, polygons, vectors, bars).
 */
export function buildGraphPayloadFromMafsConfig(
  cfg: any,
  title?: string,
  callout?: string
): GraphPayload | null {
  if (!cfg || typeof cfg !== 'object') return null

  const domain: [number, number] | undefined =
    Array.isArray(cfg.x_range) && cfg.x_range.length >= 2
      ? [Number(cfg.x_range[0]), Number(cfg.x_range[1])]
      : Array.isArray(cfg.domain) && cfg.domain.length >= 2
      ? [Number(cfg.domain[0]), Number(cfg.domain[1])]
      : undefined

  const range: [number, number] | undefined =
    Array.isArray(cfg.y_range) && cfg.y_range.length >= 2
      ? [Number(cfg.y_range[0]), Number(cfg.y_range[1])]
      : Array.isArray(cfg.range) && cfg.range.length >= 2
      ? [Number(cfg.range[0]), Number(cfg.range[1])]
      : undefined

  const segments: GraphSegmentItem[] = Array.isArray(cfg.lines)
    ? cfg.lines
        .filter((l: any) => l && l.x1 !== undefined && l.y1 !== undefined && l.x2 !== undefined && l.y2 !== undefined)
        .map((l: any) => ({
          start: [Number(l.x1), Number(l.y1)] as [number, number],
          end: [Number(l.x2), Number(l.y2)] as [number, number],
          label: typeof l.label === 'string' ? l.label : undefined,
          color: typeof l.color === 'string' ? l.color : undefined,
          dashed: Boolean(l.dashed),
        }))
    : Array.isArray(cfg.segments)
    ? cfg.segments
    : []

  const formulas: GraphFormulaItem[] = Array.isArray(cfg.curves)
    ? cfg.curves
        .filter((c: any) => c && (typeof c.fn === 'string' || typeof c.formula === 'string'))
        .map((c: any) => ({
          formula: String(c.fn || c.formula),
          color: typeof c.color === 'string' ? c.color : undefined,
          label: typeof c.label === 'string' ? c.label : undefined,
          filled: Boolean(c.filled || c.fillColor),
          fillColor: typeof c.fillColor === 'string' ? c.fillColor : undefined,
          fillOpacity: typeof c.fillOpacity === 'number' ? c.fillOpacity : undefined,
          domain: Array.isArray(c.domain) && c.domain.length >= 2 ? [Number(c.domain[0]), Number(c.domain[1])] : undefined,
        }))
    : Array.isArray(cfg.formulas)
    ? cfg.formulas
    : []

  const payload: GraphPayload = {
    ...(typeof cfg.formula === 'string' ? { formula: cfg.formula } : {}),
    ...(formulas.length > 0 ? { formulas } : {}),
    ...(segments.length > 0 ? { segments } : {}),
    ...(cfg.points ? { points: cfg.points } : {}),
    ...(cfg.circles ? { circles: cfg.circles } : {}),
    ...(cfg.polygons ? { polygons: cfg.polygons } : {}),
    ...(cfg.vectors ? { vectors: cfg.vectors } : {}),
    ...(cfg.bars ? { bars: cfg.bars } : {}),
    ...(cfg.texts ? { texts: cfg.texts } : {}),
    ...(cfg.pies ? { pies: cfg.pies } : {}),
    ...(cfg.lineSeries ? { lineSeries: cfg.lineSeries } : {}),
    ...(cfg.shadedRegions ? { shadedRegions: cfg.shadedRegions } : {}),
    ...(domain ? { domain } : {}),
    ...(range ? { range } : {}),
    title: title || cfg.title || 'Coordinate Visualization',
    callout: callout || cfg.callout || '',
  }

  return isValidGraphPayload(payload) ? payload : null
}

/**
 * Automatically extracts Cartesian coordinate points and connecting segments/polygons from a
 * question or numerical problem text so Maths/Physics coordinate graphs appear without manual prompting.
 */
export function extractAutoGraphFromProblemText(
  rawText: string,
  subject = 'Mathematics'
): GraphPayload | null {
  const text = (rawText || '').trim()
  if (!text) return null

  const seen = new Set<string>()
  const pts: GraphPointItem[] = []
  const pointRx = /(?:([A-Z](?:['₀-₉])?)\s*)?\(\s*(-?\d+(?:\.\d+)?)\s*,\s*(-?\d+(?:\.\d+)?)\s*\)/g
  let m: RegExpExecArray | null
  while ((m = pointRx.exec(text)) !== null) {
    const label = m[1] ? m[1].trim() : ''
    const x = Number(m[2])
    const y = Number(m[3])
    if (!Number.isFinite(x) || !Number.isFinite(y)) continue
    // Ignore obvious year/date/percentage false positives if huge
    if (Math.abs(x) > 500 || Math.abs(y) > 500) continue
    const key = `${Math.round(x * 1000)}:${Math.round(y * 1000)}`
    if (seen.has(key)) continue
    seen.add(key)
    pts.push({
      x,
      y,
      label: label || `P${pts.length + 1}`,
      color: ['#DC2626', '#2563EB', '#059669', '#D97706'][pts.length % 4],
    })
  }

  if (/\borigin\b/i.test(text) && !seen.has('0:0')) {
    seen.add('0:0')
    pts.push({ x: 0, y: 0, label: 'O', color: '#059669' })
  }

  if (pts.length < 2) return null

  const lower = text.toLowerCase()
  const wantsClosedFigure =
    pts.length >= 3 &&
    /\b(?:triangle|quadrilateral|rectangle|square|parallelogram|rhombus|trapezium|polygon|vertices|join|connect|sides|right-angled|equilateral|isosceles|perimeter|area)\b/i.test(
      lower
    )
  const wantsSegment =
    pts.length === 2 &&
    /\b(?:distance|segment|midpoint|join|connect|line|collinear|slope|length)\b/i.test(lower)

  const segments: GraphSegmentItem[] = []
  const segColors = ['#0EA5E9', '#E11D48', '#16A34A', '#D97706']
  if (wantsClosedFigure) {
    for (let i = 0; i < pts.length; i++) {
      const a = pts[i]
      const b = pts[(i + 1) % pts.length]
      const segLabel =
        a.label && b.label && a.label.length <= 2 && b.label.length <= 2
          ? `${a.label}${b.label}`
          : undefined
      segments.push({
        start: [a.x, a.y],
        end: [b.x, b.y],
        label: segLabel,
        color: segColors[i % segColors.length],
      })
    }
  } else if (wantsSegment) {
    const a = pts[0]
    const b = pts[1]
    segments.push({
      start: [a.x, a.y],
      end: [b.x, b.y],
      label: a.label && b.label && a.label.length <= 2 && b.label.length <= 2 ? `${a.label}${b.label}` : undefined,
      color: '#2563EB',
    })
  }

  const titleMatch = text.replace(/^(?:Practice Question|Textbook[^:]*):\s*/i, '').trim()
  const shortTitle = titleMatch.length > 52 ? `${titleMatch.slice(0, 49)}...` : titleMatch
  const payload: GraphPayload = {
    points: pts,
    ...(segments.length > 0 ? { segments } : {}),
    title: shortTitle || 'Coordinate Geometry Plot',
  }

  if (!isValidGraphPayload(payload)) return null
  if (!isLegitimateGraphTopic(shortTitle || 'coordinate plot', subject, payload)) return null
  return payload
}
