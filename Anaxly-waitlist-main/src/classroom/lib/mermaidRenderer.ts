/**
 * Client-only Mermaid.js v11 pure-SVG diagram renderer & legacy flowchart adapter.
 * Ensures htmlLabels=false and useMaxWidth=false + pixel width/height normalization
 * so Excalidraw and HTML canvas rasterization never break on <foreignObject> or width="100%".
 */

const MERMAID_HEADER_RE =
  /^(?:flowchart|graph|sequenceDiagram|classDiagram|stateDiagram(?:-v2)?|erDiagram|journey|gantt|pie|quadrantChart|requirementDiagram|gitGraph|mindmap|timeline|sankey-beta|block-beta|xychart-beta|architecture-beta|packet-beta|kanban)\b/i

let mermaidInitialized = false

export function quoteMermaidLabel(label: string): string {
  const clean = String(label || '')
    .replace(/\r?\n+/g, ' ')
    .replace(/"/g, "'")
    .replace(/[<>]/g, (ch) => (ch === '<' ? '‹' : '›'))
    .replace(/\s+/g, ' ')
    .trim()
  return `"${clean || 'Step'}"`
}

export function isMermaidSyntax(input: string): boolean {
  if (!input || !input.trim()) return false
  const lines = input
    .trim()
    .replace(/^```(?:mermaid)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('%%'))
  if (lines.length === 0) return false
  return MERMAID_HEADER_RE.test(lines[0])
}

export function detectMermaidDiagramKind(code: string): string {
  const lines = code
    .trim()
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter((l) => l && !l.startsWith('%%'))
  const first = (lines[0] || 'flowchart').split(/\s+/)[0]
  return first || 'flowchart'
}

/**
 * Converts either native Mermaid syntax or legacy whiteboard pipe/arrow syntax
 * ("Root -> A | B; A -> C" / "cycle: A -> B -> A") into valid Mermaid v11 syntax.
 */
export function normalizeToMermaidSyntax(raw: string): { code: string; diagramKind: string } {
  let stripped = String(raw || '')
    .trim()
    .replace(/^```(?:mermaid)?\s*/i, '')
    .replace(/\s*```$/i, '')
    .replace(/\\n/g, '\n')
    .trim()

  if (!stripped) {
    return { code: 'flowchart TD\n  n0["Concept Overview"]', diagramKind: 'flowchart' }
  }

  if (isMermaidSyntax(stripped)) {
    // Heal any mangled Unicode arrows or missing newline after flowchart/graph direction
    stripped = stripped
      .replace(/-+\s*→\s*/g, '--> ')
      .replace(/=\s*→\s*/g, '==> ')
      .replace(/-\.\s*→\s*/g, '-.-> ')
      .replace(/^((?:flowchart|graph)\s+(?:TD|TB|BT|RL|LR))[ \t]+(?=\S)/im, '$1\n  ')
    return { code: stripped, diagramKind: detectMermaidDiagramKind(stripped) }
  }

  const isCycle =
    stripped.toLowerCase().startsWith('cycle:') ||
    stripped.toLowerCase().includes('[cycle]')
  const cleanText = stripped
    .replace(/^cycle:\s*/i, '')
    .replace(/\[cycle\]/gi, '')
    .trim()

  const statements = cleanText
    .split(/;|\n/)
    .map((s) => s.trim())
    .filter(Boolean)

  const nodeIds = new Map<string, string>()
  const lines: string[] = ['flowchart TD']
  const declared = new Set<string>()
  let counter = 0
  let firstNodeId: string | null = null
  let lastNodeId: string | null = null
  let hasBackEdge = false

  const getOrCreateId = (rawLabel: string): string => {
    const label = rawLabel.trim()
    const key = label.toLowerCase()
    const existing = nodeIds.get(key)
    if (existing) return existing
    const id = `n${counter++}`
    nodeIds.set(key, id)
    if (!firstNodeId) firstNodeId = id
    return id
  }

  const declareNode = (id: string, label: string) => {
    if (declared.has(id)) return
    declared.add(id)
    lines.push(`  ${id}[${quoteMermaidLabel(label)}]`)
  }

  for (const stmt of statements) {
    const parts = stmt
      .split(/\s*(?:-->|->|=>|→|⇒)\s*/)
      .map((s) => s.trim())
      .filter(Boolean)

    if (parts.length === 1) {
      const id = getOrCreateId(parts[0])
      declareNode(id, parts[0])
      lastNodeId = id
      continue
    }

    for (let i = 0; i < parts.length - 1; i++) {
      const parents = parts[i].split('|').map((p) => p.trim()).filter(Boolean)
      const children = parts[i + 1].split('|').map((c) => c.trim()).filter(Boolean)

      for (const pLabel of parents) {
        const pId = getOrCreateId(pLabel)
        declareNode(pId, pLabel)
        for (const cLabel of children) {
          const cId = getOrCreateId(cLabel)
          declareNode(cId, cLabel)
          if (cId === firstNodeId && i > 0) hasBackEdge = true
          lines.push(`  ${pId} --> ${cId}`)
          lastNodeId = cId
        }
      }
    }
  }

  if (isCycle && firstNodeId && lastNodeId && firstNodeId !== lastNodeId && !hasBackEdge) {
    lines.push(`  ${lastNodeId} -. "repeats cycle" .-> ${firstNodeId}`)
  }

  // Ultra-long single chain (>= 7 nodes): keep clean TD layout with distinct start/end styling
  if (firstNodeId && declared.size >= 2) {
    lines.push(`  style ${firstNodeId} fill:#1F3852,color:#FFFFFF,stroke:#1F3852,stroke-width:2px`)
  }
  if (lastNodeId && lastNodeId !== firstNodeId) {
    lines.push(`  style ${lastNodeId} fill:#EDF5F0,color:#0F172A,stroke:#2E6347,stroke-width:2px`)
  }

  return { code: lines.join('\n'), diagramKind: 'flowchart' }
}

export interface StudioFlowNode {
  id: string
  label: string
  detail?: string
  role?: string
}

export interface StudioFlowEdge {
  from: string
  to: string
  label?: string
}

/**
 * Converts structured chapter flowchart nodes/edges into styled Mermaid v11 flowchart syntax
 * with zero label truncation, supporting progressive reveal by passing visibleCount.
 */
export function nodesEdgesToMermaid(
  nodes: StudioFlowNode[],
  edges: StudioFlowEdge[],
  visibleCount?: number
): string {
  const limit = typeof visibleCount === 'number' ? Math.max(1, visibleCount) : nodes.length
  const activeNodes = nodes.slice(0, limit)
  const activeIds = new Set(activeNodes.map((n) => n.id))

  const sanitizeId = (id: string, fallbackIdx: number) =>
    String(id || `node_${fallbackIdx}`).replace(/[^a-zA-Z0-9_]/g, '_') || `node_${fallbackIdx}`

  const idMap = new Map<string, string>()
  const lines: string[] = [
    'flowchart TD',
    '  classDef focal fill:#1F3852,color:#FFFFFF,stroke:#1F3852,stroke-width:2px;',
    '  classDef outcome fill:#EDF5F0,color:#0F172A,stroke:#2E6347,stroke-width:2px;',
    '  classDef standard fill:#FFFFFF,color:#0F172A,stroke:#CBD5E1,stroke-width:1.5px;',
  ]

  activeNodes.forEach((n, idx) => {
    const safeId = sanitizeId(n.id, idx)
    idMap.set(n.id, safeId)
    const fullText = n.detail ? `${n.label} — ${n.detail}` : n.label
    const cls = n.role === 'focal' ? 'focal' : n.role === 'outcome' ? 'outcome' : 'standard'
    lines.push(`  ${safeId}[${quoteMermaidLabel(fullText)}]:::${cls}`)
  })

  for (const e of edges) {
    if (!activeIds.has(e.from) || !activeIds.has(e.to)) continue
    const fromId = idMap.get(e.from)
    const toId = idMap.get(e.to)
    if (!fromId || !toId) continue
    if (e.label?.trim()) {
      lines.push(`  ${fromId} -->|${quoteMermaidLabel(e.label)}| ${toId}`)
    } else {
      lines.push(`  ${fromId} --> ${toId}`)
    }
  }

  return lines.join('\n')
}

/**
 * Normalizes Mermaid SVG dimensions so Excalidraw & HTML5 Canvas rasterization
 * receive concrete numeric width/height instead of width="100%".
 */
export function normalizeMermaidSvgDimensions(svgMarkup: string): {
  svg: string
  width: number
  height: number
} {
  let width = 640
  let height = 360

  const vbMatch = svgMarkup.match(/viewBox\s*=\s*["']([^"']+)["']/i)
  if (vbMatch) {
    const parts = vbMatch[1].trim().split(/[\s,]+/).map(Number)
    if (parts.length === 4 && Number.isFinite(parts[2]) && Number.isFinite(parts[3]) && parts[2] > 0 && parts[3] > 0) {
      width = Math.max(240, Math.round(parts[2]))
      height = Math.max(120, Math.round(parts[3]))
    }
  }

  let normalized = svgMarkup
    .replace(/\sstyle\s*=\s*["'][^"']*max-width[^"']*["']/gi, (m) =>
      m.replace(/max-width\s*:\s*[^;"']+;?/gi, '')
    )

  if (/\bwidth\s*=\s*["'][^"']*["']/i.test(normalized)) {
    normalized = normalized.replace(/(<svg\b[^>]*?)\bwidth\s*=\s*["'][^"']*["']/i, `$1width="${width}"`)
  } else {
    normalized = normalized.replace(/<svg\b/i, `<svg width="${width}"`)
  }

  if (/\bheight\s*=\s*["'][^"']*["']/i.test(normalized)) {
    normalized = normalized.replace(/(<svg\b[^>]*?)\bheight\s*=\s*["'][^"']*["']/i, `$1height="${height}"`)
  } else {
    normalized = normalized.replace(/<svg\b/i, `<svg height="${height}"`)
  }

  if (!/\bxmlns\s*=/i.test(normalized)) {
    normalized = normalized.replace(/<svg\b/i, '<svg xmlns="http://www.w3.org/2000/svg"')
  }

  return { svg: normalized, width, height }
}

/**
 * Renders any Mermaid diagram (flowchart, ER, mindmap, timeline, sequence, state, sankey, quadrant, etc.)
 * strictly client-side into pure SVG (<text>, zero <foreignObject>).
 */
export async function renderMermaidToSvg(rawInput: string): Promise<{
  svg: string
  width: number
  height: number
  diagramKind: string
  code: string
}> {
  if (typeof window === 'undefined') {
    throw new Error('renderMermaidToSvg can only execute in the browser')
  }

  const { code, diagramKind } = normalizeToMermaidSyntax(rawInput)
  const mermaidModule = await import('mermaid')
  const mermaid = mermaidModule.default || mermaidModule

  if (!mermaidInitialized) {
    mermaid.initialize({
      startOnLoad: false,
      securityLevel: 'strict',
      htmlLabels: false,
      theme: 'base',
      themeVariables: {
        background: '#ffffff',
        primaryColor: '#edf5f0',
        primaryTextColor: '#0f172a',
        primaryBorderColor: '#1f3852',
        lineColor: '#1f3852',
        secondaryColor: '#f4f9f6',
        tertiaryColor: '#eef4ff',
        fontFamily: 'Inter, system-ui, -apple-system, sans-serif',
        fontSize: '14px',
      },
      flowchart: {
        useMaxWidth: false,
        curve: 'basis',
        padding: 14,
        nodeSpacing: 36,
        rankSpacing: 44,
      },
      sequence: { useMaxWidth: false },
      er: { useMaxWidth: false },
      mindmap: { useMaxWidth: false },
      timeline: { useMaxWidth: false },
      state: { useMaxWidth: false },
    })
    mermaidInitialized = true
  }

  const renderId = `mmd_${Date.now()}_${Math.random().toString(36).slice(2, 8)}`
  const { svg: rawSvg } = await mermaid.render(renderId, code)
  const { svg, width, height } = normalizeMermaidSvgDimensions(rawSvg)
  return { svg, width, height, diagramKind, code }
}
