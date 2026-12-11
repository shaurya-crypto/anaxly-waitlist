'use client'

import React, { useState, useEffect, useRef, useImperativeHandle, forwardRef, useCallback, lazy, Suspense } from 'react'
import { getDemoMediaProxyUrl, postDemoMedia } from '../../../lib/demoMediaApi'
import '@excalidraw/excalidraw/index.css'
import './whiteboard.css'
import {
  Plus,
  Trash2,
  X,
  ZoomIn,
  ZoomOut,
  Maximize2,
  Loader2,
} from 'lucide-react'
import { evaluateMathExpression } from '@/lib/mathEvaluator'
import { isLegitimateGraphTopic, isValidGraphPayload } from '@/lib/graphGating'
import { BOARD_FONT_FAMILY, getRightDockedBounds, computeImagePlacement } from './boardLayout'
import { renderMermaidToSvg } from '@/lib/mermaidRenderer'

// Configure Excalidraw to serve local font subsets from public/excalidraw-assets/
// so full Unicode math/handwriting subsets load deterministically without CDN latency or missing glyphs.
if (typeof window !== 'undefined' && !(window as any).EXCALIDRAW_ASSET_PATH) {
  ;(window as any).EXCALIDRAW_ASSET_PATH = '/excalidraw-assets/'
}

// Keep the same handwritten Excalifont for prose and equations. The previous
// math-glyph switch selected Liberation Sans, which made whole solution lines
// look like regular typed text instead of matching the board.
const getBoardFontFamily = (_text?: string): number => BOARD_FONT_FAMILY

function buildGraphPayloadFromDirective(raw: string): Record<string, any> | null {
  const q = (raw || '').trim()
  if (!q) return null
  const lower = q.toLowerCase()
  const payload: Record<string, any> = { title: q }

  if (q.includes('|')) {
    const parts = q.split('|').map((s) => s.trim())
    for (const part of parts) {
      const l = part.toLowerCase()
      if (l.startsWith('formula=')) payload.formula = part.slice(8).trim()
      else if (l.startsWith('title=')) payload.title = part.slice(6).trim()
      else if (l.startsWith('callout=')) payload.callout = part.slice(8).trim()
      else if (l.startsWith('points=')) payload.points = part.slice(7).trim()
      else if (l.startsWith('domain=')) {
        const m = part.match(/\[\s*([\-\d\.]+)\s*,\s*([\-\d\.]+)\s*\]/)
        if (m) payload.domain = [parseFloat(m[1]), parseFloat(m[2])]
      } else if (l.startsWith('range=')) {
        const m = part.match(/\[\s*([\-\d\.]+)\s*,\s*([\-\d\.]+)\s*\]/)
        if (m) payload.range = [parseFloat(m[1]), parseFloat(m[2])]
      }
    }
  }

  // Smart coordinate extraction for prompts like "Pythagorean Triplet: P(-5, 12) at Distance 13 from Origin"
  const coordMatches = Array.from(q.matchAll(/([A-Z]?)\s*\(\s*([\-\d\.]+)\s*,\s*([\-\d\.]+)\s*\)/g))
  if (coordMatches.length > 0 && !payload.points) {
    const pts = coordMatches.map((m, idx) => ({
      x: parseFloat(m[2]),
      y: parseFloat(m[3]),
      label: m[1] || (idx === 0 ? 'A' : 'B'),
    }))
    const hasOriginMention = /\borigin\b/i.test(lower)
    const hasOriginPt = pts.some((p) => p.x === 0 && p.y === 0)
    if (hasOriginMention && !hasOriginPt) {
      pts.unshift({ x: 0, y: 0, label: 'O' })
    }
    payload.points = pts
    if (pts.length === 2 && !payload.segments) {
      const [p1, p2] = pts
      payload.segments = [
        { start: [p1.x, p1.y], end: [p2.x, p2.y], label: `d = ${Math.round(Math.hypot(p2.x - p1.x, p2.y - p1.y) * 100) / 100}`, color: '#DC2626' },
        { start: [p1.x, p1.y], end: [p2.x, p1.y], label: `Δx = ${Math.abs(p2.x - p1.x)}`, color: '#2563EB', dashed: true },
        { start: [p2.x, p1.y], end: [p2.x, p2.y], label: `Δy = ${Math.abs(p2.y - p1.y)}`, color: '#16A34A', dashed: true },
      ]
    }
  }

  if (payload.formula || payload.points || payload.segments) {
    return payload
  }
  return null
}

// Module-level cached Excalidraw import to eliminate dynamic import overhead
let cachedExcalidrawModule: typeof import('@excalidraw/excalidraw') | null = null
async function getExcalidrawModule(): Promise<typeof import('@excalidraw/excalidraw')> {
  if (!cachedExcalidrawModule) {
    cachedExcalidrawModule = await import('@excalidraw/excalidraw')
  }
  return cachedExcalidrawModule
}

// Dynamically import Excalidraw (client-only)
const Excalidraw = lazy(
  async () => ({ default: (await getExcalidrawModule()).Excalidraw }),
)

export interface GreenChalkboardRef {
  highlightText: (text: string, color?: string) => Promise<boolean>
  drawText: (text: string, x?: number, y?: number, color?: string) => Promise<{ status: string }> | void
  drawTitle: (title: string, color?: string) => Promise<any> | void
  drawStep: (stepText: string, color?: string) => Promise<{ status: string }> | void
  drawNote: (noteText: string, color?: string) => Promise<{ status: string }> | void
  drawQuestion: (questionText: string, color?: string) => Promise<{ status: string }> | void
  drawHighlightBox: (text: string, color?: string) => Promise<{ status: string }> | void
  drawFlowchart: (flowText: string, color?: string) => Promise<any> | void
  drawRoughWork: (workText: string, color?: string) => Promise<any> | void
  clearRough: () => void
  clearBoard: () => void
  resetBoard?: () => void
  setChalkColor: (colorNameOrHex: string) => void
  setBoardColor: (theme: 'green' | 'blackboard' | 'slate' | 'white') => void
  drawSvgDiagram: (title: string, svgMarkup: string, caption?: string, forceUpdate?: boolean) => void
  drawImage?: (urlOrDataUrl: string, title?: string, caption?: string) => void
  drawDiagramSkeleton?: (title: string) => void
  clearDiagramSkeleton?: (title?: string) => void
  drawGraph: (type?: string) => void
  drawNumericalSolution?: (solution: {
    problem?: string
    given?: string
    formula?: string
    substitution?: string
    calculation?: string
    answer: string
    unit?: string
    exerciseNumber?: string
    questionNumber?: string
    rough?: string
  }) => Promise<{ status: string }> | void
  stopWritingQueue?: () => void
  drawVideoCard?: (title: string, description?: string, url?: string, mimeType?: string) => void
  drawTable?: (tableStr: string) => Promise<any> | void
  drawGeometry?: (geomStr: string) => Promise<any> | void
  drawShape?: (shapeDef: any) => Promise<any> | void
  drawStudentAnswer?: (answerText: string, isCorrect?: boolean, color?: string) => void
  drawAnswerVerdict?: (verdictText: string, isCorrect?: boolean, color?: string) => void
  drawExamQuestion?: (questionText: string, modelAnswer?: string, marks?: string, color?: string) => Promise<{ status: string }> | void
  addNewPage?: () => void
  goToPage: (pageIndex: number, title?: string) => void
  clearNotes: () => void
  rewriteNotes: (newNotes: string) => Promise<void>
  getBoardSummary: () => { notesText: string; roughText: string; fullSummary: string }
  getCompactBoardContext?: (pageIndex?: number) => string
  setPendingQuestionLock?: (locked: boolean, questionText?: string) => void
  handleAiDirective: (directive: string, transcriptId?: string) => void
  getActiveQuestion?: () => { text: string; y: number; height: number; pageIndex: number } | null
  getNextY?: () => number
  getCurrentPageIndex?: () => number
  restoreBoardState?: (pages: WhiteboardPage[], files?: Record<string, any>) => void
  isReady?: () => boolean
}

interface WhiteboardPage {
  id: number
  elements: any[]
  nextY: number
  roughY: number
}


export interface ActiveTypingItem {
  id: string
  actionLabel: string
  /** Exact lines that will be committed to the board, so the overlay never re-flows on hand-off */
  lines: string[]
  visibleChars: number
  totalChars: number
  canvasX: number
  canvasY: number
  /** Horizontal offset of the text relative to canvasX (e.g. after a bullet dot) */
  textOffsetX: number
  fontSize: number
  color: string
  bulletType?: 'dot' | 'step' | 'title' | 'box' | 'question' | 'none'
  bulletColor?: string
}

export interface WritingPositionInfo {
  nextY: number
  pageIndex: number
  lastAction?: string
  lastText?: string
  activeQuestion?: { text: string; y: number; height: number; pageIndex: number } | null
  scrollY?: number
}

interface GreenChalkboardProps {
  moduleId?: string
  moduleTitle: string
  classLevel?: string
  subject?: string
  keyConcepts?: string[]
  activeConceptIndex?: number
  onPageChange?: (pageIndex: number) => void
  onNoteRecorded?: (note: string) => void
  onConceptFocus?: (concept: string) => void
  onConceptDone?: (concept: string) => void
  onConceptGoto?: (target: number | string) => void
  onBoardContentChange?: (summary: { notesText: string; roughText: string; fullSummary: string }) => void
  onModuleComplete?: (summary?: string) => void
  onConfirmEndChapter?: (question: string) => void
  onStartQuiz?: () => void
  onOpenGraphRequest?: (payload: any) => void
  onWritingPositionChange?: (pos: WritingPositionInfo) => void
}

import {
  INK_PRIMARY,
  INK_SECONDARY,
  INK_MUTED,
  INK_BOTANICAL,
  INK_CORAL,
  INK_CORAL_SOFT,
  INK_BLUE,
  INK_AMBER,
  INK_PURPLE,
  INK_ROSE,
  INK_CYAN,
  INK_EMERALD,
  BORDER_SUBTLE,
  CANVAS_BG,
  resolveChalkColor,
} from './chalkboardColor'
export {
  INK_PRIMARY,
  INK_SECONDARY,
  INK_MUTED,
  INK_BOTANICAL,
  INK_CORAL,
  INK_CORAL_SOFT,
  INK_BLUE,
  INK_AMBER,
  INK_PURPLE,
  INK_ROSE,
  INK_CYAN,
  INK_EMERALD,
  BORDER_SUBTLE,
  CANVAS_BG,
  resolveChalkColor,
}

import {
  normalizeTitle,
  isRedundantConceptOrMasteredText,
} from './chalkboardFilter'
export { normalizeTitle, isRedundantConceptOrMasteredText }

import { wrapText, wrapTextToWidth, measureBoardText, cleanChalkboardTypography, formatChalkboardSteps } from './textWrapper'
import { extractBracketDirectives } from './chalkboardTypography'
export { wrapText, cleanChalkboardTypography, formatChalkboardSteps }

function normalizeBoardElementFonts(elements: any[]): any[] {
  if (!Array.isArray(elements)) return []
  return elements.map((el) => {
    if (!el || el.type !== 'text' || el.fontFamily === BOARD_FONT_FAMILY) return el
    return {
      ...el,
      fontFamily: BOARD_FONT_FAMILY,
      version: (el.version || 1) + 1,
      versionNonce: Math.floor(Math.random() * 2 ** 31),
      updated: Date.now(),
    }
  })
}

function extractConciseTitleHeading(rawTitle: string): string {
  const cleaned = String(rawTitle || '').replace(/\s+/g, ' ').trim()
  if (!cleaned) return ''
  const colonIdx = cleaned.indexOf(':')
  if (colonIdx > 2) {
    const before = cleaned.slice(0, colonIdx).trim()
    const after = cleaned.slice(colonIdx + 1).trim()
    const isStructuralPrefix = /^(?:concept|case|step|part|exercise|ex|example|theorem|activity|q)\s*[\d\.]*$/i.test(before)
    if (!isStructuralPrefix && (cleaned.length > 48 || after.length > 35)) {
      return before
    }
  }
  return cleaned
}

import {
  sanitizeBase64DataUrl,
  isValidBase64DataUrl,
  svgToBase64DataUrl,
  validateSvgForExcalidraw,
  createFallbackImageSvg,
} from './chalkboardMediaUtils'
export {
  sanitizeBase64DataUrl,
  isValidBase64DataUrl,
  svgToBase64DataUrl,
  validateSvgForExcalidraw,
  createFallbackImageSvg,
}

const EXCALIDRAW_INITIAL_DATA = {
  appState: {
    viewBackgroundColor: 'transparent',
    currentItemStrokeColor: INK_PRIMARY,
    currentItemFontFamily: BOARD_FONT_FAMILY,
    currentItemRoughness: 0,
    zenModeEnabled: false,
    viewModeEnabled: true,
    gridModeEnabled: true,
    gridSize: 20,
    zoom: { value: 0.7 as any },
  },
}

const EXCALIDRAW_UI_OPTIONS = {
  canvasActions: {
    changeViewBackgroundColor: false,
    clearCanvas: false,
    loadScene: false,
    saveToActiveFile: false,
    toggleTheme: false,
    saveAsImage: false,
  },
  tools: {
    image: false,
  },
  welcomeScreen: false,
}

/**
 * Safely saves whiteboard data to localStorage with automatic LRU pruning of stale module data
 * to completely eliminate QuotaExceededError in the browser.
 */
function safeSaveWhiteboardStorage(key: string, data: any, isFilesStore = false): void {
  if (typeof window === 'undefined' || !key) return
  try {
    const jsonStr = JSON.stringify(data)
    // If files store is large (>250KB), do not store raw base64 files to localStorage to protect browser quota
    if (isFilesStore && jsonStr.length > 250 * 1024) {
      return
    }
    // Persist whiteboard state or files: localStorage.setItem(`${storageKey}_files`, jsonStr)
    localStorage.setItem(key, jsonStr)
  } catch (err: any) {
    if (err?.name === 'QuotaExceededError' || err?.code === 22) {
      try {
        const toRemove: string[] = []
        for (let i = 0; i < localStorage.length; i++) {
          const k = localStorage.key(i)
          if (!k) continue
          // Prune heavy file payloads from other modules
          if (k.includes('_files') && !k.startsWith(key)) {
            toRemove.push(k)
          }
          // Prune pages from other modules
          else if (k.startsWith('whiteboard_pages_') && !k.startsWith(key)) {
            toRemove.push(k)
          }
          // Prune notes from other modules
          else if (k.startsWith('ai_tutor_board_notes_')) {
            toRemove.push(k)
          }
        }
        for (const k of toRemove) localStorage.removeItem(k)

        // Retry saving current module state
        if (!isFilesStore) {
          localStorage.setItem(key, JSON.stringify(data))
        }
      } catch { }
    }
  }
}

export const GreenChalkboard = forwardRef<GreenChalkboardRef, GreenChalkboardProps>(
  (
    {
      moduleId,
      moduleTitle,
      classLevel: _classLevel = '',
      subject = '',
      keyConcepts = [],
      activeConceptIndex = 0,
      onPageChange,
      onNoteRecorded,
      onConceptFocus,
      onConceptDone,
      onConceptGoto,
      onBoardContentChange,
      onModuleComplete,
      onConfirmEndChapter,
      onStartQuiz,
      onOpenGraphRequest,
      onWritingPositionChange,
    },
    ref
  ) => {
    const [excalidrawAPI, setExcalidrawAPI] = useState<any>(null)
    const excalidrawAPIRef = useRef<any>(null)
    const boardInitializedRef = useRef<boolean>(false)

    // Accept new mounted Excalidraw API instances across StrictMode remounts cleanly
    const handleExcalidrawAPI = useCallback((api: any) => {
      if (!api || excalidrawAPIRef.current === api) return
      excalidrawAPIRef.current = api
      isInitializedRef.current = false
      boardInitializedRef.current = false
      setExcalidrawAPI(api)
    }, [])

    const storageKey = moduleId ? `whiteboard_pages_${moduleId}` : `whiteboard_pages_${moduleTitle}`

    // Multi-page system state
    const [pages, setPages] = useState<WhiteboardPage[]>([
      { id: 1, elements: [], nextY: 40, roughY: 40 },
    ])
    const [currentPageIndex, setCurrentPageIndex] = useState<number>(0)
    const pagesRef = useRef<WhiteboardPage[]>([
      { id: 1, elements: [], nextY: 40, roughY: 40 },
    ])
    const currentPageIndexRef = useRef<number>(0)

    const boardElementsRef = useRef<any[]>([])
    const nextYRef = useRef(40)
    const roughYRef = useRef(40)
    const activeQuestionRef = useRef<{ text: string; y: number; height: number; pageIndex: number } | null>(null)
    const pendingQuestionAwaitingStudentRef = useRef<boolean>(false)
    const reconstructPendingQuestionFromElements = (elements: any[], pageIdx: number) => {
      const textEls = (elements || [])
        .filter((el: any) => el?.type === 'text' && typeof el.text === 'string' && el.text.trim())
        .sort((a: any, b: any) => (Number(a.y) || 0) - (Number(b.y) || 0))
      let lastQHeaderIdx = -1
      for (let i = textEls.length - 1; i >= 0; i--) {
        if (/(?:—\s*QUESTION:|CHECKPOINT QUESTION:|PRACTICE QUESTION:|BOARD EXAM QUESTION)/i.test(textEls[i].text)) {
          lastQHeaderIdx = i
          break
        }
      }
      if (lastQHeaderIdx === -1) {
        activeQuestionRef.current = null
        pendingQuestionAwaitingStudentRef.current = false
        return
      }
      const qHeaderEl = textEls[lastQHeaderIdx]
      const qBodyEl = textEls[lastQHeaderIdx + 1]
      const qText = (qBodyEl?.text || qHeaderEl.text || '').trim()
      // Check if any element below the question box already resolved or responded to it
      const afterElements = textEls.slice(lastQHeaderIdx + 2)
      const hasResolutionBelow = afterElements.some((el: any) => {
        const t = el.text.trim()
        return (
          /^(?:STUDENT'S RESPONSE:|VERDICT:|MODEL CORRECTION|TOPPER MODEL ANSWER:)/i.test(t) ||
          /(?:\bGiven\b|\bFormula\b|\bSubstitution\b|\bCalculation\b|\bBoxed Answer\b|\bEquation:\b|\bHence Proved\b)/i.test(t)
        )
      })
      if (!hasResolutionBelow && qText) {
        activeQuestionRef.current = {
          text: qText,
          y: Number(qHeaderEl.y) || 100,
          height: 90,
          pageIndex: pageIdx,
        }
        pendingQuestionAwaitingStudentRef.current = true
      } else {
        activeQuestionRef.current = null
        pendingQuestionAwaitingStudentRef.current = false
      }
    }
    const convertElementsRef = useRef<any>(null)
    const executedDirectivesRef = useRef<Set<string>>(new Set())
    const executedTextHistoryRef = useRef<Set<string>>(new Set())
    const persistTimeoutRef = useRef<NodeJS.Timeout | null>(null)
    const containerRef = useRef<HTMLDivElement>(null)
    // Narrow screens: smaller board zoom and fewer text columns so lines fit the board width
    const [boardZoom, setBoardZoom] = useState(0.7)
    // Usable text width inside the standard 740px callout boxes (16px padding each side), scaled for narrow screens
    const boardZoomRef = useRef(0.78)
    const wrapFactorRef = useRef(1)
    const containerCanvasWidthRef = useRef(960)
    const getAvailableContentWidthPx = (atY?: number, fullWidth = false, leftX = 60): number => {
      const boardRightEdge = Math.max(820, Math.min(1360, containerCanvasWidthRef.current))
      if (!fullWidth) {
        const rightBounds = getRightDockedBounds(boardElementsRef.current || [])
        const targetY = typeof atY === 'number' ? atY : getDynamicNextY(12)
        if (rightBounds && targetY <= rightBounds.bottom + 18 && wrapFactorRef.current >= 0.72) {
          return Math.max(320, rightBounds.x - leftX - 24)
        }
      }
      return Math.max(400, boardRightEdge - leftX - 24)
    }
    const _cols = (n: number, atY?: number) => {
      const availW = getAvailableContentWidthPx(atY, false, 60)
      const rightBounds = getRightDockedBounds(boardElementsRef.current || [])
      const targetY = typeof atY === 'number' ? atY : nextYRef.current
      const overlapsRight = Boolean(rightBounds && targetY <= rightBounds.bottom + 18 && wrapFactorRef.current >= 0.72)
      if (overlapsRight) {
        return Math.max(24, Math.floor(availW / 11))
      }
      return Math.max(n, Math.floor(availW / 10.5))
    }
    const _boxInnerW = (fullWidth = false) => {
      return Math.max(400, getAvailableContentWidthPx(undefined, fullWidth, 60) - 36)
    }
    void _cols
    void _boxInnerW
    useEffect(() => {
      const el = containerRef.current
      if (!el) return
      const update = () => {
        const w = el.clientWidth
        if (!w) return
        const zoom = w < 480 ? 0.68 : w < 760 ? 0.78 : 0.86
        // Compute actual visible canvas width inside the pane so text uses all open space cleanly
        const visibleCanvasW = Math.max(640, Math.floor(w / zoom) - 48)
        const factor = Math.min(1, Math.max(0.35, (visibleCanvasW - 60) / 860))
        containerCanvasWidthRef.current = visibleCanvasW
        boardZoomRef.current = zoom
        wrapFactorRef.current = factor
        setBoardZoom((prev) => (prev === zoom ? prev : zoom))
      }
      update()
      const ro = new ResizeObserver(update)
      ro.observe(el)
      return () => ro.disconnect()
    }, [])
    const operationQueueRef = useRef<Promise<any>>(Promise.resolve())
    const [activeChalkColor, setActiveChalkColor] = useState<string>(INK_PRIMARY)
    const activeChalkColorRef = useRef<string>(INK_PRIMARY)
    const lastDrawnStudentAnswerRef = useRef<{ text: string; time: number } | null>(null)
    const lastExecutedActionTimeRef = useRef<Map<string, number>>(new Map())
    const activeProblemKeyRef = useRef<string>('prob_0_0')
    const problemScopeCounterRef = useRef<number>(0)
    const advanceProblemScope = () => {
      problemScopeCounterRef.current += 1
      activeProblemKeyRef.current = `prob_${currentPageIndexRef.current}_${problemScopeCounterRef.current}`
    }
    const isProblemStartText = (raw: string): boolean =>
      /^(?:•\s*)?(?:Practice\s+Problem|Model\s+Problem|Sample\s+Problem|Worked\s+Example|Exercise\s+\d|Problem\s*[:\.\-]|Example\s+\d|Q\.\s*\d|Given\s*[:\.\-]|To\s+(?:Find|Prove|Evaluate|Show)\s*[:\.\-])/i.test(
        (raw || '').trim()
      )

    // High-Resolution Interactive Image Lightbox
    const [lightboxImage, setLightboxImage] = useState<{
      url: string
      title: string
      caption?: string
    } | null>(null)
    const [lightboxZoom, setLightboxZoom] = useState<number>(1)
    const [lightboxPan, setLightboxPan] = useState<{ x: number; y: number }>({ x: 0, y: 0 })
    const [isDraggingLightbox, setIsDraggingLightbox] = useState<boolean>(false)
    const dragStartRef = useRef<{ startX: number; startY: number; initialPanX: number; initialPanY: number }>({
      startX: 0,
      startY: 0,
      initialPanX: 0,
      initialPanY: 0,
    })

    // Educational Video Demonstration Lightbox / Modal
    const [videoModal, setVideoModal] = useState<{
      url: string
      title: string
      description?: string
    } | null>(null)

    useEffect(() => {
      const handleKeyDown = (e: KeyboardEvent) => {
        if (e.key === 'Escape') {
          if (videoModal) {
            setVideoModal(null)
          }
          if (lightboxImage) {
            setLightboxImage(null)
            setLightboxZoom(1)
            setLightboxPan({ x: 0, y: 0 })
          }
        }
      }
      window.addEventListener('keydown', handleKeyDown)
      return () => window.removeEventListener('keydown', handleKeyDown)
    }, [lightboxImage, videoModal])

    const [activeTyping, setActiveTyping] = useState<ActiveTypingItem | null>(null)

    const typingClearTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null)
    const typingAnimationFrameRef = useRef<number | null>(null)
    const typingAnimationResolveRef = useRef<(() => void) | null>(null)
    const writeQueueTokenRef = useRef(0)
    const pendingStaggerCancelsRef = useRef<Set<() => void>>(new Set())

    const stopWritingQueue = () => {
      writeQueueTokenRef.current += 1
      pendingStaggerCancelsRef.current.forEach((cancel) => {
        try {
          cancel()
        } catch {}
      })
      pendingStaggerCancelsRef.current.clear()
      if (typingClearTimerRef.current) {
        clearTimeout(typingClearTimerRef.current)
        typingClearTimerRef.current = null
      }
      if (typingAnimationFrameRef.current !== null && typeof window !== 'undefined') {
        window.cancelAnimationFrame(typingAnimationFrameRef.current)
        typingAnimationFrameRef.current = null
      }
      typingAnimationResolveRef.current?.()
      typingAnimationResolveRef.current = null
      setActiveTyping(null)
    }

    const waitStaggerStep = (ms: number, token: number, startPageIdx?: number): Promise<boolean> => {
      if (token !== writeQueueTokenRef.current) return Promise.resolve(false)
      if (typeof startPageIdx === 'number' && currentPageIndexRef.current !== startPageIdx) {
        return Promise.resolve(false)
      }
      return new Promise<boolean>((resolve) => {
        let settled = false
        let timerId: ReturnType<typeof setTimeout> | null = null
        const finish = (ok: boolean) => {
          if (settled) return
          settled = true
          if (timerId) clearTimeout(timerId)
          pendingStaggerCancelsRef.current.delete(cancelFn)
          resolve(ok)
        }
        const cancelFn = () => finish(false)
        pendingStaggerCancelsRef.current.add(cancelFn)
        timerId = setTimeout(() => {
          const validToken = token === writeQueueTokenRef.current
          const validPage = typeof startPageIdx !== 'number' || currentPageIndexRef.current === startPageIdx
          finish(validToken && validPage)
        }, ms)
      })
    }

    const extractExerciseHeader = (
      rawText?: string,
      explicitExercise?: string,
      explicitQuestion?: string
    ): string | null => {
      const exExplicit = (explicitExercise || '').trim()
      const qExplicit = (explicitQuestion || '').trim()
      if (exExplicit || qExplicit) {
        const parts: string[] = []
        if (exExplicit) {
          parts.push(/exercise/i.test(exExplicit) ? exExplicit.toUpperCase() : `EXERCISE ${exExplicit.toUpperCase()}`)
        }
        if (qExplicit) {
          parts.push(/^q/i.test(qExplicit) ? qExplicit.toUpperCase() : `Q.${qExplicit.toUpperCase()}`)
        }
        return parts.join(' • ')
      }
      const txt = (rawText || '').trim()
      if (!txt) return null
      const fullMatch = txt.match(/\b(?:Exercise|Ex\.?)\s*(\d+(?:\.\d+)?)\s*(?:[,•\-:\s]*\b(?:Q\.?|Question)\s*(\d+(?:\([a-z0-9ivx]+\))?))?/i)
      if (fullMatch) {
        const ex = `EXERCISE ${fullMatch[1]}`
        return fullMatch[2] ? `${ex} • Q.${fullMatch[2].toUpperCase()}` : ex
      }
      const exampleMatch = txt.match(/\b(Example\s+\d+(?:\.\d+)?)\b/i)
      if (exampleMatch) return exampleMatch[1].toUpperCase()
      const qMatch = txt.match(/^\s*(?:Q\.?|Question)\s*(\d+(?:\([a-z0-9ivx]+\))?)\b/i)
      if (qMatch) return `Q.${qMatch[1].toUpperCase()}`
      return null
    }

    const ensureBoardYVisible = (targetBottomY: number) => {
      const api = excalidrawAPIRef.current || excalidrawAPI
      if (!api || typeof targetBottomY !== 'number' || !containerRef.current) return
      try {
        const appState = api.getAppState?.()
        const zoom = appState?.zoom?.value || boardZoomRef.current || 0.7
        const currentScrollY = typeof appState?.scrollY === 'number' ? appState.scrollY : 0
        const viewportHeight = containerRef.current.clientHeight || 540
        const visibleBottomCanvasY = -currentScrollY + viewportHeight / zoom - 64
        if (targetBottomY > visibleBottomCanvasY) {
          const desiredScrollY = Math.min(0, Math.round(viewportHeight / zoom - targetBottomY - 96))
          if (desiredScrollY < currentScrollY) {
            api.updateScene({ appState: { scrollY: desiredScrollY } })
          }
        }
      } catch {}
    }

    /** Animates a short, legible chalk-writing pass before committing the exact board text. */
    const playTypingEffect = async (
      actionLabel: string,
      lines: string[],
      color: string,
      canvasX: number,
      canvasY: number,
      fontSize = 16,
      bulletType: 'dot' | 'step' | 'title' | 'box' | 'question' | 'none' = 'none',
      bulletColor?: string,
      textOffsetX = 0,
      skipAnimation = false
    ): Promise<void> => {
      if (typeof window === 'undefined' || lines.length === 0 || skipAnimation) return
      if (typingAnimationFrameRef.current !== null) window.cancelAnimationFrame(typingAnimationFrameRef.current)
      // A newer write replaces the previous overlay; always release its queue wait.
      typingAnimationResolveRef.current?.()
      typingAnimationResolveRef.current = null
      const estimatedBottom = canvasY + lines.length * Math.round(fontSize * 1.35) + 28
      ensureBoardYVisible(estimatedBottom)
      const text = lines.join('\n')
      const totalChars = text.length
      const durationMs = Math.min(360, Math.max(80, totalChars * 4))
      const id = `chalk-write-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`
      setActiveTyping({ id, actionLabel, lines, visibleChars: 0, totalChars, canvasX, canvasY, textOffsetX, fontSize, color, bulletType, bulletColor })

      return new Promise<void>((resolve) => {
        typingAnimationResolveRef.current = resolve
        const startedAt = performance.now()
        const tick = (now: number) => {
          const progress = Math.min(1, (now - startedAt) / durationMs)
          const visibleChars = Math.min(totalChars, Math.floor(totalChars * progress))
          setActiveTyping((current) => current?.id === id ? { ...current, visibleChars } : current)
          if (progress < 1) {
            typingAnimationFrameRef.current = window.requestAnimationFrame(tick)
          } else {
            typingAnimationFrameRef.current = null
            typingAnimationResolveRef.current = null
            resolve()
          }
        }
        typingAnimationFrameRef.current = window.requestAnimationFrame(tick)
      })
    }


    const notifyPositionChange = (lastAction?: string, lastText?: string) => {
      const scrollY = excalidrawAPIRef.current?.getAppState?.()?.scrollY || 0
      onWritingPositionChange?.({
        nextY: nextYRef.current,
        pageIndex: currentPageIndexRef.current,
        lastAction,
        lastText,
        activeQuestion: activeQuestionRef.current,
        scrollY,
      })
    }

    const setChalkColor = (colorNameOrHex: string) => {
      const resolved = resolveChalkColor(colorNameOrHex, INK_PRIMARY)
      activeChalkColorRef.current = resolved
      setActiveChalkColor(resolved)
    }

    // Serialized execution queue for non-overlapping atomic whiteboard updates
    const enqueueOperation = <T,>(op: () => Promise<T>): Promise<T> => {
      return new Promise<T>((resolve, reject) => {
        operationQueueRef.current = operationQueueRef.current
          .then(async () => {
            try {
              const waitStart = Date.now()
              while (
                (!excalidrawAPIRef.current || !boardInitializedRef.current) &&
                Date.now() - waitStart < 4500
              ) {
                await new Promise((r) => setTimeout(r, 40))
              }
              const res = await op()
              resolve(res)
            } catch (err) {
              console.error('Queue op error:', err)
              reject(err)
            }
          })
          .catch((err) => {
            console.error('Operation queue chain error:', err)
          })
      })
    }

    // Synchronous helper to get current active elements without Excalidraw async race condition
    const getCurrentElements = (): any[] => {
      if (boardElementsRef.current && boardElementsRef.current.length > 0) {
        return boardElementsRef.current
      }
      const api = excalidrawAPIRef.current || excalidrawAPI
      return (api?.getSceneElements() || []) as any[]
    }

    // Normalize text for duplicate detection while preserving math operators (+, -, =, √, scripts)
    const normalizeDedupeText = (text: string): string =>
      cleanChalkboardTypography(text)
        .toLowerCase()
        .replace(/^(note|step|breakdown|intuition|definition|q\d?|verdict|ans)[:\s\-]*/i, '')
        .replace(/[\s,.:;!?'"`]+/g, '')
        .trim()

    // Inspect board elements in the same problem scope to prevent duplicate writes without dropping shared formulas/answers across Q.1 and Q.2
    const isAlreadyOnBoard = (text: string, scopeKey = activeProblemKeyRef.current): boolean => {
      if (!text || !text.trim()) return false
      const clean = normalizeDedupeText(text)
      if (clean.length < 5) return false

      const currentEls = getCurrentElements()
      for (const el of currentEls) {
        if (el.type === 'text' && el.text) {
          const elScope = el.customData?.problemScope || `prob_${currentPageIndexRef.current}_0`
          if (scopeKey !== '__any_scope__' && elScope !== scopeKey) continue
          const elClean = normalizeDedupeText(el.text)
          if (elClean === clean) {
            return true
          }
        }
      }
      return false
    }

    const shouldSkipDuplicate = (
      action: string,
      content: string,
      windowMs = 15000,
      scopeKey = activeProblemKeyRef.current
    ): boolean => {
      if (!content || !content.trim()) return false
      const cleanNorm = normalizeDedupeText(content)

      if (cleanNorm.length >= 8 && isAlreadyOnBoard(content, scopeKey)) {
        return true
      }

      const key = `${scopeKey}:${action}:${cleanNorm.slice(0, 100)}`
      const now = Date.now()
      const prev = lastExecutedActionTimeRef.current.get(key)
      if (prev && now - prev < windowMs) {
        return true
      }
      lastExecutedActionTimeRef.current.set(key, now)
      if (lastExecutedActionTimeRef.current.size > 200) {
        for (const [k, t] of lastExecutedActionTimeRef.current.entries()) {
          if (now - t > 120000) lastExecutedActionTimeRef.current.delete(k)
        }
      }
      return false
    }

    const isInitializedRef = useRef(false)
    const prevModuleIdRef = useRef(moduleId)

    // Calculate dynamic Y coordinate below existing elements to prevent collision/overlap.
    // Set clearRightDocked=true for full-width cards/graphs/diagrams so they clear any right-docked image.
    const getDynamicNextY = (margin = 20, clearRightDocked = false): number => {
      const currentEls = getCurrentElements()
      const noteEls = currentEls.filter((el: any) => {
        if (el.id?.startsWith('header_') || el.customData?.isRough === true || typeof el.y !== 'number') {
          return false
        }
        const isRightVisual = el.customData?.isRightDocked === true || (el.type === 'image' && el.x >= 440)
        if (isRightVisual) return clearRightDocked
        return el.x === undefined || el.x < 470 || clearRightDocked
      })
      if (noteEls.length === 0) {
        return Math.max(nextYRef.current, 40)
      }
      const maxY = Math.max(
        ...noteEls.map((el: any) => {
          let h = el.height
          if (!h || h <= 0) {
            if (el.type === 'text' && el.text) {
              const lineCount = (el.text.split('\n') || []).length
              const fontSize = el.fontSize || 16
              h = lineCount * Math.round(fontSize * 1.35) + 8
            } else if (el.type === 'rectangle') {
              h = 60
            } else {
              h = 30
            }
          }
          return el.y + h
        }),
        nextYRef.current
      )
      return Math.max(maxY + margin, nextYRef.current)
    }

    /**
     * Excalidraw measures a text element's box when it is created; if the hand-drawn font
     * was not loaded yet, the box is too narrow and the glyphs get clipped (e.g. "LAWS OF MOTI").
     * Widen any free-standing text box that is narrower than its rendered text.
     */
    const fitClippedTextWidths = (elements: any[]): { elements: any[]; changed: boolean } => {
      let changed = false
      const next = elements.map((el: any) => {
        if (!el || el.type !== 'text' || el.containerId || el.isDeleted || !el.text) return el
        const needed = Math.ceil(
          Math.max(...String(el.text).split('\n').map((line: string) => measureBoardText(line, el.fontSize || 16)))
        )
        const needsFontMigration = el.fontFamily !== BOARD_FONT_FAMILY
        if (!needsFontMigration && needed <= (el.width || 0) + 1) return el
        changed = true
        return {
          ...el,
          fontFamily: BOARD_FONT_FAMILY,
          width: Math.max(el.width || 0, needed),
          version: (el.version || 1) + 1,
          versionNonce: Math.floor(Math.random() * 2 ** 31),
          updated: Date.now(),
        }
      })
      return { elements: next, changed }
    }

    // Centralized helper: synchronously updates page buffer, state, Excalidraw scene, and storage
    const updateCurrentPageElements = (rawElements: any[], nextY?: number) => {
      const elements = fitClippedTextWidths(rawElements).elements
      boardElementsRef.current = elements
      if (typeof nextY === 'number') {
        nextYRef.current = nextY
      }
      const pageIdx = currentPageIndexRef.current
      if (pagesRef.current[pageIdx]) {
        pagesRef.current[pageIdx].elements = elements
        pagesRef.current[pageIdx].nextY = nextYRef.current
        pagesRef.current[pageIdx].roughY = roughYRef.current
      }
      setPages([...pagesRef.current])
      const api = excalidrawAPIRef.current || excalidrawAPI
      api?.updateScene({ elements })
      if (typeof nextY === 'number') {
        ensureBoardYVisible(nextY)
      }
      persistScene(elements)
      notifyPositionChange()
      // Remove the handwriting overlay on the next frame, once the canvas has painted the real text
      if (typeof window !== 'undefined') {
        window.requestAnimationFrame(() => setActiveTyping(null))
      }
    }

    useEffect(() => {
      if (!excalidrawAPI || typeof document === 'undefined') return
      let cancelled = false
      const refit = () => {
        if (cancelled) return
        const sceneEls = excalidrawAPI.getSceneElements?.() || []
        const { elements, changed } = fitClippedTextWidths(sceneEls as any[])
        if (!changed) return
        boardElementsRef.current = elements
        const idx = currentPageIndexRef.current
        if (pagesRef.current[idx]) pagesRef.current[idx].elements = elements
        excalidrawAPI.updateScene({ elements })
        persistScene(elements)
      }
      const timer = setTimeout(refit, 120)
      const fonts = (document as any).fonts
      Promise.allSettled([
        fonts?.load?.('22px Excalifont'),
        fonts?.load?.('22px "Liberation Sans"'),
      ])
        .then(refit)
        .catch(() => {})
      fonts?.addEventListener?.('loadingdone', refit)
      return () => {
        cancelled = true
        clearTimeout(timer)
        fonts?.removeEventListener?.('loadingdone', refit)
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [excalidrawAPI, currentPageIndex])

    const checkIsRedundant = (text: string): boolean =>
      isRedundantConceptOrMasteredText(text, moduleTitle, keyConcepts)
    const _isRedundant = checkIsRedundant
    void _isRedundant

    useEffect(() => {
      const el = containerRef.current
      if (!el) return
      const preventZoom = (e: WheelEvent) => {
        if (e.ctrlKey || e.metaKey) {
          e.preventDefault()
        }
      }
      const preventGesture = (e: Event) => {
        e.preventDefault()
      }
      el.addEventListener('wheel', preventZoom, { passive: false })
      el.addEventListener('gesturestart', preventGesture, { passive: false })
      el.addEventListener('gesturechange', preventGesture, { passive: false })
      return () => {
        el.removeEventListener('wheel', preventZoom)
        el.removeEventListener('gesturestart', preventGesture)
        el.removeEventListener('gesturechange', preventGesture)
      }
    }, [])

    // Helper to build a clean page header with optional single-concept title
    const createHeaderSkeleton = (_pageNum = 1, _conceptTitle?: string): any[] => {
      // Chalkboard is clean and borderless; the teacher writes the topic title directly
      return []
    }

    // Compile notes across ALL pages for comprehensive Master Notes
    const getBoardSummary = (): { notesText: string; roughText: string; fullSummary: string } => {
      // Sync current scene into current page in memory
      if (excalidrawAPI && pagesRef.current[currentPageIndexRef.current]) {
        pagesRef.current[currentPageIndexRef.current].elements = getCurrentElements()
      }

      const allNotes: string[] = []

      pagesRef.current.forEach((page, pIdx) => {
        const pageElements = page.elements || []
        const textElements = pageElements.filter(
          (el: any) => el.type === 'text' && !el.id?.startsWith('header_') && el.text
        )

        const pageNotes: string[] = []
        for (const el of textElements) {
          const text = (el.text || '').trim()
          if (!text) continue
          pageNotes.push(text)
        }

        if (pageNotes.length > 0) {
          allNotes.push(`--- PAGE ${pIdx + 1} ---`)
          allNotes.push(...pageNotes)
        }
      })

      const notesText = allNotes.join('\n')
      const roughText = ''

      const fullSummary = allNotes.length > 0
        ? `MASTER NOTES ON BOARD:\n${allNotes.map((n) => (n.startsWith('---') ? n : `• ${n}`)).join('\n')}`
        : 'MASTER NOTES: (Module header initialized)'

      return { notesText, roughText, fullSummary }
    }

    // Token-efficient snapshot of current chalkboard page for live AI context (Grounded RAG)
    const getCompactBoardContext = (pageIndex?: number): string => {
      const curIdx = typeof pageIndex === 'number'
        ? Math.max(0, Math.min(pageIndex, pagesRef.current.length - 1))
        : currentPageIndexRef.current

      if (excalidrawAPI && pagesRef.current[currentPageIndexRef.current]) {
        pagesRef.current[currentPageIndexRef.current].elements = getCurrentElements()
      }

      const totalPages = pagesRef.current.length
      const curPage = pagesRef.current[curIdx]
      if (!curPage) return 'CURRENT BOARD: Empty / Initialized'

      const lines: string[] = []
      lines.push(`CHALKBOARD SNAPSHOT (Page ${curIdx + 1} of ${totalPages}):`)

      const curElements = curPage.elements || []
      const pHeaderEl = curElements.find((el: any) => el.type === 'text' && (el.id?.startsWith('header_') || el.customData?.isTitle))
      const currentConceptName = pHeaderEl?.text?.replace(/\n/g, ' ') || (keyConcepts && keyConcepts[curIdx]) || `Concept ${curIdx + 1}`
      lines.push(`  - Active Concept: "${currentConceptName}"`)

      if (curIdx > 0) {
        lines.push('PREVIOUS COMPLETED PAGES (DO NOT RE-TEACH):')
        for (let i = 0; i < curIdx; i++) {
          const p = pagesRef.current[i]
          const pEls = p?.elements || []
          const pTitleEl = pEls.find((el: any) => el.type === 'text' && (el.id?.startsWith('header_') || el.customData?.isTitle))
          const pDiag = pEls.find((el: any) => el.customData?.isSvgCard || el.customData?.diagramTitle)
          const pTitle = pTitleEl?.text?.replace(/\n/g, ' ') || (keyConcepts && keyConcepts[i]) || `Concept ${i + 1}`
          const pDiagInfo = pDiag?.customData?.diagramTitle ? ` | Diagram: "${pDiag.customData.diagramTitle}"` : ''
          lines.push(`  * Page ${i + 1}: ${pTitle}${pDiagInfo} (Mastered)`)
        }
      }

      lines.push(`ACTIVE PAGE ${curIdx + 1} ON BOARD RIGHT NOW:`)

      // 1. Visual Diagrams
      const diagrams = curElements.filter((el: any) => el.customData?.isSvgCard && el.customData?.diagramTitle)
      if (diagrams.length > 0) {
        const uniqueDiags = Array.from(new Set(diagrams.map((d: any) => d.customData.diagramTitle)))
        lines.push(`  - Drawn Diagram(s): ${uniqueDiags.map(d => `"${d}"`).join(', ')} (Already drawn - do not redraw!)`)
      }

      // 2. Demonstration Videos
      const videoEls = curElements.filter((el: any) => el.customData?.isVideoCard || el.customData?.videoUrl)
      if (videoEls.length > 0) {
        const uniqueVideos = Array.from(new Set(videoEls.map((v: any) => v.customData?.videoTitle || 'Video Demonstration')))
        lines.push(`  - Video Demonstration: ${uniqueVideos.join(', ')} (Already loaded)`)
      }

      // 3. Cartesian Graphs
      const graphEls = curElements.filter((el: any) => el.text && (el.text.includes('Cartesian Graph') || el.text.startsWith('f(x) =') || el.text.startsWith('y =') || el.text.includes('Slope:')))
      if (graphEls.length > 0) {
        lines.push(`  - Plotted Graph: "${graphEls[0].text.replace(/\n/g, ' ')}" (Already plotted)`)
      }

      // 4. Geometric Shapes
      const shapeEls = curElements.filter((el: any) => el.customData?.isShapeFigure && el.customData?.shapeType)
      if (shapeEls.length > 0) {
        const shapeSummaries = shapeEls.map((el: any) => {
          const type = el.customData.shapeType
          const lbl = el.customData.shapeLabel ? ` (${el.customData.shapeLabel})` : ''
          const vals = el.customData.shapeValues ? ` values=${JSON.stringify(el.customData.shapeValues)}` : ''
          return `${type}${lbl}${vals}`
        })
        const uniqueShapes = Array.from(new Set(shapeSummaries))
        lines.push(`  - Geometric Figure(s): ${uniqueShapes.join('; ')} (Already on board)`)
      }

      // 5. Notes / Formulas
      const textEls = curElements.filter(
        (el: any) =>
          el.type === 'text' &&
          !el.id?.startsWith('header_') &&
          el.customData?.isRough !== true &&
          el.text &&
          !el.text.startsWith('0') && !el.text.match(/^[-+]?\d+$/)
      )

      const extractedNotes: string[] = []
      for (const el of textEls) {
        const raw = (el.text || '').trim()
        if (!raw || raw.startsWith('[DIAGRAM]:')) continue
        const clean = raw.replace(/\n+/g, ' | ')
        if (clean.length > 180) {
          extractedNotes.push(clean.slice(0, 180) + '...')
        } else {
          extractedNotes.push(clean)
        }
      }

      if (extractedNotes.length > 0) {
        lines.push('  - Notes Already on Board (Do not duplicate):')
        extractedNotes.slice(-10).forEach(n => lines.push(`    • ${n}`))
      } else {
        lines.push('  - Notes Already on Board: [Clean page - Ready for new notes]')
      }

      // 6. Rough Work Scratchpad
      const roughEls = curElements.filter((el: any) => el.type === 'text' && el.customData?.isRough === true)
      if (roughEls.length > 0) {
        const roughItems = roughEls.map((el: any) => el.text.trim().replace(/\n+/g, ' ')).filter(Boolean).slice(-4)
        if (roughItems.length > 0) {
          lines.push(`  - [ROUGH_WORK] Scratchpad: ${roughItems.join(' | ')}`)
        }
      }

      // 7. Active Question on Board
      if (activeQuestionRef.current && (activeQuestionRef.current.pageIndex === curIdx || (activeQuestionRef.current.pageIndex === undefined && curIdx === 0))) {
        lines.push(`  - Active Question on Board: "${activeQuestionRef.current.text}"`)
      }

      // 8. Grounded Pedagogical Stage Progression Tracking
      const stagesCompleted: string[] = []
      if (diagrams.length > 0 || extractedNotes.some(n => /intuition|hook|everyday/i.test(n))) {
        stagesCompleted.push('Stage 1 (Intuition & Visual)')
      }
      if (extractedNotes.some(n => /definition|law|formula|equation|statement|si\s*unit/i.test(n))) {
        stagesCompleted.push('Stage 2 (Scientific Law / Definition)')
      }
      if (extractedNotes.some(n => /example|application|case|pitfall/i.test(n))) {
        stagesCompleted.push('Stage 3 (Worked Application)')
      }
      if (extractedNotes.some(n => /problem|given|derivation|step|to\s*prove|numerical/i.test(n))) {
        stagesCompleted.push('Stage 4 (Board Numerical / Derivation)')
      }
      const hasActiveQuestionOnThisPage =
        activeQuestionRef.current &&
        (activeQuestionRef.current.pageIndex === curIdx ||
          (activeQuestionRef.current.pageIndex === undefined && curIdx === 0))
      const hasVerdict = extractedNotes.some(n => /verdict\s*:/i.test(n))
      if (hasVerdict) {
        stagesCompleted.push('Stage 5 (Checkpoint Question Resolved)')
        stagesCompleted.push('Stage 6 (Board-Exam Numerical / Boxed Answer)')
      } else if (hasActiveQuestionOnThisPage || extractedNotes.some(n => /checkpoint\s*question|practice\s*question|board\s*exam\s*question|—\s*question:|q:/i.test(n))) {
        stagesCompleted.push('Stage 5 (Checkpoint Question Posed - Awaiting Student)')
      } else if (extractedNotes.some(n => /board\s*exam\s*question|pyq\s*solution|board\s*pyq/i.test(n))) {
        stagesCompleted.push('Stage 6 (Board-Exam Numerical / Boxed Answer)')
      }

      if (stagesCompleted.length > 0) {
        lines.push(`  - Current Pedagogical Progress on Concept ${curIdx + 1}: ${stagesCompleted.join(' -> ')}`)
        const lastStage = stagesCompleted[stagesCompleted.length - 1]
        let nextStage = 'Stage 2 (Definition & Law)'
        if (lastStage.includes('Stage 1')) nextStage = 'Stage 2 (Formal Definition & Scientific Law)'
        else if (lastStage.includes('Stage 2')) nextStage = 'Stage 3 (Concrete Worked Application)'
        else if (lastStage.includes('Stage 3')) nextStage = 'Stage 4 (Step-by-Step Board Numerical)'
        else if (lastStage.includes('Stage 4')) nextStage = 'Stage 5 (Check for Understanding - Pose Checkpoint Question)'
        else if (lastStage.includes('Awaiting Student')) nextStage = 'STOP SPEAKING. Wait silently for student voice response. DO NOT answer your own question!'
        else if (lastStage.includes('Stage 6')) nextStage = 'Concept Mastered (Call concept_completed)'
        lines.push(`  - Recommended Next Action: ${nextStage}. DO NOT re-write or re-teach completed stages!`)
      }

      return lines.join('\n')
    }

    // Sanitize raw SVG markup: parse via DOMParser, fix common Gemini output issues, return clean SVG or null
    const sanitizeSvg = (rawSvg: string): string | null => {
      if (typeof window === 'undefined' || typeof DOMParser === 'undefined') return rawSvg
      try {
        // Fix common malformed XML issues from Gemini Live output before parsing
        let fixed = rawSvg
        // Escape unescaped ampersands (not already part of &amp; &lt; &gt; &apos; &quot; &#...)
        fixed = fixed.replace(/&(?!amp;|lt;|gt;|apos;|quot;|#\d+;|#x[\da-fA-F]+;)/g, '&amp;')
        // Self-close unclosed void elements common in SVG (e.g. <path d="..." > -> <path d="..." />)
        fixed = fixed.replace(/<(path|circle|ellipse|rect|line|polygon|polyline|use|image|stop)\b([^>]*?)(?<!\/)>/gi,
          (match, tag, attrs) => {
            if (attrs.trim().endsWith('/')) return match
            return `<${tag}${attrs}/>`
          }
        )
        const parser = new DOMParser()
        const doc = parser.parseFromString(fixed, 'image/svg+xml')
        const parseError = doc.querySelector('parsererror')
        if (parseError) {
          // Last resort: try with text/html parser which is more forgiving
          const htmlDoc = parser.parseFromString(`<body>${fixed}</body>`, 'text/html')
          const svgEl = htmlDoc.querySelector('svg')
          if (svgEl) {
            if (!svgEl.hasAttribute('xmlns')) svgEl.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
            return svgEl.outerHTML
          }
          return null
        }
        const svgEl = doc.querySelector('svg')
        if (!svgEl) return null
        if (!svgEl.hasAttribute('xmlns')) svgEl.setAttribute('xmlns', 'http://www.w3.org/2000/svg')
        // Ensure width/height are set (Excalidraw requires them)
        const vb = svgEl.getAttribute('viewBox')
        if (vb && (!svgEl.getAttribute('width') || !svgEl.getAttribute('height'))) {
          const parts = vb.trim().split(/[\s,]+/).map(Number)
          if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) {
            if (!svgEl.getAttribute('width')) svgEl.setAttribute('width', String(parts[2]))
            if (!svgEl.getAttribute('height')) svgEl.setAttribute('height', String(parts[3]))
          }
        }
        return svgEl.outerHTML
      } catch {
        return null
      }
    }

    // Rasterize SVG string to PNG data URL via offscreen canvas (bulletproof fallback for Excalidraw)
    const rasterizeSvgToPng = (svgString: string, width: number, height: number): Promise<string> => {
      return new Promise((resolve, reject) => {
        if (typeof window === 'undefined') { reject(new Error('No window')); return }
        const blob = new Blob([svgString], { type: 'image/svg+xml;charset=utf-8' })
        const url = URL.createObjectURL(blob)
        const img = new Image()
        const timer = setTimeout(() => {
          URL.revokeObjectURL(url)
          reject(new Error('SVG rasterization timeout'))
        }, 2500)

        img.onload = () => {
          clearTimeout(timer)
          try {
            const canvas = document.createElement('canvas')
            canvas.width = Math.max(100, width * 2)  // 2x for sharpness
            canvas.height = Math.max(100, height * 2)
            const ctx = canvas.getContext('2d')
            if (!ctx) { reject(new Error('No canvas context')); URL.revokeObjectURL(url); return }
            ctx.drawImage(img, 0, 0, canvas.width, canvas.height)
            const pngDataUrl = canvas.toDataURL('image/png')
            URL.revokeObjectURL(url)
            resolve(pngDataUrl)
          } catch (err) {
            URL.revokeObjectURL(url)
            reject(err)
          }
        }
        img.onerror = (err) => {
          clearTimeout(timer)
          URL.revokeObjectURL(url)
          reject(err)
        }
        img.src = url
      })
    }

    // Debounced persistence to localStorage
    const persistScene = (elements: readonly any[] | any[]) => {
      if (!storageKey || typeof window === 'undefined') return

      if (pagesRef.current[currentPageIndexRef.current] && elements && elements.length > 0) {
        pagesRef.current[currentPageIndexRef.current].elements = elements as any[]
        pagesRef.current[currentPageIndexRef.current].nextY = nextYRef.current
        pagesRef.current[currentPageIndexRef.current].roughY = roughYRef.current
      }

      if (persistTimeoutRef.current) clearTimeout(persistTimeoutRef.current)
      persistTimeoutRef.current = setTimeout(() => {
        const doSave = () => {
          try {
            safeSaveWhiteboardStorage(storageKey, pagesRef.current)
            if (excalidrawAPI?.getFiles) {
              const files = excalidrawAPI.getFiles()
              if (files && Object.keys(files).length > 0) {
                safeSaveWhiteboardStorage(`${storageKey}_files`, files, true)
              }
            }
            if (onBoardContentChange) {
              onBoardContentChange(getBoardSummary())
            }
          } catch (err) {
            console.warn('Failed to save whiteboard pages to localStorage:', err)
          }
        }
        if (typeof window !== 'undefined' && 'requestIdleCallback' in window) {
          (window as any).requestIdleCallback(doSave, { timeout: 1000 })
        } else {
          doSave()
        }
      }, 500)
    }

    const persistSceneRef = useRef(persistScene)
    persistSceneRef.current = persistScene

    const lastElementCountRef = useRef<number>(0)
    const handleExcalidrawChange = useCallback((elements: readonly any[], appState?: any) => {
      if (elements && elements.length > 0) {
        boardElementsRef.current = elements as any[]
        if (elements.length !== lastElementCountRef.current) {
          lastElementCountRef.current = elements.length
          persistSceneRef.current(elements)
        }
      }
      if (appState?.selectedElementIds) {
        const selectedId = Object.keys(appState.selectedElementIds).find((id) => appState.selectedElementIds[id])
        if (selectedId) {
          const selectedEl = (elements || []).find((el: any) => el.id === selectedId)
          if (selectedEl?.customData?.isExpandableImage && (selectedEl.customData?.fullUrl || selectedEl.customData?.imageUrl)) {
            setLightboxImage({
              url: selectedEl.customData.fullUrl || selectedEl.customData.imageUrl,
              title: selectedEl.customData.title || selectedEl.customData.diagramTitle || 'Scientific Diagram',
              caption: selectedEl.customData.caption || '',
            })
            setLightboxZoom(1)
            setLightboxPan({ x: 0, y: 0 })
          } else if (selectedEl?.customData?.isPlayableVideo) {
            setVideoModal({
              url: selectedEl.customData.videoUrl || '',
              title: selectedEl.customData.title || 'Educational Demonstration',
              description: selectedEl.customData.description || '',
            })
          }
        }
      }
    }, [])

    const handleContainerClick = useCallback((e: React.MouseEvent<HTMLDivElement>) => {
      if (!excalidrawAPIRef.current || !containerRef.current) return
      try {
        const appState = excalidrawAPIRef.current.getAppState?.()
        if (!appState) return
        const zoom = appState.zoom?.value || boardZoomRef.current || 0.7
        const scrollX = appState.scrollX || 0
        const scrollY = appState.scrollY || 0
        const rect = containerRef.current.getBoundingClientRect()
        const canvasX = (e.clientX - rect.left) / zoom - scrollX
        const canvasY = (e.clientY - rect.top) / zoom - scrollY

        const currentEls = boardElementsRef.current || []
        for (let i = currentEls.length - 1; i >= 0; i--) {
          const el = currentEls[i]
          if (
            canvasX >= el.x &&
            canvasX <= el.x + el.width &&
            canvasY >= el.y &&
            canvasY <= el.y + el.height
          ) {
            if (el.customData?.isPlayableVideo) {
              setVideoModal({
                url: el.customData.videoUrl || '',
                title: el.customData.title || 'Educational Demonstration',
                description: el.customData.description || '',
              })
              return
            }
            if (el.customData?.isExpandableImage || el.customData?.fullUrl || el.customData?.isImageCard) {
              const fullUrl =
                el.customData?.fullUrl ||
                el.customData?.imageUrl ||
                (el.type === 'image' && excalidrawAPIRef.current.getFiles?.()?.[el.fileId]?.dataURL)
              if (fullUrl) {
                setLightboxImage({
                  url: fullUrl,
                  title: el.customData?.title || el.customData?.diagramTitle || 'Scientific Diagram',
                  caption: el.customData?.caption || '',
                })
                setLightboxZoom(1)
                setLightboxPan({ x: 0, y: 0 })
                return
              }
            }
          }
        }
      } catch (err) {
        console.warn('[handleContainerClick lightbox error]:', err)
      }
    }, [])

    // Push the responsive zoom into the canvas when the board width crosses the phone breakpoint
    useEffect(() => {
      if (!excalidrawAPI) return
      const timer = setTimeout(() => {
        try {
          excalidrawAPI.updateScene({ appState: { zoom: { value: boardZoom }, gridModeEnabled: true } })
        } catch { }
      }, 60)
      return () => clearTimeout(timer)
    }, [boardZoom, excalidrawAPI])

    // Helper to lock zoom to exactly 70% (0.7) and prevent zooming out/in
    const _enforceLockedZoom = useCallback((api: any) => {
      if (!api) return
      try {
        const state = api.getAppState()
        if (state && (!state.zoom || Math.abs(state.zoom.value - boardZoomRef.current) > 0.01)) {
          setTimeout(() => {
            try {
              api.updateScene({
                appState: {
                  zoom: { value: boardZoomRef.current },
                  gridModeEnabled: true,
                },
              })
            } catch (err) { }
          }, 50)
        }
      } catch (err) { }
    }, [])

    // Add new page when board fills or AI requests
    const addNewPage = async () => {
      if (!excalidrawAPI) return
      try {
        const convertFn =
          convertElementsRef.current ||
          (await getExcalidrawModule()).convertToExcalidrawElements
        convertElementsRef.current = convertFn

        // 1. Save current page state
        if (pagesRef.current[currentPageIndexRef.current]) {
          pagesRef.current[currentPageIndexRef.current].elements = boardElementsRef.current
          pagesRef.current[currentPageIndexRef.current].nextY = nextYRef.current
          pagesRef.current[currentPageIndexRef.current].roughY = roughYRef.current
        }

        // 2. Create new page (Continuation of active concept, never prematurely jumping concepts)
        const newPageNum = pagesRef.current.length + 1
        const activeConceptName = keyConcepts && keyConcepts[currentPageIndexRef.current]
          ? `${keyConcepts[currentPageIndexRef.current]} (Cont.)`
          : undefined
        const initialSkeleton = createHeaderSkeleton(newPageNum, activeConceptName)
        const initialElements = convertFn(initialSkeleton)
        void _enforceLockedZoom

        const newPage: WhiteboardPage = {
          id: newPageNum,
          elements: initialElements,
          nextY: 40,
          roughY: 140,
        }

        const updatedPages = [...pagesRef.current, newPage]
        const newIdx = updatedPages.length - 1

        pagesRef.current = updatedPages
        currentPageIndexRef.current = newIdx
        activeQuestionRef.current = null
        activeProblemKeyRef.current = `prob_${newIdx}_0`
        setPages(updatedPages)
        setCurrentPageIndex(newIdx)

        nextYRef.current = 40
        roughYRef.current = 140
        boardElementsRef.current = initialElements

        excalidrawAPI.updateScene({
          elements: initialElements,
          appState: {
            viewBackgroundColor: 'transparent',
            currentItemStrokeColor: INK_PRIMARY,
            currentItemFontFamily: BOARD_FONT_FAMILY,
            currentItemRoughness: 0,
            gridModeEnabled: true,
            zoom: { value: boardZoomRef.current },
            scrollX: 0,
            scrollY: 0,
          },
        })

        persistScene(initialElements)
        notifyPositionChange('add_new_page')
        onNoteRecorded?.(`--- New Whiteboard Page ${newPageNum} Created ---`)
      } catch (err) {
        console.error('addNewPage error:', err)
      }
    }

    // Switch or dynamically create pages up to targetIdx (0-indexed)
    const goToPage = async (targetIdx: number, conceptTitle?: string) => {
      if (!excalidrawAPI || targetIdx < 0) return
      stopWritingQueue()

      return enqueueOperation(async () => {
        // Save current page state synchronously if elements exist
        if (pagesRef.current[currentPageIndexRef.current] && boardElementsRef.current && boardElementsRef.current.length > 0) {
          pagesRef.current[currentPageIndexRef.current].elements = boardElementsRef.current
          pagesRef.current[currentPageIndexRef.current].nextY = nextYRef.current
          pagesRef.current[currentPageIndexRef.current].roughY = roughYRef.current
        }

        // If targetIdx is beyond existing pages, create missing pages up to targetIdx
        if (targetIdx >= pagesRef.current.length) {
          try {
            const convertFn =
              convertElementsRef.current ||
              (await getExcalidrawModule()).convertToExcalidrawElements
            convertElementsRef.current = convertFn

            const updatedPages = [...pagesRef.current]
            while (updatedPages.length <= targetIdx) {
              const newPageNum = updatedPages.length + 1
              const pageConcept =
                keyConcepts && keyConcepts[newPageNum - 1]
                  ? keyConcepts[newPageNum - 1]
                  : newPageNum - 1 === targetIdx
                    ? conceptTitle
                    : undefined
              const initialSkeleton = createHeaderSkeleton(newPageNum, pageConcept)
              const initialElements = convertFn(initialSkeleton)
              updatedPages.push({
                id: newPageNum,
                elements: initialElements,
                nextY: 40,
                roughY: 140,
              })
            }
            pagesRef.current = updatedPages
            setPages(updatedPages)
          } catch (err) {
            console.error('goToPage create pages error:', err)
            return
          }
        }

        const targetPage = pagesRef.current[targetIdx]

        // Safety: If target page has 0 elements, regenerate header skeleton so it is NEVER blank!
        if (!targetPage.elements || targetPage.elements.length === 0) {
          try {
            const convertFn =
              convertElementsRef.current ||
              (await getExcalidrawModule()).convertToExcalidrawElements
            convertElementsRef.current = convertFn
            const pageConcept =
              conceptTitle ||
              (keyConcepts && keyConcepts[targetIdx] ? keyConcepts[targetIdx] : undefined)
            const skeleton = createHeaderSkeleton(targetIdx + 1, pageConcept)
            targetPage.elements = convertFn(skeleton)
            targetPage.nextY = 40
            targetPage.roughY = 140
          } catch (e) {
            console.error('Regenerate page skeleton error:', e)
          }
        }

        if (currentPageIndexRef.current !== targetIdx) {
          activeQuestionRef.current = null
          pendingQuestionAwaitingStudentRef.current = false
          activeProblemKeyRef.current = `prob_${targetIdx}_0`
        }
        currentPageIndexRef.current = targetIdx
        setCurrentPageIndex(targetIdx)

        nextYRef.current = targetPage.nextY || 140
        roughYRef.current = targetPage.roughY || 140
        const migratedTargetElements = normalizeBoardElementFonts(targetPage.elements || [])
        targetPage.elements = migratedTargetElements
        boardElementsRef.current = migratedTargetElements
        reconstructPendingQuestionFromElements(migratedTargetElements, targetIdx)

        excalidrawAPI.updateScene({
          elements: migratedTargetElements,
          appState: {
            viewBackgroundColor: 'transparent',
            currentItemStrokeColor: INK_PRIMARY,
            currentItemFontFamily: BOARD_FONT_FAMILY,
            currentItemRoughness: 0,
            gridModeEnabled: true,
            zoom: { value: boardZoomRef.current },
            scrollX: 0,
            scrollY: 0,
          },
        })
        persistScene(migratedTargetElements)

        // If the target page somehow lacks a title, add it once (concise heading before ':')
        const targetHasTitle = migratedTargetElements.some(
          (el: any) =>
            el.customData?.isTitle === true ||
            (el.type === 'text' && !el.id?.startsWith('header_') && el.fontSize >= 18)
        )
        const rawPageTitle = conceptTitle || keyConcepts?.[targetIdx]
        if (!targetHasTitle && rawPageTitle) {
          await drawTitle(extractConciseTitleHeading(rawPageTitle))
        }
        notifyPositionChange('go_to_page')
      })
    }

    // Switch between pages and notify parent to update concept tracking
    const switchPage = (targetIdx: number) => {
      goToPage(targetIdx)
      onPageChange?.(targetIdx)
      onConceptGoto?.(targetIdx + 1)
    }

    // 1-Concept-Per-Page invariant: The chalkboard canvas scrolls smoothly vertically.
    // We never auto-flip pages mid-concept so questions, student answers, and verdicts
    // remain permanently together on the concept's dedicated page.
    const checkAutoPageOverflow = async (_requiredHeight = 60) => {
      // Intentionally no-op: page flips are governed strictly by concept progression, not arbitrary pixel heights.
      return
    }

    // Initialize board: restore from localStorage or build initial page
    useEffect(() => {
      if (!excalidrawAPI) return

      if (prevModuleIdRef.current !== moduleId) {
        prevModuleIdRef.current = moduleId
        isInitializedRef.current = false
        boardInitializedRef.current = false
      }

      if (isInitializedRef.current) return
      isInitializedRef.current = true

      const initializeBoard = async () => {
        try {
          const { convertToExcalidrawElements } = await getExcalidrawModule()
          convertElementsRef.current = convertToExcalidrawElements

          // 1. Check if pages were previously saved
          let savedPages: WhiteboardPage[] | null = null
          try {
            if (typeof window !== 'undefined' && storageKey) {
              const raw = localStorage.getItem(storageKey)
              if (raw) {
                const parsed = JSON.parse(raw)
                if (Array.isArray(parsed) && parsed.length > 0) {
                  savedPages = parsed
                }
              }
            }
          } catch (e) {
            console.error('Error reading saved whiteboard pages:', e)
          }

          try {
            if (typeof window !== 'undefined' && storageKey) {
              const rawFiles = localStorage.getItem(`${storageKey}_files`)
              if (rawFiles && excalidrawAPI?.addFiles) {
                const parsedFiles = JSON.parse(rawFiles)
                const filesArr = Object.values(parsedFiles) as any[]
                const updatedFilesStore: Record<string, any> = {}

                for (const file of filesArr) {
                  if (!file || !file.id || !file.dataURL) continue
                  let currentFile = { ...file }
                  const isSvg =
                    currentFile.mimeType === 'image/svg+xml' ||
                    (typeof currentFile.dataURL === 'string' &&
                      currentFile.dataURL.startsWith('data:image/svg+xml'))

                  if (isSvg) {
                    let rawSvg: string | null = null
                    if (currentFile.dataURL.startsWith('data:image/svg+xml;utf8,')) {
                      try {
                        rawSvg = decodeURIComponent(currentFile.dataURL.slice('data:image/svg+xml;utf8,'.length))
                      } catch { }
                    } else if (currentFile.dataURL.startsWith('data:image/svg+xml;base64,')) {
                      try {
                        const b64 = currentFile.dataURL.slice('data:image/svg+xml;base64,'.length)
                        const binary = atob(b64)
                        const bytes = new Uint8Array(binary.length)
                        for (let i = 0; i < binary.length; i++) {
                          bytes[i] = binary.charCodeAt(i)
                        }
                        rawSvg = new TextDecoder().decode(bytes)
                      } catch { }
                    }

                    if (rawSvg) {
                      const clean = sanitizeSvg(rawSvg)
                      if (clean) {
                        currentFile = {
                          ...currentFile,
                          dataURL: svgToBase64DataUrl(clean),
                          mimeType: 'image/svg+xml',
                        }
                      }
                    }
                  }

                  // Sanitize dataURL to ensure valid base64
                  const cleanDataUrl = sanitizeBase64DataUrl(currentFile.dataURL)
                  if (!cleanDataUrl) {
                    const fallbackSvg = createFallbackImageSvg('Whiteboard Asset', typeof currentFile.dataURL === 'string' ? currentFile.dataURL : '')
                    currentFile.dataURL = svgToBase64DataUrl(fallbackSvg)
                    currentFile.mimeType = 'image/svg+xml'
                  } else {
                    currentFile.dataURL = cleanDataUrl
                  }

                  // Pre-validate SVG files before addFiles so Excalidraw never logs "Invalid SVG"
                  if (currentFile.mimeType === 'image/svg+xml') {
                    const { isValid, cleanSvg } = validateSvgForExcalidraw(currentFile.dataURL)
                    if (!isValid) {
                      try {
                        const pngUrl = await rasterizeSvgToPng(cleanSvg || createFallbackImageSvg('Whiteboard Asset'), 500, 260)
                        const cleanPng = sanitizeBase64DataUrl(pngUrl)
                        if (cleanPng) {
                          currentFile = {
                            ...currentFile,
                            dataURL: cleanPng,
                            mimeType: 'image/png',
                          }
                        } else {
                          const fallbackSvg = createFallbackImageSvg('Whiteboard Asset')
                          currentFile = {
                            ...currentFile,
                            dataURL: svgToBase64DataUrl(fallbackSvg),
                            mimeType: 'image/svg+xml',
                          }
                        }
                      } catch {
                        const fallbackSvg = createFallbackImageSvg('Whiteboard Asset')
                        currentFile = {
                          ...currentFile,
                          dataURL: svgToBase64DataUrl(fallbackSvg),
                          mimeType: 'image/svg+xml',
                        }
                      }
                    }
                  }

                  if (isValidBase64DataUrl(currentFile.dataURL)) {
                    try {
                      excalidrawAPI.addFiles([currentFile])
                      updatedFilesStore[currentFile.id] = currentFile
                    } catch (fileErr) {
                      console.warn(`File ${currentFile.id} failed addFiles:`, fileErr)
                    }
                  }
                }

                // Resave cleaned files to localStorage so invalid SVGs are pruned
                try {
                  safeSaveWhiteboardStorage(`${storageKey}_files`, updatedFilesStore, true)
                } catch { }
              }
            }
          } catch (e) {
            console.warn('Error reading saved whiteboard files:', e)
          }

          const initialTargetIdx = typeof activeConceptIndex === 'number' && activeConceptIndex > 0 ? activeConceptIndex : 0
          const reachedPagesCount = Math.max(1, initialTargetIdx + 1)
          const hasValidElements =
            savedPages &&
            savedPages.length > 0 &&
            savedPages.some((p) => Array.isArray(p.elements) && p.elements.length > 0)

          if (hasValidElements && savedPages) {
            // Restore ALL saved pages across reload (never slice or truncate user notes)
            savedPages.forEach((p, idx) => {
              if (!p.elements || p.elements.length === 0) {
                const pageConcept = keyConcepts && keyConcepts[idx] ? keyConcepts[idx] : undefined
                const skeleton = createHeaderSkeleton(idx + 1, pageConcept)
                p.elements = convertElementsRef.current(skeleton)
                p.nextY = 40
                p.roughY = 140
              } else {
                p.elements = normalizeBoardElementFonts(p.elements)
              }
            })
            pagesRef.current = savedPages
            setPages(savedPages)
            const targetPage = savedPages[initialTargetIdx] || savedPages[0]
            currentPageIndexRef.current = initialTargetIdx < savedPages.length ? initialTargetIdx : 0
            setCurrentPageIndex(currentPageIndexRef.current)
            boardElementsRef.current = targetPage.elements || []
            nextYRef.current = targetPage.nextY || 140
            roughYRef.current = targetPage.roughY || 140

            excalidrawAPI.updateScene({
              elements: targetPage.elements || [],
              appState: {
                viewBackgroundColor: 'transparent',
                currentItemStrokeColor: INK_PRIMARY,
                currentItemFontFamily: BOARD_FONT_FAMILY,
                currentItemRoughness: 0,
                gridModeEnabled: true,
                zoom: { value: boardZoomRef.current },
                scrollX: 0,
                scrollY: 0,
              },
            })
            persistScene(targetPage.elements || [])
            boardInitializedRef.current = true
            return
          }

          // 2. Otherwise create initial fresh page skeleton only for reached concepts
          const initialPages: WhiteboardPage[] = []
          for (let p = 1; p <= reachedPagesCount; p++) {
            const conceptForPage = keyConcepts && keyConcepts[p - 1] ? keyConcepts[p - 1] : undefined
            const initialSkeleton = createHeaderSkeleton(p, conceptForPage)
            const initialElements = convertToExcalidrawElements(initialSkeleton)
            initialPages.push({
              id: p,
              elements: initialElements,
              nextY: 40,
              roughY: 140,
            })
          }

          pagesRef.current = initialPages
          setPages(initialPages)
          const chosenPage = initialPages[initialTargetIdx] || initialPages[0]
          currentPageIndexRef.current = initialTargetIdx < initialPages.length ? initialTargetIdx : 0
          setCurrentPageIndex(currentPageIndexRef.current)
          boardElementsRef.current = chosenPage.elements
          nextYRef.current = chosenPage.nextY
          roughYRef.current = chosenPage.roughY

          excalidrawAPI.updateScene({
            elements: chosenPage.elements,
            appState: {
              viewBackgroundColor: 'transparent',
              currentItemStrokeColor: INK_PRIMARY,
              currentItemFontFamily: BOARD_FONT_FAMILY,
              currentItemRoughness: 0,
              gridModeEnabled: true,
              zoom: { value: boardZoomRef.current },
              scrollX: 0,
              scrollY: 0,
            },
          })
          persistScene(chosenPage.elements)
          boardInitializedRef.current = true
        } catch (e) {
          console.error('Failed to initialize whiteboard:', e)
        }
      }

      initializeBoard()
    }, [excalidrawAPI, moduleId, moduleTitle])

    // Sync activeConceptIndex if parent resolves saved resume index after Excalidraw mounts
    useEffect(() => {
      if (!excalidrawAPI || typeof activeConceptIndex !== 'number' || activeConceptIndex < 0) return
      if (currentPageIndexRef.current !== activeConceptIndex) {
        const conceptTitle = keyConcepts?.[activeConceptIndex]
        goToPage(activeConceptIndex, conceptTitle)
      }
      // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [excalidrawAPI, activeConceptIndex])

    // Draw text in permanent notes column (using full available canvas width)
    const drawText = async (text: string, x = 60, customY?: number, color?: string): Promise<{ status: string }> => {
      const api = excalidrawAPIRef.current || excalidrawAPI
      if (!api || !text?.trim()) return { status: 'ignored_empty' }
      const clean = cleanChalkboardTypography(text.trim())
      if (checkIsRedundant(clean)) return { status: 'skipped_redundant' }
      const lowerKey = clean.toLowerCase()
      if (executedTextHistoryRef.current.has(lowerKey)) return { status: 'skipped_duplicate' }

      const y = customY !== undefined ? customY : getDynamicNextY(15)
      const availW = getAvailableContentWidthPx(y, false, x)
      const textFontSize = 23
      const lines = wrapTextToWidth(clean, textFontSize, availW)
      const lineHeight = 31
      const totalH = Math.max(36, lines.length * lineHeight)

      await checkAutoPageOverflow(totalH + 16)
      try {
        const { convertToExcalidrawElements } = await getExcalidrawModule()
        const chosenColor = resolveChalkColor(color, activeChalkColorRef.current)
        const joined = lines.join('\n')

        const newElements = convertToExcalidrawElements([
          {
            type: 'text',
            x,
            y,
            text: joined,
            fontSize: textFontSize,
            fontFamily: getBoardFontFamily(joined),
            strokeColor: chosenColor,
            customData: { isRough: false, problemScope: activeProblemKeyRef.current },
          },
        ])

        const currentElements = getCurrentElements()
        const merged = [...currentElements, ...newElements]
        updateCurrentPageElements(merged, y + totalH + 12)
        executedTextHistoryRef.current.add(lowerKey)
        notifyPositionChange('draw_text', clean)
        onNoteRecorded?.(clean)
        return { status: 'ok' }
      } catch (err) {
        console.error('drawText error:', err)
        return { status: 'error' }
      }
    }

    // Draw Section Title with Botanical Accent Underline (rendered once per page)
    const drawTitle = async (title: any, color?: string) => {
      const api = excalidrawAPIRef.current || excalidrawAPI
      if (!api) return
      const raw = typeof title === 'string' ? title : (title?.content || title?.text || title?.title || (title ? JSON.stringify(title) : ''))
      if (!raw?.trim()) return
      const rawClean = raw
        .replace(/^focus:\s*/i, '')
        .replace(/^concept\s*\d*:\s*/i, '')
        .replace(/^["'\[\(\{]+|["'\]\)\}]+$/g, '')
        .replace(/\s+/g, ' ')
        .trim()
      const clean = cleanChalkboardTypography(extractConciseTitleHeading(rawClean))
      if (!clean) return

      // Invariant: Never write Mastered or Concept Done as a title
      if (checkIsRedundant(clean) || /^(concept\s*\d*\s*)?(done|mastered|completed)\b[:\-]?/i.test(clean) || /\b(mastered)\b/i.test(clean)) {
        return
      }

      // Skip if identical to module title
      if (normalizeTitle(clean) === normalizeTitle(moduleTitle)) {
        return
      }

      // Check if current page already has a concept title (prevent duplicate second page header)
      const currentEls = getCurrentElements()
      const isSynthesisHeader = clean.toLowerCase().includes('chapter synthesis summary')
      const hasTitleOnCurrentPage = !isSynthesisHeader && currentEls.some(
        (el: any) => el.customData?.isTitle === true
      )
      if (hasTitleOnCurrentPage) {
        return
      }

      await checkAutoPageOverflow(65)
      try {
        const convertFn =
          convertElementsRef.current ||
          (await getExcalidrawModule()).convertToExcalidrawElements
        convertElementsRef.current = convertFn

        const startX = 60
        const startY = getDynamicNextY(16)
        const titleMaxWidth = Math.max(360, Math.min(760, containerCanvasWidthRef.current - 200))
        const titleFontSize = 26
        const titleLines = wrapTextToWidth(clean, titleFontSize, titleMaxWidth, 3)
        const titleText = titleLines.join('\n') || clean
        const titleHeight = Math.max(36, titleLines.length * 34)
        const underlineY = startY + titleHeight + 4
        const underlineWidth = Math.min(
          titleMaxWidth,
          Math.max(120, Math.ceil(Math.max(...(titleLines.length ? titleLines : [titleText]).map((l) => measureBoardText(l, titleFontSize)))))
        )
        nextYRef.current = Math.max(nextYRef.current, underlineY + 24)
        const titleColor = resolveChalkColor(color, INK_PRIMARY)
        const underlineColor = color ? titleColor : INK_BOTANICAL

        await playTypingEffect('Topic', titleLines.length ? titleLines : [titleText], titleColor, startX, startY, titleFontSize, 'none')

        const elements = convertFn([
          {
            type: 'text',
            x: startX,
            y: startY,
            text: titleText,
            fontSize: titleFontSize,
            fontFamily: getBoardFontFamily(titleText),
            strokeColor: titleColor,
            customData: { isRough: false, isTitle: true },
          },
          {
            type: 'line',
            x: startX,
            y: underlineY,
            points: [[0, 0], [underlineWidth, 0]],
            strokeColor: underlineColor,
            strokeWidth: 2.5,
            customData: { isRough: false, isTitle: true },
          },
        ])

        const current = getCurrentElements()
        const merged = [...current, ...elements]
        updateCurrentPageElements(merged, underlineY + 22)
        onNoteRecorded?.(`### ${clean}`)
      } catch (err) {
        console.error('drawTitle error:', err)
      }
    }

    // Draw Note with botanical indicator
    const drawNote = async (noteText: any, color?: string): Promise<{ status: string }> => {
      const api = excalidrawAPIRef.current || excalidrawAPI
      if (!api) return { status: 'ignored_empty' }
      const raw = typeof noteText === 'string' ? noteText : (noteText?.content || noteText?.text || noteText?.note || (noteText ? JSON.stringify(noteText) : ''))
      if (!raw?.trim()) return { status: 'ignored_empty' }
      const clean = cleanChalkboardTypography(raw.trim())
      if (checkIsRedundant(clean)) return { status: 'skipped_redundant' }
      if (isProblemStartText(clean)) advanceProblemScope()
      if (shouldSkipDuplicate('draw_note', clean)) return { status: 'skipped_duplicate' }

      const startX = 60
      const startY = getDynamicNextY(12)
      const noteFontSize = 21
      const availW = getAvailableContentWidthPx(startY, false, startX + 18)
      const lines = wrapTextToWidth(clean, noteFontSize, availW)
      if (!lines || lines.length === 0) return { status: 'ignored_empty' }
      const lineHeight = 29
      const totalH = Math.max(36, lines.length * lineHeight)

      await checkAutoPageOverflow(totalH + 16)
      try {
        const { convertToExcalidrawElements } = await getExcalidrawModule()
        const noteColor = resolveChalkColor(color, activeChalkColorRef.current)
        const bulletColor = color ? noteColor : INK_BOTANICAL
        const problemScope = activeProblemKeyRef.current

        await playTypingEffect('Note', lines, noteColor, startX, startY, noteFontSize, 'dot', bulletColor, 18)

        const fullNoteText = lines.join('\n')
        const committedElements = convertToExcalidrawElements([
          {
            type: 'ellipse',
            x: startX,
            y: startY + 8,
            width: 10,
            height: 10,
            strokeColor: bulletColor,
            backgroundColor: bulletColor,
            fillStyle: 'solid',
            customData: { isRough: false, problemScope },
          },
          {
            type: 'text',
            x: startX + 18,
            y: startY,
            text: fullNoteText,
            fontSize: noteFontSize,
            fontFamily: getBoardFontFamily(fullNoteText),
            strokeColor: noteColor,
            customData: { isRough: false, problemScope },
          },
        ])

        nextYRef.current = Math.max(nextYRef.current, startY + totalH + 12)
        updateCurrentPageElements([...getCurrentElements(), ...committedElements], startY + totalH + 12)

        notifyPositionChange('draw_note', clean)
        onNoteRecorded?.(`• ${clean}`)
        return { status: 'ok' }
      } catch (err) {
        console.error('drawNote error:', err)
        return { status: 'error' }
      }
    }

    // Draw Step / Derivation Line
    const drawStep = async (stepText: any, color?: string): Promise<{ status: string }> => {
      const api = excalidrawAPIRef.current || excalidrawAPI
      if (!api) return { status: 'ignored_empty' }
      const raw = typeof stepText === 'string' ? stepText : (stepText?.content || stepText?.text || stepText?.step || (stepText ? JSON.stringify(stepText) : ''))
      if (!raw?.trim()) return { status: 'ignored_empty' }
      const clean = cleanChalkboardTypography(raw.trim())
      if (checkIsRedundant(clean)) return { status: 'skipped_redundant' }
      if (isProblemStartText(clean)) advanceProblemScope()
      if (shouldSkipDuplicate('draw_step', clean)) return { status: 'skipped_duplicate' }

      // If step explicitly represents a final Boxed Answer, render inside a clean topper box
      if (/^(?:boxed\s*answer|final\s*answer)\s*[:\-]/i.test(clean)) {
        return await drawHighlightBox(clean, color || INK_BOTANICAL)
      }

      const startX = 60
      const startY = getDynamicNextY(14)
      const stepFontSize = 21
      const availW = getAvailableContentWidthPx(startY, false, startX)
      const dynamicCols = Math.max(40, Math.floor(availW / (stepFontSize * 0.48)))

      // Split multi-step strings at semicolons, pipes, or step delimiters cleanly
      const rawLines = formatChalkboardSteps(clean, dynamicCols)
      if (!rawLines || rawLines.length === 0) return { status: 'ignored_empty' }

      // Expand multi-equality chains only when a chain exceeds available width
      const lines: string[] = []
      for (const rl of rawLines) {
        const eqMatches = rl.match(/=/g)
        if (eqMatches && eqMatches.length >= 2 && measureBoardText(rl, stepFontSize) > availW - 24) {
          const firstEqIdx = rl.indexOf('=')
          const lhs = rl.slice(0, firstEqIdx).trim()
          const rhsParts = rl.slice(firstEqIdx + 1).split('=').map((p) => p.trim()).filter(Boolean)
          if (rhsParts.length >= 2) {
            lines.push(`${lhs} = ${rhsParts[0]}`)
            for (let j = 1; j < rhsParts.length; j++) {
              lines.push(`    = ${rhsParts[j]}`)
            }
            continue
          }
        }
        lines.push(...wrapTextToWidth(rl, stepFontSize, availW - 24))
      }

      const lineHeight = 29
      const totalH = Math.max(36, lines.length * lineHeight)

      await checkAutoPageOverflow(totalH + 20)
      try {
        const { convertToExcalidrawElements } = await getExcalidrawModule()
        const stepColor = resolveChalkColor(color, INK_SECONDARY)
        const stepFont = getBoardFontFamily(lines.join('\n'))
        const problemScope = activeProblemKeyRef.current

        const stepLines = lines.map((l, i) => {
          const trimmed = l.trim()
          const isStepHeader = /^(?:->|→|•|\*|Step\s*\d+|Step\s*[A-Za-z]|Case\s*\d+|Given|Formula|Theorem|Law|To\s+(?:Find|Prove|Evaluate|Calculate|Show)|Proof|Substitution|Calculation|Simplification|Verify|Conclusion|Observation|Inference|Apparatus|Model\s+Problem|Practice\s+Problem|Sample\s+Problem|Answer|Result|Hence|Therefore|\([ivxlcdm\d]+\)|\([a-z]\))\s*[:\.\-]?/i.test(trimmed)
          const body = trimmed.replace(/^(?:(?:->|→|•|\*)\s*)+/, '')
          if (trimmed.startsWith('=')) {
            return `      ${trimmed}`
          }
          if (i === 0 || isStepHeader) {
            return `•  ${body}`
          }
          return `    ${body}`
        })
        await playTypingEffect('Step', stepLines, stepColor, startX, startY, stepFontSize, 'none')

        const fullText = stepLines.join('\n')
        const stepEls = convertToExcalidrawElements([
          {
            type: 'text',
            x: startX,
            y: startY,
            text: fullText,
            fontSize: stepFontSize,
            fontFamily: stepFont,
            strokeColor: stepColor,
            customData: { isRough: false, problemScope },
          },
        ])
        const fullH = Math.max(30, stepLines.length * lineHeight)
        nextYRef.current = Math.max(nextYRef.current, startY + fullH + 16)
        updateCurrentPageElements([...getCurrentElements(), ...stepEls], startY + fullH + 16)

        executedTextHistoryRef.current.add(normalizeDedupeText(clean))
        notifyPositionChange('draw_step', clean)
        onNoteRecorded?.(`  -> ${clean}`)
        return { status: 'ok' }
      } catch (err) {
        console.error('drawStep error:', err)
        return { status: 'error' }
      }
    }

    // Draw Highlight Box / Governed Law / Formula in Coral Accent
    const drawHighlightBox = async (text: any, color?: string): Promise<{ status: string }> => {
      const api = excalidrawAPIRef.current || excalidrawAPI
      if (!api) return { status: 'ignored_empty' }
      const raw = typeof text === 'string' ? text : (text?.content || text?.text || text?.box || (text ? JSON.stringify(text) : ''))
      if (!raw?.trim()) return { status: 'ignored_empty' }
      const clean = cleanChalkboardTypography(raw.trim())
      if (checkIsRedundant(clean)) return { status: 'skipped_redundant' }
      if (shouldSkipDuplicate('draw_highlight_box', clean)) return { status: 'skipped_duplicate' }
      const boxFontSize = 21
      const boxWidth = Math.min(960, Math.max(460, getAvailableContentWidthPx(undefined, true, 60)))
      const lines = wrapTextToWidth(clean, boxFontSize, boxWidth - 36)
      const lineHeight = 29
      const textHeight = Math.max(1, lines.length) * lineHeight
      const boxHeight = Math.max(64, 16 + textHeight + 16)

      await checkAutoPageOverflow(boxHeight + 20)
      try {
        const { convertToExcalidrawElements } = await getExcalidrawModule()
        const startX = 60
        const startY = getDynamicNextY(16, true)
        nextYRef.current = Math.max(nextYRef.current, startY + boxHeight + 20)
        const boxStroke = resolveChalkColor(color, INK_CORAL)
        const boxBg = boxStroke === INK_CORAL ? INK_CORAL_SOFT : '#FAF8F4'
        const problemScope = activeProblemKeyRef.current

        const elements = convertToExcalidrawElements([
          {
            type: 'rectangle',
            x: startX,
            y: startY,
            width: boxWidth,
            height: boxHeight,
            strokeColor: boxStroke,
            backgroundColor: boxBg,
            fillStyle: 'solid',
            strokeWidth: 1.5,
            roundness: { type: 3 },
            customData: { isRough: false, problemScope },
          },
          {
            type: 'text',
            x: startX + 16,
            y: startY + 14,
            text: lines.join('\n'),
            fontSize: boxFontSize,
            fontFamily: getBoardFontFamily(lines.join('\n')),
            strokeColor: INK_PRIMARY,
            customData: { isRough: false, problemScope },
          },
        ])

        const current = getCurrentElements()
        const merged = [...current, ...elements]
        updateCurrentPageElements(merged, startY + boxHeight + 14)
        executedTextHistoryRef.current.add(normalizeDedupeText(clean))
        notifyPositionChange('draw_highlight_box', clean)
        onNoteRecorded?.(`**[Key Principle]**: ${clean}`)
        return { status: 'ok' }
      } catch (err) {
        console.error('drawHighlightBox error:', err)
        return { status: 'error' }
      }
    }

    // Draw Exam / Checkpoint Question Callout (Full Width, Crisp Layout)
    const drawQuestion = async (questionText: any, color?: string): Promise<{ status: string }> => {
      const api = excalidrawAPIRef.current || excalidrawAPI
      if (!api) return { status: 'ignored_empty' }
      const raw = typeof questionText === 'string' ? questionText : (questionText?.content || questionText?.text || questionText?.question || (questionText ? JSON.stringify(questionText) : ''))
      if (!raw?.trim()) return { status: 'ignored_empty' }
      const clean = cleanChalkboardTypography(raw.trim())
      if (shouldSkipDuplicate('draw_question', clean, 15000, '__any_scope__')) return { status: 'skipped_duplicate' }
      advanceProblemScope()
      const qFontSize = 21
      const qBoxWidth = Math.min(960, Math.max(460, getAvailableContentWidthPx(undefined, true, 60)))
      const lines = wrapTextToWidth(clean, qFontSize, qBoxWidth - 36)
      const lineHeight = 29
      const paddingTop = 36
      const textHeight = Math.max(1, lines.length) * lineHeight
      const paddingBottom = 20
      const qHeight = Math.max(82, paddingTop + textHeight + paddingBottom)

      await checkAutoPageOverflow(qHeight + 20)
      try {
        const { convertToExcalidrawElements } = await getExcalidrawModule()
        const startX = 60
        const startY = getDynamicNextY(16, true)
        nextYRef.current = Math.max(nextYRef.current, startY + qHeight + 20)
        const qStroke = resolveChalkColor(color, INK_CORAL)
        const problemScope = activeProblemKeyRef.current

        const exHeader = extractExerciseHeader(clean)
        const elements = convertToExcalidrawElements([
          {
            type: 'rectangle',
            x: startX,
            y: startY,
            width: qBoxWidth,
            height: qHeight,
            strokeColor: qStroke,
            backgroundColor: '#FFF8F6',
            fillStyle: 'solid',
            strokeWidth: 1.5,
            roundness: { type: 3 },
            customData: { isRough: false, problemScope },
          },
          {
            type: 'text',
            x: startX + 16,
            y: startY + 8,
            text: exHeader
              ? `${exHeader} — QUESTION:`
              : (/^\s*practice\s+(?:question|problem)\b/i.test(clean)
                  ? 'PRACTICE QUESTION:'
                  : 'CHECKPOINT QUESTION:'),
            fontSize: 15,
            fontFamily: BOARD_FONT_FAMILY,
            strokeColor: qStroke,
            customData: { isRough: false, problemScope },
          },
          {
            type: 'text',
            x: startX + 16,
            y: startY + 34,
            text: lines.join('\n'),
            fontSize: qFontSize,
            fontFamily: getBoardFontFamily(lines.join('\n')),
            strokeColor: INK_PRIMARY,
            customData: { isRough: false, problemScope },
          },
        ])

        activeQuestionRef.current = {
          text: clean,
          y: startY,
          height: qHeight,
          pageIndex: currentPageIndexRef.current,
        }
        pendingQuestionAwaitingStudentRef.current = true

        const current = getCurrentElements()
        const merged = [...current, ...elements]
        updateCurrentPageElements(merged, startY + qHeight + 14)
        executedTextHistoryRef.current.add(normalizeDedupeText(clean))
        notifyPositionChange('draw_question', clean)
        onNoteRecorded?.(`? **Question**: ${clean}`)
        return { status: 'ok' }
      } catch (err) {
        console.error('drawQuestion error:', err)
        return { status: 'error' }
      }
    }

    // Draw Student's Spoken Answer on Whiteboard
    const drawStudentAnswer = async (answerText: string, _isCorrect?: boolean, color?: string) => {
      if (!excalidrawAPI || !answerText?.trim()) return
      const clean = cleanChalkboardTypography(answerText.trim())

      // Deduplicate recent identical or redundant student responses within 30 seconds
      const cleanLower = clean.toLowerCase().replace(/^(?:student(?:'s)?\s*answer:?\s*)+/i, '').trim()
      if (lastDrawnStudentAnswerRef.current) {
        const prevLower = lastDrawnStudentAnswerRef.current.text.toLowerCase().replace(/^(?:student(?:'s)?\s*answer:?\s*)+/i, '').trim()
        const isRecent = Date.now() - lastDrawnStudentAnswerRef.current.time < 30000
        if (isRecent && (cleanLower === prevLower || cleanLower.includes(prevLower) || prevLower.includes(cleanLower))) {
          console.log('[Chalkboard] Skipping duplicate student answer render:', clean)
          return
        }
      }
      lastDrawnStudentAnswerRef.current = { text: clean, time: Date.now() }

      const ansFontSize = 20
      const ansBoxWidth = Math.min(960, Math.max(460, getAvailableContentWidthPx(undefined, true, 60)))
      const lines = wrapTextToWidth(`"${clean}"`, ansFontSize, ansBoxWidth - 36)
      const lineHeight = 28
      const paddingTop = 34
      const textHeight = Math.max(1, lines.length) * lineHeight
      const paddingBottom = 18
      const boxHeight = Math.max(76, paddingTop + textHeight + paddingBottom)

      await checkAutoPageOverflow(boxHeight + 18)
      try {
        const { convertToExcalidrawElements } = await getExcalidrawModule()
        const startX = 60
        const startY = getDynamicNextY(14, true)
        nextYRef.current = Math.max(nextYRef.current, startY + boxHeight + 18)
        const ansStroke = resolveChalkColor(color, INK_BLUE)

        const elements = convertToExcalidrawElements([
          {
            type: 'rectangle',
            x: startX,
            y: startY,
            width: ansBoxWidth,
            height: boxHeight,
            strokeColor: ansStroke,
            backgroundColor: '#F0F7FF',
            fillStyle: 'solid',
            strokeWidth: 1.5,
            roundness: { type: 3 },
            customData: { isRough: false },
          },
          {
            type: 'text',
            x: startX + 16,
            y: startY + 8,
            text: "STUDENT'S RESPONSE:",
            fontSize: 15,
            fontFamily: BOARD_FONT_FAMILY,
            strokeColor: ansStroke,
            customData: { isRough: false },
          },
          {
            type: 'text',
            x: startX + 16,
            y: startY + 32,
            text: lines.join('\n'),
            fontSize: ansFontSize,
            fontFamily: getBoardFontFamily(lines.join('\n')),
            strokeColor: INK_PRIMARY,
            customData: { isRough: false },
          },
        ])

        pendingQuestionAwaitingStudentRef.current = false
        const current = getCurrentElements()
        const merged = [...current, ...elements]
        updateCurrentPageElements(merged, startY + boxHeight + 14)
        notifyPositionChange('draw_student_answer', clean)
        onNoteRecorded?.(`**Student**: "${clean}"`)
      } catch (err) {
        console.error('drawStudentAnswer error:', err)
      }
    }

    // Draw Answer Verdict / Correction on Whiteboard
    const drawAnswerVerdict = async (verdictText: string, isCorrect?: boolean, color?: string) => {
      if (!excalidrawAPI || !verdictText?.trim()) return
      const clean = cleanChalkboardTypography(verdictText.trim())
      const looksCorrect =
        isCorrect === true ||
        /^(correct|spot on|perfect|exactly|well done|excellent|right|yes)\b/i.test(clean) ||
        /\b(correct|spot on|perfect|well done)\b/i.test(clean)
      const vFontSize = 20
      const vBoxWidth = Math.min(960, Math.max(460, getAvailableContentWidthPx(undefined, true, 60)))
      const lines = wrapTextToWidth(clean, vFontSize, vBoxWidth - 36)
      const lineHeight = 28
      const paddingTop = 34
      const textHeight = Math.max(1, lines.length) * lineHeight
      const paddingBottom = 18
      const boxHeight = Math.max(76, paddingTop + textHeight + paddingBottom)

      await checkAutoPageOverflow(boxHeight + 18)
      try {
        const { convertToExcalidrawElements } = await getExcalidrawModule()
        const startX = 60
        const startY = getDynamicNextY(14, true)
        nextYRef.current = Math.max(nextYRef.current, startY + boxHeight + 18)
        const vStroke = resolveChalkColor(
          color,
          looksCorrect ? INK_BOTANICAL : INK_CORAL
        )
        const vBg = looksCorrect ? '#F0FDF4' : '#FFF1F2'

        const elements = convertToExcalidrawElements([
          {
            type: 'rectangle',
            x: startX,
            y: startY,
            width: vBoxWidth,
            height: boxHeight,
            strokeColor: vStroke,
            backgroundColor: vBg,
            fillStyle: 'solid',
            strokeWidth: 1.5,
            roundness: { type: 3 },
            customData: { isRough: false },
          },
          {
            type: 'text',
            x: startX + 16,
            y: startY + 8,
            text: looksCorrect ? 'VERDICT: CORRECT & COMPLETE' : 'MODEL CORRECTION & REFINED ANSWER:',
            fontSize: 15,
            fontFamily: BOARD_FONT_FAMILY,
            strokeColor: vStroke,
            customData: { isRough: false },
          },
          {
            type: 'text',
            x: startX + 16,
            y: startY + 32,
            text: lines.join('\n'),
            fontSize: vFontSize,
            fontFamily: getBoardFontFamily(lines.join('\n')),
            strokeColor: INK_PRIMARY,
            customData: { isRough: false },
          },
        ])

        // Question resolved
        activeQuestionRef.current = null
        pendingQuestionAwaitingStudentRef.current = false

        const current = getCurrentElements()
        const merged = [...current, ...elements]
        updateCurrentPageElements(merged, startY + boxHeight + 14)
        notifyPositionChange('draw_answer_verdict', clean)
        onNoteRecorded?.(`**Verdict**: ${clean}`)
      } catch (err) {
        console.error('drawAnswerVerdict error:', err)
      }
    }

    // Draw Exam Question & Model Answer on Whiteboard
    const drawExamQuestion = async (
      question: string,
      modelAnswer?: string,
      marks?: string,
      color?: string
    ): Promise<{ status: string }> => {
      const api = excalidrawAPIRef.current || excalidrawAPI
      if (!api || !question?.trim()) return { status: 'ignored_empty' }
      if (shouldSkipDuplicate('draw_exam_question', question, 15000, '__any_scope__')) return { status: 'skipped_duplicate' }
      advanceProblemScope()

      // Support "question | model answer" in single string if modelAnswer omitted
      let qText = cleanChalkboardTypography(question.trim())
      let aText = cleanChalkboardTypography((modelAnswer || '').trim())
      if (!aText && qText.includes('|')) {
        const parts = qText.split('|').map((s) => s.trim())
        qText = cleanChalkboardTypography(parts[0])
        aText = cleanChalkboardTypography(parts.slice(1).join(' | ').replace(/^answer:\s*/i, ''))
      }

      const exBoxWidth = Math.min(960, Math.max(460, getAvailableContentWidthPx(undefined, true, 60)))
      const qLines = wrapTextToWidth(qText, 21, exBoxWidth - 40)
      const qLineHeight = 29
      const qTextHeight = qLines.length * qLineHeight
      let aLines: string[] = []
      let aTextHeight = 0
      if (aText) {
        aLines = wrapTextToWidth(aText, 20, exBoxWidth - 40)
        aTextHeight = aLines.length * 28
      }

      const cardHeight = 36 + qTextHeight + (aText ? 14 + 30 + aTextHeight : 0) + 24
      await checkAutoPageOverflow(cardHeight + 20)

      try {
        const { convertToExcalidrawElements } = await getExcalidrawModule()
        const startX = 60
        const startY = getDynamicNextY(16, true)
        const exStroke = resolveChalkColor(color, INK_AMBER)
        const problemScope = activeProblemKeyRef.current

        const exExamHeader = extractExerciseHeader(qText)
        const skeletons: any[] = [
          {
            type: 'rectangle',
            x: startX,
            y: startY,
            width: exBoxWidth,
            height: cardHeight,
            strokeColor: exStroke,
            backgroundColor: '#FDFCF7',
            fillStyle: 'solid',
            strokeWidth: 2,
            roundness: { type: 3 },
            customData: { isRough: false, problemScope },
          },
          {
            type: 'text',
            x: startX + 16,
            y: startY + 10,
            text: `${exExamHeader ? `${exExamHeader} • ` : ''}BOARD EXAM QUESTION ${marks ? `[${marks}]` : '[Typical Board Pattern]'}:`,
            fontSize: 15,
            fontFamily: BOARD_FONT_FAMILY,
            strokeColor: exStroke,
            customData: { isRough: false, problemScope },
          },
          {
            type: 'text',
            x: startX + 16,
            y: startY + 34,
            text: `Q: ${qLines.join('\n   ')}`,
            fontSize: 21,
            fontFamily: getBoardFontFamily(qLines.join('\n')),
            strokeColor: INK_PRIMARY,
            customData: { isRough: false, problemScope },
          },
        ]

        let curY = startY + 34 + qTextHeight + 14

        if (aText) {
          skeletons.push(
            {
              type: 'line',
              x: startX + 16,
              y: curY,
              points: [[0, 0], [exBoxWidth - 32, 0]],
              strokeColor: BORDER_SUBTLE,
              strokeWidth: 1,
              strokeStyle: 'dashed',
              customData: { isRough: false, problemScope },
            },
            {
              type: 'text',
              x: startX + 16,
              y: curY + 6,
              text: 'TOPPER MODEL ANSWER:',
              fontSize: 15,
              fontFamily: BOARD_FONT_FAMILY,
              strokeColor: INK_BOTANICAL,
              customData: { isRough: false, problemScope },
            },
            {
              type: 'text',
              x: startX + 16,
              y: curY + 30,
              text: `Ans: ${aLines.join('\n     ')}`,
              fontSize: 20,
              fontFamily: getBoardFontFamily(aLines.join('\n')),
              strokeColor: INK_PRIMARY,
              customData: { isRough: false, problemScope },
            }
          )
        }

        const elements = convertToExcalidrawElements(skeletons)
        if (!aText) {
          activeQuestionRef.current = {
            text: qText,
            y: startY,
            height: cardHeight,
            pageIndex: currentPageIndexRef.current,
          }
          pendingQuestionAwaitingStudentRef.current = true
        } else {
          activeQuestionRef.current = null
          pendingQuestionAwaitingStudentRef.current = false
        }
        const current = getCurrentElements()
        const merged = [...current, ...elements]
        updateCurrentPageElements(merged, startY + cardHeight + 16)
        executedTextHistoryRef.current.add(normalizeDedupeText(qText))
        notifyPositionChange('draw_exam_question', qText)
        onNoteRecorded?.(`**Exam Question**: ${qText}\n**Model Answer**: ${aText}`)
        return { status: 'ok' }
      } catch (err) {
        console.error('drawExamQuestion error:', err)
        return { status: 'error' }
      }
    }

    // Helper parser for custom shapes with dynamic sizing
    const parseShapeInput = (input: any): {
      shape: string
      width: number
      height: number
      radius?: number
      label?: string
      values?: Record<string, any>
      overwrite?: boolean
      color?: string
      fillColor?: string
    } => {
      if (typeof input === 'object' && input !== null) {
        const shape = String(input.shape || input.type || 'rectangle').toLowerCase().trim()
        const width = Number(input.width || input.w || input.dimension1 || input.length || 260)
        const height = Number(input.height || input.h || input.dimension2 || 140)
        const radius = input.radius !== undefined ? Number(input.radius) : undefined
        const values = input.values || (input.params ? input.params : undefined)
        const overwrite = Boolean(input.overwrite || input.replace || input.update)
        return {
          shape,
          width,
          height,
          radius,
          label: input.label || input.title || input.text || '',
          values: typeof values === 'object' ? values : undefined,
          overwrite,
          color: input.color,
          fillColor: input.fillColor || input.fill || input.bg,
        }
      }

      const str = String(input || '').trim()
      if (str.startsWith('{') && str.endsWith('}')) {
        try {
          const parsed = JSON.parse(str)
          return parseShapeInput(parsed)
        } catch { }
      }

      let shape = 'rectangle'
      let width = 260
      let height = 140
      let radius: number | undefined
      let label = ''
      let values: Record<string, any> | undefined
      let overwrite = false
      let color: string | undefined
      let fillColor: string | undefined

      const lower = str.toLowerCase()
      if (lower.includes('hemisphere')) shape = 'hemisphere'
      else if (lower.includes('sphere')) shape = 'sphere'
      else if (lower.includes('cone')) shape = 'cone'
      else if (lower.includes('cylinder')) shape = 'cylinder'
      else if (lower.includes('prism')) shape = 'prism'
      else if (lower.includes('pyramid')) shape = 'pyramid'
      else if (lower.includes('parallelogram')) shape = 'parallelogram'
      else if (lower.includes('trapezium') || lower.includes('trapezoid')) shape = 'trapezium'
      else if (lower.includes('number_line') || lower.includes('number line')) shape = 'number_line'
      else if (lower.includes('angle_arc') || lower.includes('angle arc')) shape = 'angle_arc'
      else if (lower.includes('circle')) shape = 'circle'
      else if (lower.includes('right_triangle') || lower.includes('right triangle')) shape = 'right_triangle'
      else if (lower.includes('triangle')) shape = 'triangle'
      else if (lower.includes('ellipse')) shape = 'ellipse'
      else if (lower.includes('cube') || lower.includes('cuboid') || lower.includes('box')) shape = 'cube'
      else if (lower.includes('square')) shape = 'square'
      else if (lower.includes('polygon')) shape = 'polygon'
      else if (lower.includes('arrow') || lower.includes('line')) shape = 'arrow'
      else if (lower.includes('rectangle')) shape = 'rectangle'

      if (lower.includes('overwrite=true') || lower.includes('replace=true')) overwrite = true

      const wMatch = str.match(/\b(?:width|w|length|len)[:=]\s*(\d+(?:\.\d+)?)/i)
      if (wMatch) width = parseFloat(wMatch[1])

      const hMatch = str.match(/\b(?:height|h|breadth|b)[:=]\s*(\d+(?:\.\d+)?)/i)
      if (hMatch) height = parseFloat(hMatch[1])

      const rMatch = str.match(/\b(?:radius|rad|r)[:=]\s*(\d+(?:\.\d+)?)/i)
      if (rMatch) radius = parseFloat(rMatch[1])

      const labelMatch = str.match(/\b(?:label|title|text)[:=]\s*(?:"([^"]+)"|'([^']+)'|([^|;\n]+))/i)
      if (labelMatch) label = (labelMatch[1] || labelMatch[2] || labelMatch[3] || '').trim()

      const colMatch = str.match(/\b(?:color|stroke)[:=]\s*([a-zA-Z#0-9]+)/i)
      if (colMatch) color = colMatch[1].trim()

      const fillMatch = str.match(/\b(?:fill|fillColor|bg)[:=]\s*([a-zA-Z#0-9]+)/i)
      if (fillMatch) fillColor = fillMatch[1].trim()

      if (!label && str.includes('|')) {
        const parts = str.split('|').map((p) => p.trim())
        if (parts.length > 1 && !parts[1].includes(':') && !parts[1].includes('=')) {
          label = parts[1]
        }
      }

      return { shape, width, height, radius, label, values, overwrite, color, fillColor }
    }

    // Draw Geometric Shape with Complete Size, Dimension & Label Control
    const drawShape = async (shapeInput: any) => {
      const api = excalidrawAPIRef.current || excalidrawAPI
      if (!api) return
      const { shape, width, height, radius, label, values, overwrite, color, fillColor } = parseShapeInput(shapeInput)
      const stroke = resolveChalkColor(color, INK_BOTANICAL)
      const resolvedFill = fillColor
        ? (fillColor.startsWith('#') || fillColor.startsWith('rgb') ? fillColor : `${resolveChalkColor(fillColor, INK_BOTANICAL)}22`)
        : (stroke === INK_CORAL ? INK_CORAL_SOFT : '#F0F6F2')
      const bg = resolvedFill
      const cleanLabel = label ? cleanChalkboardTypography(label) : ''

      const startX = 70
      let w = Math.min(Math.max(width, 40), 720)
      let h = Math.min(Math.max(height, 30), 450)
      if (shape === 'square') {
        w = Math.min(w, h)
        h = w
      }

      // Overwrite: remove previously drawn shape elements on current page if requested
      if (overwrite && boardElementsRef.current && boardElementsRef.current.length > 0) {
        boardElementsRef.current = boardElementsRef.current.filter((el: any) => el.customData?.isShapeFigure !== true)
      }

      await checkAutoPageOverflow(h + (label ? 60 : 30))

      try {
        const { convertToExcalidrawElements } = await getExcalidrawModule()
        const startY = getDynamicNextY(16, true)
        const skeletons: any[] = []

        if (shape === 'rectangle' || shape === 'square' || shape === 'box') {
          skeletons.push({
            type: 'rectangle',
            x: startX,
            y: startY,
            width: w,
            height: h,
            strokeColor: stroke,
            backgroundColor: bg,
            fillStyle: 'solid',
            strokeWidth: 2,
            roundness: { type: 3 },
            customData: { isRough: false, isShapeFigure: true, shapeType: shape, shapeLabel: label, shapeValues: values },
          })

          const lengthVal = values?.length || values?.width || values?.w || (label ? '' : 'Length (l)')
          const breadthVal = values?.height || values?.breadth || values?.h || (label ? '' : 'Breadth (b)')

          if (lengthVal) {
            skeletons.push({
              type: 'text',
              x: startX + Math.max(Math.floor(w / 2) - 45, 10),
              y: startY - 20,
              text: String(lengthVal),
              fontSize: 13,
              fontFamily: BOARD_FONT_FAMILY,
              strokeColor: INK_CORAL,
              customData: { isRough: false, isShapeFigure: true },
            })
          }

          if (breadthVal) {
            skeletons.push({
              type: 'text',
              x: startX + w + 8,
              y: startY + Math.floor(h / 2) - 8,
              text: String(breadthVal),
              fontSize: 13,
              fontFamily: BOARD_FONT_FAMILY,
              strokeColor: INK_CORAL,
              customData: { isRough: false, isShapeFigure: true },
            })
          }
        } else if (shape === 'circle') {
          const r = radius ? radius : Math.floor(Math.min(w, h) / 2)
          const diam = r * 2
          const radVal = values?.radius || values?.r || (radius ? `r = ${radius}` : 'Radius (r)')
          skeletons.push(
            {
              type: 'ellipse',
              x: startX,
              y: startY,
              width: diam,
              height: diam,
              strokeColor: stroke,
              backgroundColor: bg,
              fillStyle: 'solid',
              strokeWidth: 2,
              customData: { isRough: false, isShapeFigure: true, shapeType: shape, shapeLabel: label, shapeValues: values },
            },
            {
              type: 'ellipse',
              x: startX + r - 3,
              y: startY + r - 3,
              width: 6,
              height: 6,
              strokeColor: stroke,
              backgroundColor: stroke,
              fillStyle: 'solid',
              customData: { isRough: false, isShapeFigure: true },
            },
            {
              type: 'line',
              x: startX + r,
              y: startY + r,
              points: [[0, 0], [r, 0]],
              strokeColor: INK_CORAL,
              strokeWidth: 2,
              customData: { isRough: false, isShapeFigure: true },
            },
            {
              type: 'text',
              x: startX + r + Math.floor(r / 2) - 10,
              y: startY + r - 18,
              text: String(radVal),
              fontSize: 13,
              fontFamily: BOARD_FONT_FAMILY,
              strokeColor: INK_CORAL,
              customData: { isRough: false, isShapeFigure: true },
            }
          )
          w = diam
          h = diam
        } else if (shape === 'ellipse') {
          skeletons.push({
            type: 'ellipse',
            x: startX,
            y: startY,
            width: w,
            height: h,
            strokeColor: stroke,
            backgroundColor: bg,
            fillStyle: 'solid',
            strokeWidth: 2,
            customData: { isRough: false, isShapeFigure: true, shapeType: shape, shapeLabel: label, shapeValues: values },
          })
        } else if (shape === 'triangle' || shape === 'right_triangle') {
          const isRight = shape === 'right_triangle'
          const pts = isRight
            ? [[0, 0], [w, 0], [0, -h], [0, 0]]
            : [[0, 0], [w, 0], [Math.floor(w / 2), -h], [0, 0]]

          skeletons.push(
            {
              type: 'line',
              x: startX,
              y: startY + h,
              points: pts,
              strokeColor: stroke,
              strokeWidth: 2,
              backgroundColor: bg,
              fillStyle: 'solid',
              customData: { isRough: false, isShapeFigure: true, shapeType: shape, shapeLabel: label, shapeValues: values },
            },
            {
              type: 'text',
              x: startX - 14,
              y: startY + h + 2,
              text: values?.vertexA || 'A',
              fontSize: 13,
              fontFamily: BOARD_FONT_FAMILY,
              strokeColor: INK_CORAL,
              customData: { isRough: false, isShapeFigure: true },
            },
            {
              type: 'text',
              x: startX + w + 4,
              y: startY + h + 2,
              text: values?.vertexB || 'B',
              fontSize: 13,
              fontFamily: BOARD_FONT_FAMILY,
              strokeColor: INK_CORAL,
              customData: { isRough: false, isShapeFigure: true },
            },
            {
              type: 'text',
              x: isRight ? startX - 14 : startX + Math.floor(w / 2) - 6,
              y: startY - 14,
              text: values?.vertexC || 'C',
              fontSize: 13,
              fontFamily: BOARD_FONT_FAMILY,
              strokeColor: INK_CORAL,
              customData: { isRough: false, isShapeFigure: true },
            }
          )

          const baseVal = values?.base || values?.b || values?.length
          const perpVal = values?.height || values?.h || values?.perpendicular
          const hypVal = values?.hypotenuse || values?.hyp || values?.c

          if (baseVal) {
            skeletons.push({
              type: 'text',
              x: startX + Math.floor(w / 2) - 20,
              y: startY + h + 14,
              text: String(baseVal),
              fontSize: 12,
              fontFamily: BOARD_FONT_FAMILY,
              strokeColor: INK_PRIMARY,
              customData: { isRough: false, isShapeFigure: true },
            })
          }
          if (perpVal && isRight) {
            skeletons.push({
              type: 'text',
              x: startX - 45,
              y: startY + Math.floor(h / 2),
              text: String(perpVal),
              fontSize: 12,
              fontFamily: BOARD_FONT_FAMILY,
              strokeColor: INK_PRIMARY,
              customData: { isRough: false, isShapeFigure: true },
            })
          }
          if (hypVal && isRight) {
            skeletons.push({
              type: 'text',
              x: startX + Math.floor(w / 2) + 8,
              y: startY + Math.floor(h / 2) - 10,
              text: String(hypVal),
              fontSize: 12,
              fontFamily: BOARD_FONT_FAMILY,
              strokeColor: INK_CORAL,
              customData: { isRough: false, isShapeFigure: true },
            })
          }
        } else if (shape === 'cylinder') {
          const r = radius ? radius : Math.floor(w / 4)
          const cylW = r * 2
          const topH = Math.max(Math.floor(r * 0.6), 18)
          const cylHeightVal = values?.height || values?.h ? `Height (h) = ${values.height || values.h}` : 'Height (h)'
          skeletons.push(
            {
              type: 'ellipse',
              x: startX,
              y: startY + h - topH,
              width: cylW,
              height: topH * 2,
              strokeColor: stroke,
              backgroundColor: bg,
              fillStyle: 'solid',
              strokeWidth: 2,
              customData: { isRough: false, isShapeFigure: true, shapeType: shape, shapeLabel: label, shapeValues: values },
            },
            {
              type: 'line',
              x: startX,
              y: startY + topH,
              points: [[0, 0], [0, h - topH]],
              strokeColor: stroke,
              strokeWidth: 2,
              customData: { isRough: false, isShapeFigure: true },
            },
            {
              type: 'line',
              x: startX + cylW,
              y: startY + topH,
              points: [[0, 0], [0, h - topH]],
              strokeColor: stroke,
              strokeWidth: 2,
              customData: { isRough: false, isShapeFigure: true },
            },
            {
              type: 'ellipse',
              x: startX,
              y: startY,
              width: cylW,
              height: topH * 2,
              strokeColor: stroke,
              backgroundColor: bg,
              fillStyle: 'solid',
              strokeWidth: 2,
              customData: { isRough: false, isShapeFigure: true },
            },
            {
              type: 'text',
              x: startX + cylW + 12,
              y: startY + Math.floor(h / 2),
              text: cylHeightVal,
              fontSize: 12,
              fontFamily: BOARD_FONT_FAMILY,
              strokeColor: INK_MUTED,
              customData: { isRough: false, isShapeFigure: true },
            }
          )
          w = cylW
        } else if (shape === 'cube' || shape === 'cuboid') {
          const offset = 24
          skeletons.push(
            {
              type: 'rectangle',
              x: startX + offset,
              y: startY,
              width: w,
              height: h,
              strokeColor: BORDER_SUBTLE,
              strokeWidth: 1.5,
              strokeStyle: 'dashed',
              customData: { isRough: false, isShapeFigure: true, shapeType: shape, shapeLabel: label, shapeValues: values },
            },
            {
              type: 'rectangle',
              x: startX,
              y: startY + offset,
              width: w,
              height: h,
              strokeColor: stroke,
              backgroundColor: bg,
              fillStyle: 'solid',
              strokeWidth: 2,
              roundness: { type: 3 },
              customData: { isRough: false, isShapeFigure: true },
            },
            {
              type: 'line',
              x: startX,
              y: startY + offset,
              points: [[0, 0], [offset, -offset]],
              strokeColor: stroke,
              strokeWidth: 1.5,
              customData: { isRough: false, isShapeFigure: true },
            },
            {
              type: 'line',
              x: startX + w,
              y: startY + offset,
              points: [[0, 0], [offset, -offset]],
              strokeColor: stroke,
              strokeWidth: 1.5,
              customData: { isRough: false, isShapeFigure: true },
            },
            {
              type: 'line',
              x: startX + w,
              y: startY + offset + h,
              points: [[0, 0], [offset, -offset]],
              strokeColor: stroke,
              strokeWidth: 1.5,
              customData: { isRough: false, isShapeFigure: true },
            }
          )
        } else if (shape === 'polygon') {
          const sides = Math.min(Math.max(Number(values?.sides || values?.n || 5), 3), 12)
          const rPoly = Math.min(w, h) / 2
          const cx = rPoly
          const cy = rPoly
          const pts: [number, number][] = []
          for (let i = 0; i <= sides; i++) {
            const ang = (i % sides) * ((2 * Math.PI) / sides) - Math.PI / 2
            pts.push([Math.round(cx + rPoly * Math.cos(ang)), Math.round(cy + rPoly * Math.sin(ang))])
          }
          h = rPoly * 2
          skeletons.push({
            type: 'line',
            x: startX,
            y: startY,
            points: pts,
            strokeColor: stroke,
            backgroundColor: bg,
            fillStyle: 'solid',
            strokeWidth: 2,
            customData: { isRough: false, isShapeFigure: true, shapeType: shape, shapeLabel: label, shapeValues: values },
          })
        } else if (shape === 'parallelogram') {
          const slant = Math.round(Math.min(w * 0.22, 60))
          skeletons.push({
            type: 'line',
            x: startX,
            y: startY,
            points: [[slant, 0], [w, 0], [w - slant, h], [0, h], [slant, 0]],
            strokeColor: stroke,
            backgroundColor: bg,
            fillStyle: 'solid',
            strokeWidth: 2,
            customData: { isRough: false, isShapeFigure: true, shapeType: shape, shapeLabel: label, shapeValues: values },
          })
          const baseVal = values?.base || values?.b || ''
          const heightVal = values?.height || values?.h || ''
          if (heightVal) {
            skeletons.push({
              type: 'line',
              x: startX + slant,
              y: startY,
              points: [[0, 0], [0, h]],
              strokeColor: INK_CORAL,
              strokeStyle: 'dashed',
              strokeWidth: 1.5,
              customData: { isRough: false, isShapeFigure: true },
            })
            skeletons.push({
              type: 'text',
              x: startX + slant + 6,
              y: startY + Math.round(h / 2) - 8,
              text: String(heightVal),
              fontSize: 13,
              fontFamily: BOARD_FONT_FAMILY,
              strokeColor: INK_CORAL,
              customData: { isRough: false, isShapeFigure: true },
            })
          }
          if (baseVal) {
            skeletons.push({
              type: 'text',
              x: startX + Math.round(w / 2) - 30,
              y: startY + h + 4,
              text: String(baseVal),
              fontSize: 13,
              fontFamily: BOARD_FONT_FAMILY,
              strokeColor: INK_CORAL,
              customData: { isRough: false, isShapeFigure: true },
            })
          }
        } else if (shape === 'trapezium' || shape === 'trapezoid') {
          const inset = Math.round(Math.min(w * 0.22, 65))
          skeletons.push({
            type: 'line',
            x: startX,
            y: startY,
            points: [[inset, 0], [w - inset, 0], [w, h], [0, h], [inset, 0]],
            strokeColor: stroke,
            backgroundColor: bg,
            fillStyle: 'solid',
            strokeWidth: 2,
            customData: { isRough: false, isShapeFigure: true, shapeType: shape, shapeLabel: label, shapeValues: values },
          })
          skeletons.push({
            type: 'line',
            x: startX + inset,
            y: startY,
            points: [[0, 0], [0, h]],
            strokeColor: INK_CORAL,
            strokeStyle: 'dashed',
            strokeWidth: 1.5,
            customData: { isRough: false, isShapeFigure: true },
          })
          if (values?.a || values?.top) {
            skeletons.push({
              type: 'text',
              x: startX + Math.round(w / 2) - 18,
              y: startY - 20,
              text: String(values.a || values.top),
              fontSize: 13,
              fontFamily: BOARD_FONT_FAMILY,
              strokeColor: INK_CORAL,
              customData: { isRough: false, isShapeFigure: true },
            })
          }
          if (values?.b || values?.base) {
            skeletons.push({
              type: 'text',
              x: startX + Math.round(w / 2) - 18,
              y: startY + h + 4,
              text: String(values.b || values.base),
              fontSize: 13,
              fontFamily: BOARD_FONT_FAMILY,
              strokeColor: INK_CORAL,
              customData: { isRough: false, isShapeFigure: true },
            })
          }
        } else if (shape === 'cone') {
          const rx = Math.round(Math.min(w, 220))
          const ellipseH = Math.max(24, Math.round(rx * 0.28))
          const halfEll = Math.round(ellipseH / 2)
          skeletons.push(
            {
              type: 'ellipse',
              x: startX,
              y: startY + h - ellipseH,
              width: rx,
              height: ellipseH,
              strokeColor: stroke,
              backgroundColor: bg,
              fillStyle: 'solid',
              strokeWidth: 2,
              customData: { isRough: false, isShapeFigure: true, shapeType: shape, shapeLabel: label, shapeValues: values },
            },
            {
              type: 'line',
              x: startX,
              y: startY,
              points: [[0, h - halfEll], [Math.round(rx / 2), 0], [rx, h - halfEll]],
              strokeColor: stroke,
              strokeWidth: 2,
              customData: { isRough: false, isShapeFigure: true },
            },
            {
              type: 'line',
              x: startX + Math.round(rx / 2),
              y: startY,
              points: [[0, 0], [0, h - halfEll]],
              strokeColor: INK_CORAL,
              strokeStyle: 'dashed',
              strokeWidth: 1.5,
              customData: { isRough: false, isShapeFigure: true },
            },
            {
              type: 'line',
              x: startX + Math.round(rx / 2),
              y: startY + h - halfEll,
              points: [[0, 0], [Math.round(rx / 2), 0]],
              strokeColor: INK_CORAL,
              strokeStyle: 'dashed',
              strokeWidth: 1.5,
              customData: { isRough: false, isShapeFigure: true },
            }
          )
          skeletons.push(
            {
              type: 'text',
              x: startX + Math.round(rx / 2) + 6,
              y: startY + Math.round((h - halfEll) / 2) - 8,
              text: String(values?.height || values?.h || 'h'),
              fontSize: 13,
              fontFamily: BOARD_FONT_FAMILY,
              strokeColor: INK_CORAL,
              customData: { isRough: false, isShapeFigure: true },
            },
            {
              type: 'text',
              x: startX + Math.round(rx * 0.72),
              y: startY + h - halfEll - 18,
              text: String(values?.radius || values?.r || 'r'),
              fontSize: 13,
              fontFamily: BOARD_FONT_FAMILY,
              strokeColor: INK_CORAL,
              customData: { isRough: false, isShapeFigure: true },
            }
          )
        } else if (shape === 'sphere') {
          const r = radius ? radius : Math.floor(Math.min(w, h) / 2)
          const diam = r * 2
          h = diam
          skeletons.push(
            {
              type: 'ellipse',
              x: startX,
              y: startY,
              width: diam,
              height: diam,
              strokeColor: stroke,
              backgroundColor: bg,
              fillStyle: 'solid',
              strokeWidth: 2,
              customData: { isRough: false, isShapeFigure: true, shapeType: shape, shapeLabel: label, shapeValues: values },
            },
            {
              type: 'ellipse',
              x: startX,
              y: startY + Math.round(r - r * 0.28),
              width: diam,
              height: Math.max(18, Math.round(r * 0.56)),
              strokeColor: stroke,
              strokeStyle: 'dashed',
              strokeWidth: 1.5,
              customData: { isRough: false, isShapeFigure: true },
            },
            {
              type: 'line',
              x: startX + r,
              y: startY + r,
              points: [[0, 0], [r, 0]],
              strokeColor: INK_CORAL,
              strokeWidth: 2,
              customData: { isRough: false, isShapeFigure: true },
            },
            {
              type: 'text',
              x: startX + r + Math.round(r / 2) - 10,
              y: startY + r - 20,
              text: String(values?.radius || values?.r || 'r'),
              fontSize: 13,
              fontFamily: BOARD_FONT_FAMILY,
              strokeColor: INK_CORAL,
              customData: { isRough: false, isShapeFigure: true },
            }
          )
        } else if (shape === 'hemisphere') {
          const r = radius ? radius : Math.floor(Math.min(w, 220) / 2)
          const diam = r * 2
          const ellH = Math.max(22, Math.round(r * 0.42))
          const domePts: [number, number][] = []
          const steps = 18
          for (let i = 0; i <= steps; i++) {
            const ang = Math.PI + (i / steps) * Math.PI
            domePts.push([Math.round(r + r * Math.cos(ang)), Math.round(r + r * Math.sin(ang))])
          }
          h = r + Math.round(ellH / 2)
          skeletons.push(
            {
              type: 'line',
              x: startX,
              y: startY,
              points: domePts,
              strokeColor: stroke,
              strokeWidth: 2,
              customData: { isRough: false, isShapeFigure: true, shapeType: shape, shapeLabel: label, shapeValues: values },
            },
            {
              type: 'ellipse',
              x: startX,
              y: startY + r - Math.round(ellH / 2),
              width: diam,
              height: ellH,
              strokeColor: stroke,
              backgroundColor: bg,
              fillStyle: 'solid',
              strokeWidth: 2,
              customData: { isRough: false, isShapeFigure: true },
            },
            {
              type: 'line',
              x: startX + r,
              y: startY + r,
              points: [[0, 0], [r, 0]],
              strokeColor: INK_CORAL,
              strokeWidth: 2,
              customData: { isRough: false, isShapeFigure: true },
            },
            {
              type: 'text',
              x: startX + r + Math.round(r / 2) - 8,
              y: startY + r - 22,
              text: String(values?.radius || values?.r || 'r'),
              fontSize: 13,
              fontFamily: BOARD_FONT_FAMILY,
              strokeColor: INK_CORAL,
              customData: { isRough: false, isShapeFigure: true },
            }
          )
        } else if (shape === 'prism') {
          const pw = Math.min(w, 220)
          const ph = Math.min(h, 150)
          const dx = 48
          const dy = -28
          const apexX = Math.round(pw / 2)
          skeletons.push(
            {
              type: 'line',
              x: startX,
              y: startY + 28,
              points: [[apexX, 0], [pw, ph], [0, ph], [apexX, 0]],
              strokeColor: stroke,
              backgroundColor: bg,
              fillStyle: 'solid',
              strokeWidth: 2,
              customData: { isRough: false, isShapeFigure: true, shapeType: shape, shapeLabel: label, shapeValues: values },
            },
            {
              type: 'line',
              x: startX + dx,
              y: startY + 28 + dy,
              points: [[apexX, 0], [pw, ph], [0, ph], [apexX, 0]],
              strokeColor: stroke,
              strokeStyle: 'dashed',
              strokeWidth: 1.5,
              customData: { isRough: false, isShapeFigure: true },
            },
            {
              type: 'line',
              x: startX + apexX,
              y: startY + 28,
              points: [[0, 0], [dx, dy]],
              strokeColor: stroke,
              strokeWidth: 2,
              customData: { isRough: false, isShapeFigure: true },
            },
            {
              type: 'line',
              x: startX + pw,
              y: startY + 28 + ph,
              points: [[0, 0], [dx, dy]],
              strokeColor: stroke,
              strokeWidth: 2,
              customData: { isRough: false, isShapeFigure: true },
            }
          )
          h = ph + 28
        } else if (shape === 'pyramid') {
          const bw = Math.min(w, 220)
          const bh = Math.min(h, 160)
          const apexX = Math.round(bw * 0.55)
          const baseInset = 36
          const baseBackY = Math.round(bh * 0.72)
          skeletons.push(
            {
              type: 'line',
              x: startX,
              y: startY,
              points: [[baseInset, baseBackY], [bw, baseBackY], [bw - baseInset, bh], [0, bh], [baseInset, baseBackY]],
              strokeColor: stroke,
              backgroundColor: bg,
              fillStyle: 'solid',
              strokeWidth: 2,
              customData: { isRough: false, isShapeFigure: true, shapeType: shape, shapeLabel: label, shapeValues: values },
            },
            {
              type: 'line',
              x: startX,
              y: startY,
              points: [[0, bh], [apexX, 0], [bw - baseInset, bh]],
              strokeColor: stroke,
              strokeWidth: 2,
              customData: { isRough: false, isShapeFigure: true },
            },
            {
              type: 'line',
              x: startX,
              y: startY,
              points: [[bw, baseBackY], [apexX, 0], [baseInset, baseBackY]],
              strokeColor: stroke,
              strokeStyle: 'dashed',
              strokeWidth: 1.5,
              customData: { isRough: false, isShapeFigure: true },
            }
          )
          h = bh
        } else if (shape === 'number_line') {
          const lineW = Math.min(Math.max(w, 260), 560)
          const minVal = Number(values?.min ?? -5)
          const maxVal = Number(values?.max ?? 5)
          const span = Math.max(1, maxVal - minVal)
          const ticks = Math.min(span, 12)
          skeletons.push({
            type: 'arrow',
            x: startX,
            y: startY + 26,
            points: [[0, 0], [lineW, 0]],
            startArrowhead: 'arrow',
            endArrowhead: 'arrow',
            strokeColor: stroke,
            strokeWidth: 2,
            customData: { isRough: false, isShapeFigure: true, shapeType: shape, shapeLabel: label, shapeValues: values },
          })
          for (let i = 0; i <= ticks; i++) {
            const tx = startX + 24 + Math.round(((lineW - 48) * i) / ticks)
            const tickVal = Math.round((minVal + (span * i) / ticks) * 10) / 10
            skeletons.push(
              {
                type: 'line',
                x: tx,
                y: startY + 18,
                points: [[0, 0], [0, 16]],
                strokeColor: stroke,
                strokeWidth: 1.5,
                customData: { isRough: false, isShapeFigure: true },
              },
              {
                type: 'text',
                x: tx - 6,
                y: startY + 38,
                text: String(tickVal),
                fontSize: 12,
                fontFamily: BOARD_FONT_FAMILY,
                strokeColor: INK_PRIMARY,
                customData: { isRough: false, isShapeFigure: true },
              }
            )
          }
          h = 62
        } else if (shape === 'angle_arc') {
          const rayLen = Math.min(w, 220)
          const deg = Math.min(Math.max(Number(values?.angle || 45), 15), 150)
          const rad = (deg * Math.PI) / 180
          const vx = startX + 24
          const vy = startY + Math.round(h * 0.85)
          const arcR = 46
          const arcPts: [number, number][] = []
          for (let i = 0; i <= 12; i++) {
            const a = -(i / 12) * rad
            arcPts.push([Math.round(arcR * Math.cos(a)), Math.round(arcR * Math.sin(a))])
          }
          skeletons.push(
            {
              type: 'arrow',
              x: vx,
              y: vy,
              points: [[0, 0], [rayLen, 0]],
              strokeColor: stroke,
              strokeWidth: 2,
              customData: { isRough: false, isShapeFigure: true, shapeType: shape, shapeLabel: label, shapeValues: values },
            },
            {
              type: 'arrow',
              x: vx,
              y: vy,
              points: [[0, 0], [Math.round(rayLen * Math.cos(-rad)), Math.round(rayLen * Math.sin(-rad))]],
              strokeColor: stroke,
              strokeWidth: 2,
              customData: { isRough: false, isShapeFigure: true },
            },
            {
              type: 'line',
              x: vx,
              y: vy,
              points: arcPts,
              strokeColor: INK_CORAL,
              strokeWidth: 2,
              customData: { isRough: false, isShapeFigure: true },
            },
            {
              type: 'text',
              x: vx + arcR + 10,
              y: vy - Math.round((arcR * Math.sin(rad)) / 2) - 10,
              text: String(values?.label || `${deg}°`),
              fontSize: 14,
              fontFamily: BOARD_FONT_FAMILY,
              strokeColor: INK_CORAL,
              customData: { isRough: false, isShapeFigure: true },
            }
          )
        } else if (shape === 'arrow' || shape === 'line') {
          skeletons.push({
            type: 'arrow',
            x: startX,
            y: startY + 15,
            points: [[0, 0], [w, 0]],
            strokeColor: stroke,
            strokeWidth: 3,
            customData: { isRough: false, isShapeFigure: true, shapeType: shape, shapeLabel: label, shapeValues: values },
          })
          h = 30
        }

        if (cleanLabel) {
          skeletons.push({
            type: 'text',
            x: startX,
            y: startY + h + 14,
            text: cleanLabel,
            fontSize: 15,
            fontFamily: BOARD_FONT_FAMILY,
            strokeColor: INK_PRIMARY,
            customData: { isRough: false },
          })
        }

        const elements = convertToExcalidrawElements(skeletons)
        const current = getCurrentElements()
        const merged = [...current, ...elements]
        updateCurrentPageElements(merged, startY + h + (cleanLabel ? 42 : 24))
        onNoteRecorded?.(`[Shape: ${shape}] ${cleanLabel || `${w}x${h}`}`)
      } catch (err) {
        console.error('drawShape error:', err)
      }
    }

    // Universal Topic-Adaptive Flowchart & Structural Diagram Engine (Mermaid.js primary, Excalidraw fallback)
    const drawFlowchart = async (flowText: string, color?: string) => {
      const api = excalidrawAPIRef.current || excalidrawAPI
      if (!api || !flowText?.trim()) return
      if (shouldSkipDuplicate('draw_flowchart', flowText)) return
      const rawText = flowText.trim()

      try {
        const { svg, diagramKind } = await renderMermaidToSvg(rawText)
        const kindTitle =
          diagramKind === 'mindmap'
            ? 'Concept Mindmap'
            : diagramKind === 'erDiagram'
              ? 'Entity-Relationship Diagram'
              : diagramKind === 'timeline'
                ? 'Timeline'
                : diagramKind === 'sequenceDiagram'
                  ? 'Sequence & Interaction Flow'
                  : diagramKind.startsWith('stateDiagram')
                    ? 'State Transition Diagram'
                    : rawText.toLowerCase().startsWith('cycle:')
                      ? 'Process Cycle'
                      : 'Flowchart'
        await drawSvgDiagram(kindTitle, svg, `mermaid:${diagramKind}`, false)
        onNoteRecorded?.(`[Mermaid ${diagramKind}]: ${rawText.slice(0, 180)}`)
        return
      } catch (mermaidErr) {
        console.warn('[drawFlowchart] Mermaid render failed, falling back to Excalidraw layout:', mermaidErr)
      }

      const isCycle = rawText.toLowerCase().startsWith('cycle:') || rawText.toLowerCase().includes('[cycle]')
      const cleanText = rawText
        .replace(/^(?:flowchart|graph)\s+(?:TD|TB|BT|RL|LR)\s*/i, '')
        .replace(/^cycle:\s*/i, '')
        .replace(/\[cycle\]/gi, '')
        .trim()
      if (!cleanText) return

      const hasMultiStatements = cleanText.includes(';') || cleanText.includes('\n')
      const hasBranches = cleanText.includes('|') && (cleanText.includes('->') || cleanText.includes('=>'))

      try {
        const { convertToExcalidrawElements } = await getExcalidrawModule()
        const flowColor = resolveChalkColor(color, INK_BOTANICAL)
        const skeletons: any[] = []

        if (hasMultiStatements || hasBranches) {
          // --- HIERARCHICAL BRANCHING TREE FLOWCHART ---
          // Format e.g. "Root -> Branch A | Branch B; Branch A -> Sub 1 | Sub 2"
          const statements = cleanText.split(/;|\n/).map((s) => s.trim()).filter(Boolean)
          const parentChildMap: Map<string, string[]> = new Map()
          const allNodes = new Set<string>()
          const nonRootNodes = new Set<string>()

          statements.forEach((stmt) => {
            const parts = stmt.split(/->|=>/).map((s) => s.trim())
            if (parts.length >= 2) {
              const parent = parts[0]
              const children = parts[1].split('|').map((c) => c.trim()).filter(Boolean)
              allNodes.add(parent)
              if (!parentChildMap.has(parent)) {
                parentChildMap.set(parent, [])
              }
              children.forEach((c) => {
                allNodes.add(c)
                nonRootNodes.add(c)
                parentChildMap.get(parent)!.push(c)
              })
            }
          })

          // Determine root nodes
          let roots = Array.from(allNodes).filter((n) => !nonRootNodes.has(n))
          if (roots.length === 0 && allNodes.size > 0) {
            roots = [Array.from(allNodes)[0]]
          }

          // Build levels
          const levels: string[][] = []
          const visited = new Set<string>()
          let currentLevel = [...roots]

          while (currentLevel.length > 0 && levels.length < 5) {
            levels.push(currentLevel)
            currentLevel.forEach((n) => visited.add(n))
            const nextLevel: string[] = []
            currentLevel.forEach((parent) => {
              const children = parentChildMap.get(parent) || []
              children.forEach((child) => {
                if (!visited.has(child) && !nextLevel.includes(child)) {
                  nextLevel.push(child)
                }
              })
            })
            currentLevel = nextLevel
          }

          // Fallback if some nodes were not placed
          allNodes.forEach((n) => {
            if (!visited.has(n)) {
              if (levels.length > 0) levels[levels.length - 1].push(n)
              else levels.push([n])
            }
          })

          const boxH = 38
          const levelGap = 42
          const estimatedHeight = Math.max(90, levels.length * (boxH + levelGap) + 20)
          await checkAutoPageOverflow(estimatedHeight)

          const startY = getDynamicNextY(16, true)
          const nodePositions: Map<string, { x: number; y: number; w: number; h: number }> = new Map()
          const canvasWidth = 720
          const startX = 60

          levels.forEach((lvlNodes, lvlIdx) => {
            const rowY = startY + lvlIdx * (boxH + levelGap)
            const count = lvlNodes.length
            const slotWidth = (canvasWidth - startX) / Math.max(1, count)

            lvlNodes.forEach((nodeLabel, nodeIdx) => {
              const w = Math.min(Math.max(110, nodeLabel.length * 8 + 20), slotWidth - 16)
              const boxX = startX + nodeIdx * slotWidth + (slotWidth - w) / 2
              nodePositions.set(nodeLabel, { x: boxX, y: rowY, w, h: boxH })

              // Node box
              skeletons.push(
                {
                  type: 'rectangle',
                  x: boxX,
                  y: rowY,
                  width: w,
                  height: boxH,
                  strokeColor: flowColor,
                  backgroundColor: lvlIdx === 0 ? '#E8F3EC' : '#F4F9F6',
                  fillStyle: 'solid',
                  strokeWidth: lvlIdx === 0 ? 2 : 1.5,
                  roundness: { type: 3 },
                  customData: { isRough: false },
                },
                {
                  type: 'text',
                  x: boxX + 8,
                  y: rowY + 10,
                  text: nodeLabel,
                  fontSize: lvlIdx === 0 ? 13 : 12,
                  fontFamily: getBoardFontFamily(nodeLabel),
                  strokeColor: INK_PRIMARY,
                  customData: { isRough: false },
                }
              )
            })
          })

          // Draw connecting arrows from parents to children
          parentChildMap.forEach((children, parent) => {
            const pPos = nodePositions.get(parent)
            if (!pPos) return
            children.forEach((child) => {
              const cPos = nodePositions.get(child)
              if (!cPos) return
              const pCenterX = pPos.x + pPos.w / 2
              const pBottomY = pPos.y + pPos.h
              const cCenterX = cPos.x + cPos.w / 2
              const cTopY = cPos.y

              skeletons.push({
                type: 'arrow',
                x: pCenterX,
                y: pBottomY,
                points: [
                  [0, 0],
                  [0, 16],
                  [cCenterX - pCenterX, 16],
                  [cCenterX - pCenterX, cTopY - pBottomY],
                ],
                strokeColor: flowColor,
                strokeWidth: 1.8,
                customData: { isRough: false },
              })
            })
          })

          // If cycle, draw loopback arrow from last level back to root
          if (isCycle && levels.length > 1) {
            const lastLvl = levels[levels.length - 1]
            const firstRoot = roots[0]
            const lastPos = nodePositions.get(lastLvl[lastLvl.length - 1])
            const rootPos = nodePositions.get(firstRoot)
            if (lastPos && rootPos) {
              skeletons.push({
                type: 'arrow',
                x: lastPos.x + lastPos.w / 2,
                y: lastPos.y + lastPos.h,
                points: [
                  [0, 0],
                  [0, 18],
                  [rootPos.x - lastPos.x, 18],
                  [rootPos.x - lastPos.x, -(lastPos.y - rootPos.y)],
                ],
                strokeColor: flowColor,
                strokeWidth: 1.5,
                strokeStyle: 'dashed',
                customData: { isRough: false },
              })
            }
          }

          const elements = convertToExcalidrawElements(skeletons)
          const current = getCurrentElements()
          const merged = [...current, ...elements]
          updateCurrentPageElements(merged, startY + estimatedHeight)
          onNoteRecorded?.(`[Hierarchy Flowchart]: ${statements.join(' | ')}`)
        } else {
          // --- LINEAR PIPELINE FLOWCHART WITH MULTI-ROW WRAPPING ---
          const steps = cleanText.split(/->|=>/).map((s) => s.trim()).filter(Boolean)
          if (steps.length === 0) return

          const maxBoxesPerRow = 3
          const numRows = Math.ceil(steps.length / maxBoxesPerRow)
          const estimatedHeight = Math.max(70, numRows * 76 + 20)
          await checkAutoPageOverflow(estimatedHeight)

          const startY = getDynamicNextY(16, true)
          nextYRef.current = Math.max(nextYRef.current, startY + 180)
          const rowPositions: { x: number; y: number; w: number; h: number }[] = []

          steps.forEach((st, i) => {
            const rowIdx = Math.floor(i / maxBoxesPerRow)
            const colIdx = i % maxBoxesPerRow
            const w = Math.min(210, Math.max(120, st.length * 8.5 + 24))
            const h = 36
            const boxX = 60 + colIdx * (210 + 28)
            const boxY = startY + rowIdx * (h + 38)

            rowPositions.push({ x: boxX, y: boxY, w, h })

            skeletons.push(
              {
                type: 'rectangle',
                x: boxX,
                y: boxY,
                width: w,
                height: h,
                strokeColor: flowColor,
                backgroundColor: '#F0F6F2',
                fillStyle: 'solid',
                strokeWidth: 1.5,
                roundness: { type: 3 },
                customData: { isRough: false },
              },
              {
                type: 'text',
                x: boxX + 10,
                y: boxY + 10,
                text: st,
                fontSize: 15,
                fontFamily: getBoardFontFamily(st),
                strokeColor: INK_PRIMARY,
                customData: { isRough: false },
              }
            )

            // Connecting arrow to next step
            if (i < steps.length - 1) {
              const nextRowIdx = Math.floor((i + 1) / maxBoxesPerRow)
              if (nextRowIdx === rowIdx) {
                // Horizontal arrow to next box in same row
                skeletons.push({
                  type: 'arrow',
                  x: boxX + w,
                  y: boxY + Math.floor(h / 2),
                  points: [[0, 0], [22, 0]],
                  strokeColor: flowColor,
                  strokeWidth: 2,
                  customData: { isRough: false },
                })
              } else {
                // Row wrap: downward connector arrow to next row
                skeletons.push({
                  type: 'arrow',
                  x: boxX + Math.floor(w / 2),
                  y: boxY + h,
                  points: [
                    [0, 0],
                    [0, 20],
                    [-colIdx * (210 + 28), 20],
                    [-colIdx * (210 + 28), 38],
                  ],
                  strokeColor: flowColor,
                  strokeWidth: 2,
                  customData: { isRough: false },
                })
              }
            }
          })

          // If cycle, draw curved return arrow from last step back to first step
          if (isCycle && rowPositions.length > 1) {
            const lastPos = rowPositions[rowPositions.length - 1]
            const firstPos = rowPositions[0]
            skeletons.push({
              type: 'arrow',
              x: lastPos.x + Math.floor(lastPos.w / 2),
              y: lastPos.y + lastPos.h,
              points: [
                [0, 0],
                [0, 18],
                [firstPos.x - lastPos.x, 18],
                [firstPos.x - lastPos.x, -(lastPos.y - firstPos.y)],
              ],
              strokeColor: flowColor,
              strokeWidth: 1.5,
              strokeStyle: 'dashed',
              customData: { isRough: false },
            })
          }

          const elements = convertToExcalidrawElements(skeletons)
          const current = getCurrentElements()
          const merged = [...current, ...elements]
          updateCurrentPageElements(merged, startY + estimatedHeight)
          onNoteRecorded?.(`[Flow${isCycle ? ' Cycle' : ''}]: ${steps.join(' -> ')}`)
        }
      } catch (err) {
        console.error('drawFlowchart error:', err)
      }
    }

    // Universal Responsive & Auto-Wrapping Whiteboard Table Renderer
    const drawTable = async (tableStr: string) => {
      const api = excalidrawAPIRef.current || excalidrawAPI
      if (!api || !tableStr?.trim()) return
      if (shouldSkipDuplicate('draw_table', tableStr)) return
      try {
        const { convertToExcalidrawElements } = await getExcalidrawModule()
        const startX = 60
        const totalTableWidth = Math.min(940, Math.max(520, getAvailableContentWidthPx(undefined, true, 60)))

        // 1. Robust multiformat row parser: handles '||', '\n', and markdown table syntax
        const rawLines = tableStr.includes('||')
          ? tableStr.split('||')
          : tableStr.split(/\r?\n/)

        const rows: string[][] = []
        for (const line of rawLines) {
          const trimmed = line.trim()
          if (!trimmed) continue
          // Skip markdown divider rows like |---|---| or |:---:|
          if (/^\|?[\s\-:]+(\|[\s\-:]+)+\|?$/.test(trimmed)) continue

          // Remove leading and trailing pipe if present
          const cleanLine = trimmed.replace(/^\|/, '').replace(/\|$/, '')
          const cells = cleanLine.split('|').map((c) => c.trim())
          if (cells.some((c) => c.length > 0)) {
            rows.push(cells)
          }
        }

        if (rows.length === 0) return

        const numCols = Math.max(...rows.map((r) => r.length), 1)
        const colWidth = Math.floor(totalTableWidth / numCols)

        // 2. Measure and pre-wrap all cells using exact pixel width, computing dynamic row heights
        const wrappedRows: { cellText: string; lines: string[] }[][] = []
        const rowHeights: number[] = []

        rows.forEach((row, rowIdx) => {
          let maxLinesInRow = 1
          const wrappedCells: { cellText: string; lines: string[] }[] = []
          const cellFont = rowIdx === 0 ? 18 : 17

          // Pad row to have numCols
          for (let colIdx = 0; colIdx < numCols; colIdx++) {
            const rawCell = row[colIdx] || ''
            const lines = rawCell ? wrapTextToWidth(rawCell, cellFont, Math.max(70, colWidth - 20)) : ['-']
            if (lines.length > maxLinesInRow) {
              maxLinesInRow = lines.length
            }
            wrappedCells.push({ cellText: rawCell, lines })
          }

          wrappedRows.push(wrappedCells)
          const dynamicHeight = Math.max(44, 18 + maxLinesInRow * 24)
          rowHeights.push(dynamicHeight)
        })

        const totalTableHeight = rowHeights.reduce((a, b) => a + b, 0)
        await checkAutoPageOverflow(totalTableHeight + 24)
        const startY = getDynamicNextY(16, true)
        nextYRef.current = Math.max(nextYRef.current, startY + totalTableHeight + 24)

        const skeletons: any[] = []
        let currentY = startY

        wrappedRows.forEach((row, rowIdx) => {
          const isHeader = rowIdx === 0
          const currentRowHeight = rowHeights[rowIdx]

          row.forEach((cellData, colIdx) => {
            const x = startX + colIdx * colWidth

            // Cell background box
            skeletons.push({
              type: 'rectangle',
              x,
              y: currentY,
              width: colWidth,
              height: currentRowHeight,
              strokeColor: isHeader ? INK_BOTANICAL : '#D5D2C8',
              backgroundColor: isHeader ? '#EBF2ED' : rowIdx % 2 === 1 ? '#FFFFFF' : '#FAF9F6',
              fillStyle: 'solid',
              strokeWidth: isHeader ? 1.5 : 1,
              customData: { isRough: false },
            })

            // Wrapped cell text
            const cellStr = cellData.lines.join('\n')
            skeletons.push({
              type: 'text',
              x: x + 10,
              y: currentY + 8,
              text: cellStr,
              fontSize: isHeader ? 18 : 17,
              fontFamily: getBoardFontFamily(cellStr),
              strokeColor: isHeader ? INK_PRIMARY : '#2E302D',
              customData: { isRough: false },
            })
          })

          currentY += currentRowHeight
        })

        const elements = convertToExcalidrawElements(skeletons)
        const current = getCurrentElements()
        const merged = [...current, ...elements]
        updateCurrentPageElements(merged, currentY + 20)
        onNoteRecorded?.(`[Table]: ${rows[0]?.join(' | ')}`)
      } catch (err) {
        console.error('drawTable error:', err)
      }
    }

    // Universal 2D Geometry & Shapes on Whiteboard (Mathematics, Physics, Engineering)
    const drawGeometry = async (geomStr: string) => {
      const api = excalidrawAPIRef.current || excalidrawAPI
      if (!api || !geomStr?.trim()) return
      return drawShape(geomStr)
    }

    // Draw Working Calculations in unified board flow
    const drawRoughWork = async (workText: any, color?: string) => {
      const api = excalidrawAPIRef.current || excalidrawAPI
      if (!api) return
      const raw = typeof workText === 'string' ? workText : (workText?.content || workText?.text || workText?.work || (workText ? JSON.stringify(workText) : ''))
      if (!raw?.trim()) return
      const clean = cleanChalkboardTypography(raw.trim())
      await checkAutoPageOverflow(46)
      try {
        const { convertToExcalidrawElements } = await getExcalidrawModule()
        const startX = 60
        const startY = getDynamicNextY(12)
        const roughColor = resolveChalkColor(color, INK_AMBER)

        const elements = convertToExcalidrawElements([
          {
            id: `work_${Date.now()}_${Math.random().toString(36).substr(2, 4)}`,
            type: 'text',
            x: startX,
            y: startY,
            text: `[Working]: ${clean}`,
            fontSize: 18,
            fontFamily: getBoardFontFamily(clean),
            strokeColor: roughColor,
            customData: { isRough: false, problemScope: activeProblemKeyRef.current },
          },
        ])

        const current = getCurrentElements()
        const merged = [...current, ...elements]
        updateCurrentPageElements(merged, startY + 36)
        onNoteRecorded?.(`  [Working]: ${clean}`)
      } catch (err) {
        console.error('drawRoughWork error:', err)
      }
    }

    // Clear Working / Scratch calculations
    const clearRough = async () => {
      if (!excalidrawAPI) return
      try {
        const current = getCurrentElements()
        const filtered = current.filter(
          (el: any) => !el.id?.startsWith('work_') && !el.id?.startsWith('rough_')
        )
        updateCurrentPageElements(filtered, nextYRef.current)
      } catch (err) {
        console.error('clearRough error:', err)
      }
    }

    // Live AI Chalk Highlighter: Highlight Word / Sentence on Whiteboard
    const highlightText = async (text: string, color?: string): Promise<boolean> => {
      if (!excalidrawAPI) return false
      const raw = typeof text === 'string' ? text : (text as any)?.text || ''
      if (!raw?.trim()) return false
      const clean = cleanChalkboardTypography(raw.trim())
      const searchTarget = clean.toLowerCase()
      const searchNorm = normalizeDedupeText(clean)

      try {
        const elements = getCurrentElements()
        const matchingTextElements = elements.filter((el: any) => {
          if (el.isDeleted || el.type !== 'text') return false
          const elRaw = String(el.text || '')
          const elLower = elRaw.toLowerCase()
          if (elLower.includes(searchTarget)) return true
          if (searchNorm.length >= 3) {
            const elNorm = normalizeDedupeText(elRaw)
            return elNorm.includes(searchNorm)
          }
          return false
        })

        const { convertToExcalidrawElements } = await getExcalidrawModule()
        const markerColor = resolveChalkColor(color, INK_AMBER)

        if (matchingTextElements.length > 0) {
          const highlightGroupId = `hl_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`
          const matchedIds = new Set(matchingTextElements.slice(0, 3).map((m: any) => m.id))
          const updated: any[] = []

          for (const el of elements) {
            if (matchedIds.has(el.id)) {
              const padX = 8
              const padY = 4
              const width = Math.min((el.width || 220) + padX * 2, 820)
              const height = (el.height || 26) + padY * 2
              const hlSkeleton = convertToExcalidrawElements([
                {
                  type: 'rectangle',
                  x: el.x - padX,
                  y: el.y - padY,
                  width,
                  height,
                  strokeColor: markerColor,
                  backgroundColor: markerColor === INK_AMBER ? '#FEF3C7' : `${markerColor}2E`,
                  fillStyle: 'solid',
                  strokeWidth: 1.5,
                  strokeStyle: 'solid',
                  roughness: 0,
                  opacity: 65,
                  roundness: { type: 3 },
                  customData: { isHighlight: true, highlightGroupId, targetText: clean },
                },
              ])
              // Place highlight rectangle directly BEFORE text element so chalk ink stays crisp on top
              updated.push(...hlSkeleton)
            }
            updated.push(el)
          }

          updateCurrentPageElements(updated, nextYRef.current)
          if (matchingTextElements[0] && typeof matchingTextElements[0].y === 'number') {
            ensureBoardYVisible(matchingTextElements[0].y + (matchingTextElements[0].height || 30) + 40)
          }

          // Auto-clear transient highlight box after 6 seconds on the originating page without disrupting active typing
          const originPageIdx = currentPageIndexRef.current
          setTimeout(() => {
            try {
              const targetPage = pagesRef.current[originPageIdx]
              if (!targetPage) return
              const sourceEls = originPageIdx === currentPageIndexRef.current ? getCurrentElements() : (targetPage.elements || [])
              const filtered = sourceEls.filter((el: any) => el.customData?.highlightGroupId !== highlightGroupId)
              if (filtered.length !== sourceEls.length) {
                targetPage.elements = filtered
                setPages([...pagesRef.current])
                if (originPageIdx === currentPageIndexRef.current) {
                  boardElementsRef.current = filtered
                  excalidrawAPI?.updateScene({ elements: filtered })
                  persistScene(filtered)
                } else {
                  safeSaveWhiteboardStorage(storageKey, pagesRef.current)
                }
              }
            } catch (_) { }
          }, 6000)
          return true
        } else {
          // If the term is not yet on the board, draw a clean key term focus badge (deduplicated, zero raw asterisks)
          if (shouldSkipDuplicate('highlight_focus', clean)) return true
          await checkAutoPageOverflow(46)
          const startX = 60
          const startY = getDynamicNextY(12)
          const badgeText = `• Focus: ${clean}`
          const badgeW = Math.min(Math.max(Math.ceil(measureBoardText(badgeText, 16)) + 32, 200), 760)
          const badgeElements = convertToExcalidrawElements([
            {
              type: 'rectangle',
              x: startX,
              y: startY,
              width: badgeW,
              height: 36,
              strokeColor: markerColor,
              backgroundColor: markerColor === INK_AMBER ? '#FEF3C7' : `${markerColor}22`,
              fillStyle: 'solid',
              strokeWidth: 1.5,
              roughness: 0,
              opacity: 92,
              roundness: { type: 3 },
              customData: { isHighlight: true, isFocusBadge: true },
            },
            {
              type: 'text',
              x: startX + 14,
              y: startY + 7,
              text: badgeText,
              fontSize: 16,
              fontFamily: BOARD_FONT_FAMILY,
              strokeColor: markerColor === INK_AMBER ? '#92400E' : markerColor,
              customData: { isHighlight: true, isFocusBadge: true },
            },
          ])
          const updated = [...elements, ...badgeElements]
          updateCurrentPageElements(updated, startY + 46)
          return true
        }
      } catch (err) {
        console.warn('[GreenChalkboard] Error highlighting text:', err)
      }
      return false
    }

    // Clear Notes on current page
    const clearNotes = async () => {
      if (!excalidrawAPI) return
      try {
        const current = getCurrentElements()
        const filtered = current.filter(
          (el: any) => el.customData?.isHeader === true
        )
        updateCurrentPageElements(filtered, 140)
      } catch (err) {
        console.error('clearNotes error:', err)
      }
    }

    // Reset entire board to clean state (clears localStorage and resets to clean Page 1)
    const resetBoard = async () => {
      if (!excalidrawAPI) return
      try {
        if (typeof window !== 'undefined' && storageKey) {
          localStorage.removeItem(storageKey)
          localStorage.removeItem(`${storageKey}_files`)
        }
        const { convertToExcalidrawElements } = await getExcalidrawModule()
        const firstConcept = keyConcepts && keyConcepts[0] ? keyConcepts[0] : undefined
        const initialSkeleton = createHeaderSkeleton(1, firstConcept)
        const initialElements = convertToExcalidrawElements(initialSkeleton)
        const freshPages: WhiteboardPage[] = [
          {
            id: 1,
            elements: initialElements,
            nextY: 40,
            roughY: 140,
          },
        ]
        pagesRef.current = freshPages
        setPages(freshPages)
        currentPageIndexRef.current = 0
        setCurrentPageIndex(0)
        boardElementsRef.current = initialElements
        nextYRef.current = 40
        roughYRef.current = 140
        executedTextHistoryRef.current.clear()
        lastExecutedActionTimeRef.current.clear()
        activeQuestionRef.current = null
        activeProblemKeyRef.current = 'prob_0_0'

        excalidrawAPI.updateScene({
          elements: initialElements,
          appState: {
            viewBackgroundColor: 'transparent',
            currentItemStrokeColor: INK_PRIMARY,
            currentItemFontFamily: BOARD_FONT_FAMILY,
            currentItemRoughness: 0,
            gridModeEnabled: true,
            zoom: { value: boardZoomRef.current },
            scrollX: 0,
            scrollY: 0,
          },
        })
      } catch (err) {
        console.error('resetBoard error:', err)
      }
    }

    // Clear entire board (resets to Page 1 clean state)
    const clearBoard = async () => {
      await resetBoard()
    }

    // Rewrite notes cleanly on board
    const rewriteNotes = async (newNotes: string) => {
      if (!excalidrawAPI || !newNotes?.trim()) return
      await clearNotes()
      const lines = newNotes.split('\n').filter((l) => l.trim().length > 0)
      for (const line of lines) {
        const t = line.trim()
        if (t.startsWith('###')) {
          await drawTitle(t.replace(/^###\s*/, ''))
        } else if (t.startsWith('•') || t.startsWith('*') || t.startsWith('-')) {
          await drawNote(t.replace(/^[•*-]\s*/, ''))
        } else if (t.startsWith('->')) {
          await drawStep(t.replace(/^->\s*/, ''))
        } else if (t.startsWith('**[') || t.toLowerCase().includes('formula')) {
          await drawHighlightBox(t)
        } else {
          await drawText(t)
        }
      }
    }

    // -------------------------------------------------------------------------
    // Safe math evaluator for dynamic Cartesian formulas (y = f(x)) is imported from @/lib/mathEvaluator
    // -------------------------------------------------------------------------

    // Dynamic Mathematical & Scientific Graph Plotter (Cartesian Coordinates, Arbitrary Formulas, Custom Domain/Range, Discrete Points)
    const drawGraph = async (query = 'linear') => {
      const api = excalidrawAPIRef.current || excalidrawAPI
      if (!api) return
      const q = (query || '').trim()
      if (q && !isLegitimateGraphTopic(q, subject || '')) {
        console.log(`[GreenChalkboard] Denied Cartesian graph for non-mathematical query "${q}" in subject "${subject}". Routing to SVG diagram.`)
        await drawSvgDiagram(q, '', 'Visual conceptual diagram')
        return
      }
      await checkAutoPageOverflow(230)
      try {
        const { convertToExcalidrawElements } = await getExcalidrawModule()
        const startX = 75
        const startY = getDynamicNextY(18, true)
        nextYRef.current = Math.max(nextYRef.current, startY + 240 + 20)
        const q = (query || '').trim()
        const lowerQ = q.toLowerCase()

        // 1. Parse parameters & options from query
        let formula = ''
        let domain: [number, number] = [-5, 5]
        let range: [number, number] | null = null
        let titleText = 'Cartesian Graph'
        let yLabel = 'Y'
        let xLabel = 'X'
        let calloutText = ''
        const discretePoints: [number, number][] = []
        let hasExplicitDomain = false

        // Extract pipe or comma parameters: domain=[-5,5], points=[(1,2),(3,4)], etc.
        const pipeParts = q.split('|').map((s) => s.trim())
        const mainPart = pipeParts[0] || 'linear'

        pipeParts.forEach((part) => {
          const l = part.toLowerCase()
          if (l.includes('domain=') || l.includes('x=[')) {
            const m = part.match(/\[\s*([\-\d\.]+)\s*,\s*([\-\d\.]+)\s*\]/)
            if (m) {
              domain = [parseFloat(m[1]), parseFloat(m[2])]
              hasExplicitDomain = true
            }
          } else if (l.includes('range=') || l.includes('y=[')) {
            const m = part.match(/\[\s*([\-\d\.]+)\s*,\s*([\-\d\.]+)\s*\]/)
            if (m) range = [parseFloat(m[1]), parseFloat(m[2])]
          } else if (l.includes('points=')) {
            const matches = part.matchAll(/\(\s*([\-\d\.]+)\s*,\s*([\-\d\.]+)\s*\)/g)
            for (const match of matches) {
              discretePoints.push([parseFloat(match[1]), parseFloat(match[2])])
            }
          } else if (l.startsWith('title=')) {
            titleText = part.split('=')[1]?.trim() || titleText
          } else if (l.startsWith('xlabel=')) {
            xLabel = part.split('=')[1]?.trim() || xLabel
          } else if (l.startsWith('ylabel=')) {
            yLabel = part.split('=')[1]?.trim() || yLabel
          } else if (l.startsWith('callout=')) {
            calloutText = part.split('=')[1]?.trim() || calloutText
          } else if (l.startsWith('formula=')) {
            formula = part.split('=')[1]?.trim() || formula
          }
        })

        // Check if mainPart is a mathematical formula or scientific preset
        const isParamDirective = /^(points|domain|range|title|xlabel|ylabel|callout|formula)=/i.test(mainPart)
        const isMathFormula =
          !isParamDirective &&
          (mainPart.includes('=') ||
            mainPart.includes('x') ||
            mainPart.includes('sin') ||
            mainPart.includes('cos') ||
            mainPart.includes('tan') ||
            mainPart.includes('exp') ||
            mainPart.includes('log') ||
            mainPart.includes('ln') ||
            mainPart.includes('^'))

        if (formula) {
          if (titleText === 'Cartesian Graph') titleText = `Function Plot: ${formula}`
        } else if (isMathFormula && !mainPart.includes('v-t') && !mainPart.includes('velocity')) {
          formula = mainPart
          titleText = titleText === 'Cartesian Graph' ? `Function Plot: ${mainPart}` : titleText
        } else if (lowerQ.includes('velocity') || lowerQ.includes('speed') || lowerQ.includes('v-t') || lowerQ.includes('vt')) {
          titleText = 'Velocity-Time Graph (v-t): Slope = Acceleration (a)'
          yLabel = 'v (m/s)'
          xLabel = 't (s)'
          calloutText = 'Slope = a = (v - u)/t | Area = Displacement (s)'
          if (!hasExplicitDomain) domain = [0, 10]
          formula = '1.5x + 2' // Linear acceleration exemplar
        } else if (lowerQ.includes('distance') || lowerQ.includes('displacement') || lowerQ.includes('s-t') || lowerQ.includes('st')) {
          titleText = 'Distance-Time Graph (s-t): Slope = Speed (v)'
          yLabel = 's (m)'
          xLabel = 't (s)'
          calloutText = 'Slope = Speed v = Delta_s / Delta_t'
          if (!hasExplicitDomain) domain = [0, 10]
          formula = '2.5x'
        } else if (lowerQ.includes('ohm') || lowerQ.includes('v-i') || lowerQ.includes('vi') || lowerQ.includes('resistan')) {
          titleText = "Ohm's Law V vs I Characteristic (Slope = Resistance R)"
          yLabel = 'V (Volts)'
          xLabel = 'I (Amperes)'
          calloutText = 'Slope = Delta_V / Delta_I = Resistance R'
          if (!hasExplicitDomain) domain = [0, 5]
          formula = '4x' // R = 4 Ohm exemplar
        } else if (lowerQ.includes('boyle') || lowerQ.includes('p-v') || lowerQ.includes('pv') || lowerQ.includes('isotherm')) {
          titleText = "Boyle's Law Isothermal Curve: P proportional to 1/V"
          yLabel = 'P (Pa)'
          xLabel = 'V (m^3)'
          calloutText = 'P * V = Constant (Isothermal)'
          if (!hasExplicitDomain) domain = [1, 10]
          formula = '20 / x'
        } else if (lowerQ.includes('wave') || lowerQ.includes('sine') || lowerQ.includes('harmonic')) {
          titleText = 'Transverse Harmonic Wave: y = A * sin(kx)'
          yLabel = 'y (m)'
          xLabel = 'x (m)'
          calloutText = 'Wavelength Lambda | Amplitude A'
          if (!hasExplicitDomain) domain = [-3.14, 3.14]
          formula = '2 * sin(x)'
        } else if (lowerQ.includes('decay') || lowerQ.includes('radio') || lowerQ.includes('exponen')) {
          titleText = 'Exponential Decay: N = N0 * e^(-lambda * t)'
          yLabel = 'N'
          xLabel = 't'
          calloutText = 'Half-life t_1/2 = ln(2) / lambda'
          if (!hasExplicitDomain) domain = [0, 5]
          formula = '10 * e^(-0.6x)'
        } else if (lowerQ.includes('quad') || lowerQ.includes('para')) {
          titleText = 'Quadratic Parabola: y = ax^2 + bx + c'
          if (!hasExplicitDomain) domain = [-4, 4]
          formula = 'x^2 - 4'
          calloutText = 'Vertex & Axis of Symmetry'
        } else if (discretePoints.length > 0) {
          if (titleText === 'Cartesian Graph') titleText = 'Discrete Points Plot'
        } else {
          // Zero meaningless default line invariant: strictly refuse to draw arbitrary y = x + 1 lines without formula or points
          console.warn('[GreenChalkboard] Zero meaningless graph invariant: Denied drawing default line without explicit formula, segments, or points:', query)
          return
        }

        // Auto-fit domain if discrete points given without explicit domain
        if (!hasExplicitDomain && discretePoints.length > 0 && !formula) {
          const ptXs = discretePoints.map((p) => p[0])
          const minX = Math.min(...ptXs)
          const maxX = Math.max(...ptXs)
          const pad = (maxX - minX) * 0.2 || 1
          domain = [Math.floor(minX - pad), Math.ceil(maxX + pad)]
        }

        // 2. Evaluate formula over domain to compute coordinates
        const graphWidth = 240
        const graphHeight = 130
        const numSamples = 35
        const [xMin, xMax] = domain
        const xStep = (xMax - xMin) / (numSamples - 1)

        const sampled: { x: number; y: number }[] = []
        if (formula) {
          for (let i = 0; i < numSamples; i++) {
            const xVal = xMin + i * xStep
            const yVal = evaluateMathExpression(formula, xVal)
            if (yVal !== null && !isNaN(yVal) && isFinite(yVal)) {
              sampled.push({ x: xVal, y: yVal })
            }
          }
        }

        // Add discrete points if any
        discretePoints.forEach(([px, py]) => {
          sampled.push({ x: px, y: py })
        })

        // Sort sampled points strictly by x to ensure monotonic plotting without zig-zags
        sampled.sort((a, b) => a.x - b.x)

        // Determine range [yMin, yMax]
        let [yMin, yMax] = range || [-10, 10]
        if (!range && sampled.length > 0) {
          const yVals = sampled.map((p) => p.y)
          const minY = Math.min(...yVals)
          const maxY = Math.max(...yVals)
          const padding = (maxY - minY) * 0.15 || 2
          yMin = Math.floor(minY - padding)
          yMax = Math.ceil(maxY + padding)
          if (yMin === yMax) {
            yMin -= 5
            yMax += 5
          }
        }

        // Coordinate projection helper: converts mathematical (x, y) to pixel offset relative to origin box
        const toPixels = (x: number, y: number): [number, number] => {
          const clampedX = Math.max(xMin, Math.min(xMax, x))
          const clampedY = Math.max(yMin, Math.min(yMax, y))
          const px = ((clampedX - xMin) / (xMax - xMin)) * graphWidth
          const py = -((clampedY - yMin) / (yMax - yMin)) * graphHeight
          return [px, py]
        }

        // Calculate origin position on screen
        const originX = startX + 35
        const originY = startY + 155
        const [axisZeroX, axisZeroY] = toPixels(
          xMin <= 0 && xMax >= 0 ? 0 : xMin,
          yMin <= 0 && yMax >= 0 ? 0 : yMin
        )

        // Curve point offsets relative to (originX, originY)
        const curvePoints: [number, number][] = sampled
          .filter((p) => p.y >= yMin && p.y <= yMax)
          .map((p) => toPixels(p.x, p.y))

        const elementsSkeleton: any[] = [
          // Title Banner
          {
            type: 'text',
            x: startX,
            y: startY,
            text: titleText,
            fontSize: 16,
            fontFamily: BOARD_FONT_FAMILY,
            strokeColor: INK_PRIMARY,
            customData: { isRough: false },
          },
          // Cartesian Y-Axis
          {
            type: 'arrow',
            x: originX + axisZeroX,
            y: originY,
            points: [
              [0, 10],
              [0, -graphHeight - 20],
            ],
            strokeColor: INK_PRIMARY,
            strokeWidth: 2,
            customData: { isRough: false },
          },
          // Cartesian X-Axis
          {
            type: 'arrow',
            x: originX,
            y: originY + axisZeroY,
            points: [
              [-10, 0],
              [graphWidth + 25, 0],
            ],
            strokeColor: INK_PRIMARY,
            strokeWidth: 2,
            customData: { isRough: false },
          },
          // Axis Labels
          {
            type: 'text',
            x: originX + axisZeroX - 12,
            y: originY - graphHeight - 32,
            text: yLabel,
            fontSize: 13,
            fontFamily: BOARD_FONT_FAMILY,
            strokeColor: INK_BOTANICAL,
            customData: { isRough: false },
          },
          {
            type: 'text',
            x: originX + graphWidth + 30,
            y: originY + axisZeroY - 6,
            text: xLabel,
            fontSize: 13,
            fontFamily: BOARD_FONT_FAMILY,
            strokeColor: INK_BOTANICAL,
            customData: { isRough: false },
          },
        ]

        // Coordinate Origin Marker "0" (only when origin [0, 0] is within viewable domain & range)
        const originInView = xMin <= 0 && xMax >= 0 && yMin <= 0 && yMax >= 0
        if (originInView) {
          elementsSkeleton.push({
            type: 'text',
            x: originX + axisZeroX - 18,
            y: originY + axisZeroY + 6,
            text: '0',
            fontSize: 11,
            fontFamily: BOARD_FONT_FAMILY,
            strokeColor: INK_MUTED,
            customData: { isRough: false },
          })
        }

        // Add domain ticks on X-axis (xmin, xmax)
        const [xMinPx] = toPixels(xMin, yMin <= 0 && yMax >= 0 ? 0 : yMin)
        const [xMaxPx] = toPixels(xMax, yMin <= 0 && yMax >= 0 ? 0 : yMin)
        if (!originInView || Math.abs(xMin) > 0.001) {
          elementsSkeleton.push({
            type: 'text',
            x: originX + xMinPx - 6,
            y: originY + axisZeroY + 6,
            text: `${xMin}`,
            fontSize: 10,
            fontFamily: BOARD_FONT_FAMILY,
            strokeColor: INK_MUTED,
            customData: { isRough: false },
          })
        }
        if (!originInView || Math.abs(xMax) > 0.001) {
          elementsSkeleton.push({
            type: 'text',
            x: originX + xMaxPx - 6,
            y: originY + axisZeroY + 6,
            text: `${xMax}`,
            fontSize: 10,
            fontFamily: BOARD_FONT_FAMILY,
            strokeColor: INK_MUTED,
            customData: { isRough: false },
          })
        }

        // Plotted Function Curve / Line (only if curvePoints has >= 2 points)
        if (curvePoints.length > 1) {
          elementsSkeleton.push({
            type: 'line',
            x: originX,
            y: originY,
            points: curvePoints,
            strokeColor: INK_CORAL,
            strokeWidth: 2.5,
            customData: { isRough: false },
          })
        }

        // Add Discrete Points Markers if provided
        discretePoints.forEach(([dx, dy]) => {
          const [ptX, ptY] = toPixels(dx, dy)
          elementsSkeleton.push(
            {
              type: 'ellipse',
              x: originX + ptX - 4,
              y: originY + ptY - 4,
              width: 8,
              height: 8,
              strokeColor: INK_CORAL,
              backgroundColor: INK_CORAL,
              fillStyle: 'solid',
              customData: { isRough: false },
            },
            {
              type: 'text',
              x: originX + ptX + 6,
              y: originY + ptY - 14,
              text: `(${dx}, ${dy})`,
              fontSize: 11,
              fontFamily: BOARD_FONT_FAMILY,
              strokeColor: INK_PRIMARY,
              customData: { isRough: false },
            }
          )
        })

        // Callout Note / Principle Badge
        if (calloutText) {
          elementsSkeleton.push({
            type: 'text',
            x: originX + graphWidth + 20,
            y: originY - graphHeight / 2 - 15,
            text: calloutText,
            fontSize: 13,
            fontFamily: BOARD_FONT_FAMILY,
            strokeColor: INK_BOTANICAL,
            customData: { isRough: false },
          })
        }

        const elements = convertToExcalidrawElements(elementsSkeleton)
        const current = getCurrentElements()
        const merged = [...current, ...elements]
        updateCurrentPageElements(merged, originY + 35)
        onNoteRecorded?.(`**Graph**: ${titleText} [${xLabel} vs ${yLabel}]`)
      } catch (err) {
        console.error('drawGraph error:', err)
      }
    }

    // Step-by-Step Problem Solving on Whiteboard (Standard Topper Layout: Given -> Formula -> Substitution -> Calculation -> Boxed Answer)
    const drawNumericalSolution = async (solution: {
      problem?: string
      toFind?: string
      given?: string
      formula?: string
      substitution?: string
      calculation?: string
      answer: string
      unit?: string
      exerciseNumber?: string
      questionNumber?: string
      rough?: string
    }): Promise<{ status: string; missingSteps?: string }> => {
      const api = excalidrawAPIRef.current || excalidrawAPI
      if (!api) return { status: 'ignored_empty' }

      // Flexible 2-to-6 step validation: require a real final answer (never empty or placeholder 'Solved')
      // and at least 2 substantive reasoning/setup sections (or >= 2 meaningful lines) so 3-step proofs,
      // algebraic factorizations, and chemical stoichiometry never get blanked out.
      const ansCheck = String(solution.answer ?? '').trim()
      const populatedFields = (['problem', 'toFind', 'given', 'formula', 'substitution', 'calculation'] as const)
        .filter((f) => String((solution as any)[f] ?? '').trim().length > 0)
      if (!ansCheck || /^solved$/i.test(ansCheck)) {
        return { status: 'incomplete', missingSteps: 'answer' }
      }
      if (populatedFields.length < 2) {
        const missing = (['given', 'formula', 'substitution', 'calculation'] as const)
          .filter((f) => !String((solution as any)[f] ?? '').trim())
        return { status: 'incomplete', missingSteps: missing.slice(0, 2).join(', ') || 'steps' }
      }

      try {
        const { convertToExcalidrawElements } = await getExcalidrawModule()
        const startX = 60
        const writeToken = writeQueueTokenRef.current
        advanceProblemScope()
        const problemScope = activeProblemKeyRef.current

        const exHeader = extractExerciseHeader(
          solution.problem || '',
          solution.exerciseNumber,
          solution.questionNumber
        )

        const numStartY = getDynamicNextY(16, true)
        const numAvailW = getAvailableContentWidthPx(numStartY, true, startX + 10)
        const numCols = Math.max(54, Math.floor(numAvailW / (20 * 0.46)))
        const probFontSize = 21
        const bodyFontSize = 20
        const formulaFontSize = 21
        const ansFontSize = 21
        const bodyLineH = 31
        const headLineH = 33
        const sectionGap = 15

        // 1. Problem / Numerical Statement
        let probLines: string[] = []
        if (solution.problem) {
          const problemText = cleanChalkboardTypography(solution.problem.trim())
          const cleanProbBody = problemText.replace(/^•?\s*(?:Problem|Question|Q)\s*[:\.\-]\s*/i, '')
          probLines = wrapTextToWidth(`Problem: ${cleanProbBody}`, probFontSize, numAvailW)
        }

        // 2. Given Parameters (and optional To Find / To Prove)
        let givenLines: string[] = []
        if (solution.given) {
          const rawGiven = cleanChalkboardTypography(solution.given.trim())
          const cleanGivenBody = rawGiven.replace(/^•?\s*Given(?:\s+that)?\s*[:\.\-]\s*/i, '')
          const rawSplit = formatChalkboardSteps(cleanGivenBody, numCols)
          givenLines = rawSplit.flatMap((l, i) => wrapTextToWidth(i === 0 ? `• Given: ${l}` : `        ${l}`, bodyFontSize, numAvailW))
        }
        if (solution.toFind) {
          const cleanToFind = cleanChalkboardTypography(solution.toFind.trim())
          givenLines.push(...wrapTextToWidth(`• ${cleanToFind.replace(/^•\s*/, '')}`, bodyFontSize, numAvailW))
        }

        // 3. Formula / Governing Law
        let formulaLines: string[] = []
        if (solution.formula) {
          const rawFormula = cleanChalkboardTypography(solution.formula.trim())
          const cleanFormulaBody = rawFormula.replace(/^•?\s*(?:Formula|Theorem|Law)\s*[:\.\-]\s*/i, '')
          const rawSplit = formatChalkboardSteps(cleanFormulaBody, numCols)
          formulaLines = rawSplit.flatMap((l, i) => wrapTextToWidth(i === 0 ? `Formula: ${l}` : `         ${l}`, formulaFontSize, numAvailW))
        }

        // 4. Substitution Step (clean alignment without ASCII ->)
        let subLines: string[] = []
        if (solution.substitution) {
          const rawSub = cleanChalkboardTypography(solution.substitution.trim())
          const cleanSubBody = rawSub.replace(/^•?\s*(?:->|→)\s*/, '')
          const rawSplit = formatChalkboardSteps(cleanSubBody, numCols)
          subLines = rawSplit.flatMap((l, i) => {
            const trimmed = l.trim()
            const body = trimmed.replace(/^(?:(?:->|→|•|\*)\s*)+/, '')
            const prefix =
              i === 0
                ? /^(?:Step\s*\d+|Step\s*[A-Za-z]|Substitution)\s*[:\.\-]/i.test(body)
                  ? `• ${body}`
                  : `• Substitution: ${body}`
                : /^(?:Step\s*\d+|Step\s*[A-Za-z]|Substitution)\s*[:\.\-]/i.test(body)
                  ? `• ${body}`
                  : `   ${body}`
            return wrapTextToWidth(prefix, bodyFontSize, numAvailW)
          })
        }

        // 5. Calculation Step (keep chained equalities on wide lines unless they exceed available width)
        let calcLines: string[] = []
        if (solution.calculation) {
          const rawCalc = cleanChalkboardTypography(solution.calculation.trim())
          const cleanCalcBody = rawCalc.replace(/^•?\s*(?:->|→)\s*/, '')
          const rawSplit = formatChalkboardSteps(cleanCalcBody, numCols)
          rawSplit.forEach((l, i) => {
            const trimmed = l.trim()
            const body = trimmed.replace(/^(?:(?:->|→|•|\*)\s*)+/, '')
            const hasStepHeader = /^(?:Step\s*\d+|Step\s*[A-Za-z]|Calculation)\s*[:\.\-]/i.test(body)
            const fullPrefix =
              i === 0
                ? hasStepHeader
                  ? `• ${body}`
                  : `• Calculation: ${body}`
                : hasStepHeader
                  ? `• ${body}`
                  : `   ${body}`

            if (measureBoardText(fullPrefix, bodyFontSize) <= numAvailW * 0.94) {
              calcLines.push(fullPrefix)
              return
            }

            const eqCount = (body.match(/=/g) || []).length
            if (eqCount >= 2) {
              const firstEq = body.indexOf('=')
              const lhs = body.slice(0, firstEq).trim()
              const rhsChain = body.slice(firstEq + 1).split('=').map((p) => p.trim()).filter(Boolean)
              if (rhsChain.length >= 2) {
                const head = i === 0 && !hasStepHeader ? `• Calculation: ${lhs}` : `• ${lhs}`
                let currentLine = `${head} = ${rhsChain[0]}`
                for (let j = 1; j < rhsChain.length; j++) {
                  const joined = `${currentLine} = ${rhsChain[j]}`
                  if (measureBoardText(joined, bodyFontSize) <= numAvailW * 0.94) {
                    currentLine = joined
                  } else {
                    calcLines.push(...wrapTextToWidth(currentLine, bodyFontSize, numAvailW))
                    currentLine = `   = ${rhsChain[j]}`
                  }
                }
                if (currentLine) {
                  calcLines.push(...wrapTextToWidth(currentLine, bodyFontSize, numAvailW))
                }
                return
              }
            }
            calcLines.push(...wrapTextToWidth(fullPrefix, bodyFontSize, numAvailW))
          })
        }

        // 6. Boxed Final Answer with SI Units
        const rawAns = solution.answer ? cleanChalkboardTypography(solution.answer.trim()) : ''
        const cleanUnit = solution.unit ? cleanChalkboardTypography(solution.unit.trim()) : ''
        const ansBody = rawAns.replace(/^•?\s*(?:Answer|Final Answer|Ans|Boxed Answer)\s*[:\.\-]\s*/i, '').trim()
        const hasUnit = cleanUnit && (ansBody.endsWith(cleanUnit) || ansBody.includes(cleanUnit))
        const ansText = `Answer: ${ansBody}${cleanUnit && !hasUnit ? ' ' + cleanUnit : ''}`
        const boxWidth = Math.max(300, Math.min(Math.ceil(measureBoardText(ansText, ansFontSize)) + 48, numAvailW))

        // Dynamic height calculation for page overflow check
        const headerH = exHeader ? 30 : 0
        const problemH = probLines.length > 0 ? probLines.length * headLineH + sectionGap : 0
        const givenH = givenLines.length > 0 ? givenLines.length * bodyLineH + sectionGap : 0
        const formulaH = formulaLines.length > 0 ? formulaLines.length * headLineH + sectionGap : 0
        const subH = subLines.length > 0 ? subLines.length * bodyLineH + sectionGap : 0
        const calcH = calcLines.length > 0 ? calcLines.length * bodyLineH + sectionGap : 0
        const ansH = 66
        const totalEstimatedH = headerH + problemH + givenH + formulaH + subH + calcH + ansH + 24

        await checkAutoPageOverflow(totalEstimatedH)
        const startPageIdx = currentPageIndexRef.current
        const startY = numStartY
        let curY = startY
        let flushImmediately = false

        const waitOrFlush = async (ms: number): Promise<boolean> => {
          if (flushImmediately) return currentPageIndexRef.current === startPageIdx
          const ok = await waitStaggerStep(ms, writeToken, startPageIdx)
          if (!ok) {
            if (currentPageIndexRef.current !== startPageIdx) return false
            // Interrupted by barge-in on same page: flush all remaining steps immediately
            flushImmediately = true
          }
          return true
        }

        const commitSection = (skeletons: any[], nextCurY: number) => {
          const tagged = skeletons.map((s) => ({ ...s, customData: { ...(s.customData || {}), problemScope } }))
          const converted = convertToExcalidrawElements(tagged)
          const merged = [...getCurrentElements(), ...converted]
          nextYRef.current = Math.max(nextYRef.current, nextCurY)
          updateCurrentPageElements(merged, nextCurY)
        }

        // 0. Render Exercise / Question Number Badge (if present)
        if (exHeader) {
          commitSection(
            [
              {
                type: 'text',
                x: startX,
                y: curY,
                text: exHeader,
                fontSize: 16,
                fontFamily: BOARD_FONT_FAMILY,
                strokeColor: INK_CORAL,
                customData: { isRough: false },
              },
            ],
            curY + 28
          )
          curY += 28
        }

        // 1. Render Problem
        if (probLines.length > 0) {
          const nextY = curY + probLines.length * headLineH + sectionGap
          await playTypingEffect('Problem', probLines, INK_PRIMARY, startX, curY, probFontSize, 'none', undefined, 0, flushImmediately)
          commitSection(
            [
              {
                type: 'text',
                x: startX,
                y: curY,
                text: probLines.join('\n'),
                fontSize: probFontSize,
                fontFamily: getBoardFontFamily(probLines.join('\n')),
                strokeColor: INK_PRIMARY,
                customData: { isRough: false },
              },
            ],
            nextY
          )
          curY = nextY
        }

        // 2. Render Given (staggered, flushes immediately if interrupted on active page)
        if (givenLines.length > 0) {
          if (!(await waitOrFlush(80))) return { status: 'aborted_page_change' }
          const nextY = curY + givenLines.length * bodyLineH + sectionGap
          await playTypingEffect('Given', givenLines, INK_SECONDARY, startX + 10, curY, bodyFontSize, 'none', undefined, 0, flushImmediately)
          commitSection(
            [
              {
                type: 'text',
                x: startX + 10,
                y: curY,
                text: givenLines.join('\n'),
                fontSize: bodyFontSize,
                fontFamily: getBoardFontFamily(givenLines.join('\n')),
                strokeColor: INK_SECONDARY,
                customData: { isRough: false },
              },
            ],
            nextY
          )
          curY = nextY
        }

        // 3. Render Formula (staggered, flushes immediately if interrupted on active page)
        if (formulaLines.length > 0) {
          if (!(await waitOrFlush(90))) return { status: 'aborted_page_change' }
          const nextY = curY + formulaLines.length * headLineH + sectionGap
          await playTypingEffect('Formula', formulaLines, INK_BOTANICAL, startX + 10, curY, formulaFontSize, 'none', undefined, 0, flushImmediately)
          commitSection(
            [
              {
                type: 'text',
                x: startX + 10,
                y: curY,
                text: formulaLines.join('\n'),
                fontSize: formulaFontSize,
                fontFamily: getBoardFontFamily(formulaLines.join('\n')),
                strokeColor: INK_BOTANICAL,
                customData: { isRough: false },
              },
            ],
            nextY
          )
          curY = nextY
        }

        // 4. Render Substitution (staggered, flushes immediately if interrupted on active page)
        if (subLines.length > 0) {
          if (!(await waitOrFlush(100))) return { status: 'aborted_page_change' }
          const nextY = curY + subLines.length * bodyLineH + sectionGap
          await playTypingEffect('Substitution', subLines, INK_SECONDARY, startX + 10, curY, bodyFontSize, 'none', undefined, 0, flushImmediately)
          commitSection(
            [
              {
                type: 'text',
                x: startX + 10,
                y: curY,
                text: subLines.join('\n'),
                fontSize: bodyFontSize,
                fontFamily: getBoardFontFamily(subLines.join('\n')),
                strokeColor: INK_SECONDARY,
                customData: { isRough: false },
              },
            ],
            nextY
          )
          curY = nextY
        }

        // 5. Render Calculation (staggered, flushes immediately if interrupted on active page)
        if (calcLines.length > 0) {
          if (!(await waitOrFlush(100))) return { status: 'aborted_page_change' }
          const nextY = curY + calcLines.length * bodyLineH + sectionGap
          await playTypingEffect('Calculation', calcLines, INK_SECONDARY, startX + 10, curY, bodyFontSize, 'none', undefined, 0, flushImmediately)
          commitSection(
            [
              {
                type: 'text',
                x: startX + 10,
                y: curY,
                text: calcLines.join('\n'),
                fontSize: bodyFontSize,
                fontFamily: getBoardFontFamily(calcLines.join('\n')),
                strokeColor: INK_SECONDARY,
                customData: { isRough: false },
              },
            ],
            nextY
          )
          curY = nextY
        }

        // 6. Render Boxed Answer (staggered, flushes immediately if interrupted on active page)
        if (!(await waitOrFlush(80))) return { status: 'aborted_page_change' }
        const finalNextY = curY + 66 + 18
        await playTypingEffect('Answer', [ansText], INK_PRIMARY, startX + 22, curY + 13, ansFontSize, 'none', undefined, 0, flushImmediately)
        commitSection(
          [
            {
              type: 'rectangle',
              x: startX + 10,
              y: curY,
              width: boxWidth,
              height: 54,
              strokeColor: INK_CORAL,
              backgroundColor: INK_CORAL_SOFT,
              fillStyle: 'solid',
              strokeWidth: 2,
              roundness: { type: 3 },
              customData: { isRough: false },
            },
            {
              type: 'text',
              x: startX + 22,
              y: curY + 13,
              text: ansText,
              fontSize: ansFontSize,
              fontFamily: getBoardFontFamily(ansText),
              strokeColor: INK_PRIMARY,
              customData: { isRough: false },
            },
          ],
          finalNextY
        )

        // 7. Scratchpad / Arithmetic in Rough Margin (only when explicit scratchpad work is passed)
        const roughWorkText = (solution as any).rough || (solution as any).roughWork
        if (roughWorkText) {
          await drawRoughWork(`Calculation:\n${cleanChalkboardTypography(roughWorkText)}`)
        }

        onNoteRecorded?.(`**Solved Numerical**: ${exHeader ? `[${exHeader}] ` : ''}${solution.problem || solution.formula || ansText}`)
        return { status: 'ok' }
      } catch (err) {
        console.error('drawNumericalSolution error:', err)
        return { status: 'error' }
      }
    }

    // Draw Chalkboard Skeleton Loading Box while SVG diagram is generating
    const drawDiagramSkeleton = async (title: string) => {
      if (!excalidrawAPI) return
      const cleanTitle = (title || '').trim() || 'Visualizing Illustration'
      const normTitle = cleanTitle.toLowerCase().replace(/[^a-z0-9]/g, '')

      // Robust check for both skeleton and final diagram elements
      const current = getCurrentElements()
      const alreadyHasDiagram = current.some(
        (el: any) =>
          (el.customData?.isDiagramSkeleton || el.customData?.isSvgDiagram) &&
          (el.customData?.normTitle === normTitle)
      )
      if (alreadyHasDiagram) return

      await checkAutoPageOverflow(270)
      try {
        const { convertToExcalidrawElements } = await getExcalidrawModule()
        const startX = 60
        const startY = getDynamicNextY(20, true)
        const cardWidth = 532
        const cardHeight = 250
        const innerW = 496
        const innerH = 150

        const skeletonElements = convertToExcalidrawElements([
          // 1. Outer container box with dashed chalk outline and subtle scholastic tint
          {
            type: 'rectangle',
            x: startX,
            y: startY,
            width: cardWidth,
            height: cardHeight,
            strokeColor: '#52715D',
            backgroundColor: '#F8FAF9',
            fillStyle: 'solid',
            strokeWidth: 1.5,
            strokeStyle: 'dashed',
            roundness: { type: 3 },
            customData: { isRough: false, isDiagramSkeleton: true, normTitle, skeletonTitle: cleanTitle },
          },
          // 2. Header title
          {
            type: 'text',
            x: startX + 18,
            y: startY + 14,
            text: `Visualizing: ${cleanTitle}...`,
            fontSize: 14,
            fontFamily: BOARD_FONT_FAMILY,
            strokeColor: INK_BOTANICAL,
            customData: { isRough: false, isDiagramSkeleton: true, normTitle, skeletonTitle: cleanTitle },
          },
          // 3. Inner illustration placeholder frame with dashed boundary
          {
            type: 'rectangle',
            x: startX + 18,
            y: startY + 44,
            width: innerW,
            height: innerH,
            strokeColor: '#CBD5E1',
            backgroundColor: '#F1F5F9',
            fillStyle: 'solid',
            strokeWidth: 1,
            strokeStyle: 'dashed',
            roundness: { type: 2 },
            customData: { isRough: false, isDiagramSkeleton: true, normTitle, skeletonTitle: cleanTitle },
          },
          // 4. Scholastic status / shimmer label centered in the inner frame
          {
            type: 'text',
            x: startX + 84,
            y: startY + 105,
            text: `Synthesizing scientific vector illustration...`,
            fontSize: 13,
            fontFamily: BOARD_FONT_FAMILY,
            strokeColor: INK_MUTED,
            customData: { isRough: false, isDiagramSkeleton: true, normTitle, skeletonTitle: cleanTitle },
          },
          // 5. Educational sub-caption placeholder
          {
            type: 'text',
            x: startX + 18,
            y: startY + 212,
            text: `The precision illustration will appear on this board space automatically.`,
            fontSize: 11,
            fontFamily: BOARD_FONT_FAMILY,
            strokeColor: INK_SECONDARY,
            customData: { isRough: false, isDiagramSkeleton: true, normTitle, skeletonTitle: cleanTitle },
          },
        ])

        const merged = [...current, ...skeletonElements]
        updateCurrentPageElements(merged, startY + cardHeight + 20)
      } catch (err) {
        console.error('drawDiagramSkeleton error:', err)
      }
    }

    // Clear any active skeleton loading boxes
    const clearDiagramSkeleton = async (title?: string) => {
      if (!excalidrawAPI) return
      try {
        const current = getCurrentElements()
        const normTitle = title ? title.toLowerCase().replace(/[^a-z0-9]/g, '') : null
        const filtered = current.filter((el: any) => {
          if (!el.customData?.isDiagramSkeleton) return true
          if (!normTitle) return false
          const sTitle = el.customData?.normTitle || ''
          if (sTitle === normTitle) return false
          if (sTitle && (normTitle.includes(sTitle) || sTitle.includes(normTitle))) return false
          return true
        })
        if (filtered.length !== current.length) {
          updateCurrentPageElements(filtered, nextYRef.current)
        }
      } catch (err) {
        console.error('clearDiagramSkeleton error:', err)
      }
    }

    // Draw Dynamic Vector SVG Diagram Card directly on Whiteboard
    const drawSvgDiagram = async (title: string, svgMarkup: string, caption = '', forceUpdate = false) => {
      const api = excalidrawAPIRef.current || excalidrawAPI
      if (!api || (!title?.trim() && !svgMarkup?.trim())) return
      const currentEls = getCurrentElements()
      const hasAnySkeleton = currentEls.some((el: any) => el.customData?.isDiagramSkeleton)
      if (hasAnySkeleton) {
        forceUpdate = true
      }
      if (!forceUpdate && shouldSkipDuplicate('draw_svg_diagram', `${title}:${caption || ''}`)) return

      await checkAutoPageOverflow(260)
      try {
        const { convertToExcalidrawElements } = await getExcalidrawModule()
        const startX = 60
        const startY = getDynamicNextY(20, true)
        nextYRef.current = Math.max(nextYRef.current, startY + 280 + 24)

        // Clean markdown code blocks, script tags, and whitespace
        let cleanSvg = (svgMarkup || '').trim().replace(/^```(?:xml|svg|html)?\s*/i, '').replace(/\s*```$/i, '').trim()
        cleanSvg = cleanSvg.replace(/<script[\s\S]*?<\/script>/gi, '')

        let resolvedTitle = (title || '').trim() || 'Scientific Diagram'
        let resolvedCaption = caption

        // If SVG markup is missing or does not contain an <svg tag, skip rendering fake/irrelevant diagrams
        if (!cleanSvg.toLowerCase().includes('<svg')) {
          console.warn(`[GreenChalkboard] drawSvgDiagram called without valid SVG for "${resolvedTitle}". Skipping diagram render.`)
          return
        }

        // Sanitize SVG via DOMParser to catch malformed XML from Gemini Live output
        const sanitized = sanitizeSvg(cleanSvg)
        if (sanitized) {
          cleanSvg = sanitized
        } else {
          console.warn(`[GreenChalkboard] SVG for "${resolvedTitle}" is malformed. Skipping diagram render.`)
          return
        }

        // Determine dimensions from viewBox or width/height (allow tall ultra-long Mermaid diagrams)
        const isMermaidDiagram = /^mermaid:/i.test(caption) || cleanSvg.includes('id="mmd_')
        const maxSvgW = isMermaidDiagram ? 760 : 520
        const maxSvgH = isMermaidDiagram ? 880 : 340
        let svgWidth = 500
        let svgHeight = 260
        const viewBoxMatch = cleanSvg.match(/viewBox\s*=\s*["']([^"']+)["']/i)
        if (viewBoxMatch) {
          const parts = viewBoxMatch[1].trim().split(/[\s,]+/).map(Number)
          if (parts.length === 4 && parts[2] > 0 && parts[3] > 0) {
            const vbW = parts[2]
            const vbH = parts[3]
            const aspect = vbH / vbW
            svgWidth = isMermaidDiagram ? Math.min(maxSvgW, Math.round(vbW * 1.15)) : Math.min(maxSvgW, Math.max(300, vbW))
            svgHeight = Math.round(svgWidth * aspect)
          }
        } else {
          const wMatch = cleanSvg.match(/width\s*=\s*["']?(\d+)/i)
          const hMatch = cleanSvg.match(/height\s*=\s*["']?(\d+)/i)
          if (wMatch && hMatch) {
            const parsedW = parseInt(wMatch[1], 10)
            const parsedH = parseInt(hMatch[1], 10)
            if (parsedW > 0 && parsedH > 0) {
              const aspect = parsedH / parsedW
              svgWidth = isMermaidDiagram ? Math.min(maxSvgW, Math.round(parsedW * 1.15)) : Math.min(maxSvgW, Math.max(300, parsedW))
              svgHeight = Math.round(svgWidth * aspect)
            }
          }
        }

        // Clamp height for whiteboard balance
        if (svgHeight > maxSvgH) {
          const ratio = maxSvgH / svgHeight
          svgHeight = maxSvgH
          svgWidth = Math.round(svgWidth * ratio)
        }
        if (svgHeight < 140) svgHeight = 160

        const fileId = `svg_${Date.now()}_${Math.random().toString(36).substring(2, 8)}` as any
        const dataURL = svgToBase64DataUrl(cleanSvg)
        let resolvedDataURL = sanitizeBase64DataUrl(dataURL) || dataURL
        let fileMimeType = 'image/svg+xml'

        // Pre-validate SVG to prevent Excalidraw internal console.error("Invalid SVG")
        const svgValidation = validateSvgForExcalidraw(resolvedDataURL)
        if (!svgValidation.isValid) {
          try {
            const pngDataUrl = await rasterizeSvgToPng(cleanSvg, svgWidth, svgHeight)
            const cleanPng = sanitizeBase64DataUrl(pngDataUrl)
            if (cleanPng) {
              resolvedDataURL = cleanPng
              fileMimeType = 'image/png'
            }
          } catch (rasterErr) {
            console.warn('[drawSvgDiagram] SVG rasterization fallback error:', rasterErr)
          }
        }

        let fileObj: any = {
          id: fileId,
          dataURL: resolvedDataURL,
          mimeType: fileMimeType,
          created: Date.now(),
        }

        const svgApi = excalidrawAPIRef.current || excalidrawAPI
        if (svgApi?.addFiles) {
          try {
            if (isValidBase64DataUrl(fileObj.dataURL)) {
              svgApi.addFiles([fileObj])
            }
          } catch (svgErr) {
            console.warn('[drawSvgDiagram] excalidrawAPI.addFiles warning:', svgErr)
          }
        }

        // Persist SVG file to localStorage so it survives page reload
        if (typeof window !== 'undefined' && storageKey) {
          try {
            const rawFiles = localStorage.getItem(`${storageKey}_files`)
            const existingFiles = rawFiles ? JSON.parse(rawFiles) : {}
            existingFiles[fileId] = fileObj
            safeSaveWhiteboardStorage(`${storageKey}_files`, existingFiles, true)
          } catch (e) {
            console.warn('Error saving whiteboard file to localStorage:', e)
          }
        }

        const cardWidth = Math.max(svgWidth + 32, 440)
        // Strip boilerplate or repetitive captions; allow at most 1 concise single-line caption
        const rawCandidateCaption = (caption?.trim() || resolvedCaption?.trim() || '').replace(/\s+/g, ' ').trim()
        const isBoilerplateCaption =
          !rawCandidateCaption ||
          /publication-grade vector|refined by tier 2|with textbook precision/i.test(rawCandidateCaption) ||
          rawCandidateCaption.toLowerCase() === resolvedTitle.toLowerCase()
        const cleanCaptionText = isBoilerplateCaption
          ? ''
          : rawCandidateCaption.length > 68
            ? `${rawCandidateCaption.slice(0, 65).trim()}...`
            : rawCandidateCaption
        const captionLines = cleanCaptionText ? [cleanCaptionText] : []
        const captionHeight = captionLines.length * 18
        const cardHeight = svgHeight + 56 + (captionLines.length > 0 ? captionHeight + 12 : 0) + 16

        const normTitle = resolvedTitle.toLowerCase().replace(/[^a-z0-9]/g, '')
        const rawNormTitle = (title || '').toLowerCase().replace(/[^a-z0-9]/g, '')

        let skeletonStartX: number | null = null
        let skeletonStartY: number | null = null

        const current = getCurrentElements()

        // 1. Check strictly for matching skeleton on current page (never replace unrelated skeletons)
        const isSkeletonMatch = (el: any) => {
          if (!el.customData?.isDiagramSkeleton) return false
          const sTitle = el.customData?.normTitle || ''
          if (!sTitle) return false
          if (sTitle === normTitle || sTitle === rawNormTitle) return true
          if (normTitle && (normTitle.includes(sTitle) || sTitle.includes(normTitle))) return true
          if (rawNormTitle && (rawNormTitle.includes(sTitle) || sTitle.includes(rawNormTitle))) return true
          return false
        }

        const matchingSkeletons = current.filter(isSkeletonMatch)
        const hasMatchingSkeleton = matchingSkeletons.length > 0

        // 2. Or if forceUpdate, check for existing SVG diagram card for this title
        const isExistingSvgMatch = (el: any) => {
          if (!el.customData?.isSvgCard) return false
          const cTitle = el.customData?.normTitle || ''
          if (!cTitle) return false
          if (cTitle === normTitle || cTitle === rawNormTitle) return true
          if (normTitle && (normTitle.includes(cTitle) || cTitle.includes(normTitle))) return true
          if (rawNormTitle && (rawNormTitle.includes(cTitle) || cTitle.includes(rawNormTitle))) return true
          return false
        }
        const hasExistingSvgCard = forceUpdate && current.some(isExistingSvgMatch)

        let filteredElements = current

        if (hasMatchingSkeleton) {
          const targetSkeletons = matchingSkeletons
          const firstSkel = targetSkeletons[0]
          if (firstSkel) {
            skeletonStartX = firstSkel.x
            skeletonStartY = firstSkel.y
          }
          filteredElements = current.filter((el: any) => !targetSkeletons.includes(el))
        } else if (hasExistingSvgCard) {
          const matchingCards = current.filter(isExistingSvgMatch)
          const firstCard = matchingCards[0]
          if (firstCard) {
            skeletonStartX = firstCard.x
            skeletonStartY = firstCard.y
          }
          filteredElements = current.filter((el: any) => !matchingCards.includes(el))
        }

        const targetStartX = skeletonStartX !== null ? skeletonStartX : startX
        const targetStartY = skeletonStartY !== null ? skeletonStartY : startY

        const skeletons: any[] = [
          // Background card container
          {
            type: 'rectangle',
            x: targetStartX,
            y: targetStartY,
            width: cardWidth,
            height: cardHeight,
            strokeColor: '#CBD5E1',
            backgroundColor: '#FFFFFF',
            fillStyle: 'solid',
            strokeWidth: 1.5,
            roundness: { type: 3 },
            customData: { isRough: false, isSvgCard: true, normTitle, diagramTitle: resolvedTitle },
          },
          // Clean Header / Title (without noisy [DIAGRAM]: prefix)
          {
            type: 'text',
            x: targetStartX + 16,
            y: targetStartY + 12,
            text: resolvedTitle,
            fontSize: 14,
            fontFamily: BOARD_FONT_FAMILY,
            strokeColor: '#0F172A',
            customData: { isRough: false, isSvgCard: true, normTitle, diagramTitle: resolvedTitle },
          },
          // SVG Image Element
          {
            type: 'image',
            x: targetStartX + 16,
            y: targetStartY + 44,
            width: svgWidth,
            height: svgHeight,
            fileId,
            status: 'saved',
            customData: { isRough: false, isSvgCard: true, normTitle, diagramTitle: resolvedTitle },
          },
        ]

        if (captionLines.length > 0) {
          skeletons.push({
            type: 'text',
            x: targetStartX + 16,
            y: targetStartY + 44 + svgHeight + 12,
            text: captionLines.join('\n'),
            fontSize: 12,
            fontFamily: BOARD_FONT_FAMILY,
            strokeColor: INK_SECONDARY,
            customData: { isRough: false, isSvgCard: true, normTitle, diagramTitle: resolvedTitle },
          })
        }

        const elements = convertToExcalidrawElements(skeletons)
        const merged = [...filteredElements, ...elements]
        const nextYTarget = Math.max(nextYRef.current, targetStartY + cardHeight + 20)
        updateCurrentPageElements(merged, nextYTarget)
        onNoteRecorded?.(`[Diagram]: ${title}${caption ? ` - ${caption}` : ''}`)
      } catch (err) {
        console.error('drawSvgDiagram error:', err)
      }
    }

    // Draw Educational Image Card directly on Whiteboard
    const drawImage = async (urlOrDataUrl: string, title = 'Educational Image', caption = ''): Promise<{ status: string; reason?: string }> => {
      const api = excalidrawAPIRef.current || excalidrawAPI
      if (!api || !urlOrDataUrl?.trim()) return { status: 'ignored_empty' }
      const cleanUrl = urlOrDataUrl.trim()
      const resolvedTitle = (title || '').trim() || 'Educational Image'
      const resolvedCaption = (caption || '').trim()

      const existingFiles = api.getFiles?.() || {}
      const alreadyOnBoard = Object.values(existingFiles).some(
        (f: any) => typeof f?.dataURL === 'string' && (f.dataURL === cleanUrl || f.dataURL.slice(-160) === cleanUrl.slice(-160)),
      )
      if (alreadyOnBoard || shouldSkipDuplicate('draw_image', cleanUrl, 120000) || shouldSkipDuplicate('draw_image', `${resolvedTitle}:${cleanUrl}`)) {
        return { status: 'skipped', reason: 'Image already displayed on chalkboard.' }
      }

      await checkAutoPageOverflow(440)
      try {
        const { convertToExcalidrawElements } = await getExcalidrawModule()
        const startX = 60
        const startY = getDynamicNextY(20)

        let finalDataURL = ''
        let fileMimeType = 'image/jpeg'
        const lowerUrl = cleanUrl.toLowerCase()
        if (lowerUrl.endsWith('.png')) fileMimeType = 'image/png'
        else if (lowerUrl.endsWith('.webp')) fileMimeType = 'image/webp'
        else if (lowerUrl.endsWith('.svg')) fileMimeType = 'image/svg+xml'

        let imgWidth = 480
        let imgHeight = 280

        // Step 1: Detect raw SVG markup (including comments, doctypes, or xml declarations)
        const isRawSvg = (lowerUrl.includes('<svg') && lowerUrl.includes('</svg>')) ||
          /^\s*(?:<\?xml|<!DOCTYPE|<!--|<svg)/i.test(cleanUrl)

        if (isRawSvg) {
          const sanitized = sanitizeSvg(cleanUrl) || cleanUrl
          finalDataURL = svgToBase64DataUrl(sanitized)
          fileMimeType = 'image/svg+xml'
        }
        // Step 2: Detect unencoded / utf-8 SVG data URI (data:image/svg+xml,... without base64)
        else if (lowerUrl.startsWith('data:image/svg+xml') && !lowerUrl.includes(';base64,')) {
          const commaIdx = cleanUrl.indexOf(',')
          let rawPayload = commaIdx !== -1 ? cleanUrl.slice(commaIdx + 1) : cleanUrl
          try {
            rawPayload = decodeURIComponent(rawPayload)
          } catch { }
          const sanitized = sanitizeSvg(rawPayload) || rawPayload
          finalDataURL = svgToBase64DataUrl(sanitized)
          fileMimeType = 'image/svg+xml'
        }
        // Step 3: Base64 data URL
        else if (cleanUrl.startsWith('data:')) {
          const sanitized = sanitizeBase64DataUrl(cleanUrl)
          if (sanitized) {
            finalDataURL = sanitized
            const mimeMatch = sanitized.match(/^data:([^;,]+)/i)
            if (mimeMatch?.[1]) fileMimeType = mimeMatch[1].toLowerCase().trim()
          }
        }
        // Step 4: Remote HTTP / HTTPS URL
        else if (cleanUrl.startsWith('http://') || cleanUrl.startsWith('https://')) {
          let isExplicit404 = false
          // Attempt A: Server proxy with base64 dataUrl=true
          try {
            const proxyData = await postDemoMedia<{ success?: boolean; dataURL?: string; mimeType?: string }>(
              'proxy',
              { url: cleanUrl, dataUrl: true },
            )
            if (proxyData.success && proxyData.dataURL) {
              const sanitized = sanitizeBase64DataUrl(proxyData.dataURL)
              if (sanitized) {
                finalDataURL = sanitized
                if (proxyData.mimeType) fileMimeType = proxyData.mimeType.split(';')[0].trim().toLowerCase()
              }
            }
          } catch (proxyErr) {
            console.warn('[drawImage] Server proxy fallback:', proxyErr)
          }

          // Attempt B: Direct CORS fetch if proxy didn't produce valid base64 data URL
          if (!isExplicit404 && !finalDataURL) {
            try {
              const resp = await fetch(cleanUrl, { mode: 'cors' })
              if (resp.ok) {
                const blob = await resp.blob()
                if (blob.type) fileMimeType = blob.type.split(';')[0].trim().toLowerCase()
                const b64 = await new Promise<string>((res, rej) => {
                  const reader = new FileReader()
                  reader.onloadend = () => res(reader.result as string)
                  reader.onerror = rej
                  reader.readAsDataURL(blob)
                })
                const sanitized = sanitizeBase64DataUrl(b64)
                if (sanitized) {
                  finalDataURL = sanitized
                }
              }
            } catch (fetchErr) {
              console.warn('[drawImage] Direct fetch fallback:', fetchErr)
            }
          }

          // Attempt C: Canvas capture via Image element with crossOrigin='anonymous'
          if (!finalDataURL && typeof window !== 'undefined') {
            try {
              const canvasB64 = await new Promise<string>((resolve, reject) => {
                const img = new window.Image()
                img.crossOrigin = 'anonymous'
                img.onload = () => {
                  try {
                    const canvas = document.createElement('canvas')
                    canvas.width = img.naturalWidth || 480
                    canvas.height = img.naturalHeight || 280
                    const ctx = canvas.getContext('2d')
                    if (!ctx) return reject(new Error('No canvas context'))
                    ctx.drawImage(img, 0, 0)
                    resolve(canvas.toDataURL('image/png'))
                  } catch (err) {
                    reject(err)
                  }
                }
                img.onerror = reject
                setTimeout(() => reject(new Error('Canvas image load timeout')), 1500)
                img.src = cleanUrl
              })
              const sanitized = sanitizeBase64DataUrl(canvasB64)
              if (sanitized) {
                finalDataURL = sanitized
                fileMimeType = 'image/png'
              }
            } catch { }
          }
        }
        // Step 5: Relative / local URL
        else if (cleanUrl.startsWith('/') || !cleanUrl.includes('://')) {
          try {
            const resp = await fetch(cleanUrl)
            if (resp.ok) {
              const blob = await resp.blob()
              if (blob.type) fileMimeType = blob.type.split(';')[0].trim().toLowerCase()
              const b64 = await new Promise<string>((res, rej) => {
                const reader = new FileReader()
                reader.onloadend = () => res(reader.result as string)
                reader.onerror = rej
                reader.readAsDataURL(blob)
              })
              const sanitized = sanitizeBase64DataUrl(b64)
              if (sanitized) {
                finalDataURL = sanitized
              }
            }
          } catch (relErr) {
            console.warn('[drawImage] Relative fetch error:', relErr)
          }
        }

        // Step 6: Fallback guard for non-base64 or failed sources
        const sanitizedFinal = sanitizeBase64DataUrl(finalDataURL)
        if (!sanitizedFinal) {
          console.warn('[drawImage] Using vector card fallback for non-base64 source:', cleanUrl.slice(0, 60))
          const fallbackSvg = createFallbackImageSvg(resolvedTitle, cleanUrl)
          finalDataURL = svgToBase64DataUrl(fallbackSvg)
          fileMimeType = 'image/svg+xml'
        } else {
          finalDataURL = sanitizedFinal
        }

        // Step 7: SVG Validation & PNG Rasterization guard for Excalidraw
        if (fileMimeType === 'image/svg+xml') {
          const { isValid, cleanSvg } = validateSvgForExcalidraw(finalDataURL)
          if (!isValid) {
            try {
              const pngDataUrl = await rasterizeSvgToPng(cleanSvg || cleanUrl, imgWidth, imgHeight)
              const cleanPng = sanitizeBase64DataUrl(pngDataUrl)
              if (cleanPng) {
                finalDataURL = cleanPng
                fileMimeType = 'image/png'
              } else {
                const fallbackSvg = createFallbackImageSvg(resolvedTitle, cleanUrl)
                finalDataURL = svgToBase64DataUrl(fallbackSvg)
              }
            } catch (rasterErr) {
              console.warn('[drawImage] SVG rasterization fallback error:', rasterErr)
              const fallbackSvg = createFallbackImageSvg(resolvedTitle, cleanUrl)
              finalDataURL = svgToBase64DataUrl(fallbackSvg)
            }
          }
        }

        // Full-width clean image matte (borderless, no wrapper box, native aspect ratio)
        const IMG_MAX_W = 720
        const IMG_MAX_H = 400
        let naturalW = imgWidth
        let naturalH = imgHeight
        if (typeof window !== 'undefined') {
          try {
            const probeImg = new window.Image()
            probeImg.src = finalDataURL
            if (probeImg.complete && probeImg.naturalWidth && probeImg.naturalHeight) {
              naturalW = probeImg.naturalWidth
              naturalH = probeImg.naturalHeight
            } else {
              await new Promise((resolve) => {
                probeImg.onload = resolve
                probeImg.onerror = resolve
                setTimeout(resolve, 150)
              })
              if (probeImg.naturalWidth && probeImg.naturalHeight) {
                naturalW = probeImg.naturalWidth
                naturalH = probeImg.naturalHeight
              }
            }
          } catch { }
        }
        const fitScale = Math.min(IMG_MAX_W / naturalW, IMG_MAX_H / naturalH)
        imgWidth = Math.max(60, Math.round(naturalW * fitScale))
        imgHeight = Math.max(60, Math.round(naturalH * fitScale))

        const fileId = `img_${Date.now()}_${Math.random().toString(36).substring(2, 8)}` as any
        const safeDataURL = sanitizeBase64DataUrl(finalDataURL) || svgToBase64DataUrl(createFallbackImageSvg(resolvedTitle, cleanUrl))
        const fileObj: any = {
          id: fileId,
          dataURL: safeDataURL,
          mimeType: fileMimeType,
          created: Date.now(),
        }

        const imgApi = excalidrawAPIRef.current || excalidrawAPI
        if (imgApi?.addFiles) {
          try {
            if (isValidBase64DataUrl(fileObj.dataURL)) {
              imgApi.addFiles([fileObj])
            } else {
              console.warn('[drawImage] Skipping addFiles: invalid base64 dataURL avoided')
            }
          } catch (fileErr) {
            console.warn('[drawImage] excalidrawAPI.addFiles warning:', fileErr)
          }
        }

        if (typeof window !== 'undefined' && storageKey) {
          try {
            const rawFiles = localStorage.getItem(`${storageKey}_files`)
            const existingFiles = rawFiles ? JSON.parse(rawFiles) : {}
            existingFiles[fileId] = fileObj
            safeSaveWhiteboardStorage(`${storageKey}_files`, existingFiles, true)
          } catch (e) {
            console.warn('Error saving whiteboard file to localStorage:', e)
          }
        }

        const current = getCurrentElements()
        const inlineStartY = getDynamicNextY(20, true)
        const placement = computeImagePlacement({
          existingElements: current,
          startX,
          startY,
          inlineStartY,
          imgWidth,
          imgHeight,
          maxInlineWidth: IMG_MAX_W,
          wrapFactor: wrapFactorRef.current,
          canvasWidth: containerCanvasWidthRef.current,
        })

        const customPayload = {
          isRough: false,
          isImageCard: true,
          isExpandableImage: true,
          isRightDocked: placement.dockedRight,
          fullUrl: cleanUrl,
          imageUrl: finalDataURL,
          title: resolvedTitle,
          caption: resolvedCaption,
        }

        // Clean borderless image element inserted directly on canvas with native border radius
        const elementsToInsert: any[] = [
          {
            type: 'image',
            x: placement.x,
            y: placement.y,
            width: placement.width,
            height: placement.height,
            fileId,
            status: 'saved',
            roundness: { type: 3 },
            customData: customPayload,
          },
        ]

        const elements = convertToExcalidrawElements(elementsToInsert)
        const merged = [...current, ...elements]
        const nextYTarget = placement.dockedRight
          ? Math.max(nextYRef.current, placement.titleBottomY + 20)
          : Math.max(nextYRef.current, placement.y + placement.height + 24)
        updateCurrentPageElements(merged, nextYTarget)
        onNoteRecorded?.(`[Image]: ${resolvedTitle}${resolvedCaption ? ` - ${resolvedCaption}` : ''}`)
        return { status: 'ok' }
      } catch (err) {
        console.error('drawImage error:', err)
        return { status: 'error' }
      }
    }

    // Draw Video Demonstration Card directly on Whiteboard
    const drawVideoCard = async (title: string, description = '', url = '', mimeType = 'video/mp4') => {
      const api = excalidrawAPIRef.current || excalidrawAPI
      if (!api || !title?.trim()) return

      // Dynamic video lookup if no URL provided
      let resolvedUrl = (url || '').trim()
      let resolvedMime = mimeType
      if (!resolvedUrl) {
        try {
          const data = await postDemoMedia<{ videos?: Array<{ url?: string; mimeType?: string }> }>(
            'search-video',
            { query: title },
          )
          if (data.videos?.[0]?.url) {
            resolvedUrl = data.videos[0].url
            if (data.videos[0].mimeType) resolvedMime = data.videos[0].mimeType
          }
        } catch (vidLookupErr) {
          console.warn('[drawVideoCard] Dynamic video discovery fallback warning:', vidLookupErr)
        }
      }

      // Real first frame for the thumbnail (falls back to the dark play tile)
      let frameFileId: any = null
      const frameDataUrl = resolvedUrl ? sanitizeBase64DataUrl((await captureVideoFirstFrame(resolvedUrl)) || '') : null
      const vidApi = excalidrawAPIRef.current || excalidrawAPI
      if (frameDataUrl && vidApi?.addFiles) {
        try {
          frameFileId = `vidframe_${Date.now()}_${Math.random().toString(36).substring(2, 8)}`
          const fileObj: any = { id: frameFileId, dataURL: frameDataUrl, mimeType: 'image/jpeg', created: Date.now() }
          vidApi.addFiles([fileObj])
          if (storageKey) {
            try {
              const rawFiles = localStorage.getItem(`${storageKey}_files`)
              const existingFiles = rawFiles ? JSON.parse(rawFiles) : {}
              existingFiles[frameFileId] = fileObj
              safeSaveWhiteboardStorage(`${storageKey}_files`, existingFiles, true)
            } catch { }
          }
        } catch (frameErr) {
          console.warn('[drawVideoCard] first-frame preview skipped:', frameErr)
          frameFileId = null
        }
      }

      await checkAutoPageOverflow(160)
      try {
        const { convertToExcalidrawElements } = await getExcalidrawModule()
        const startX = 60
        const startY = getDynamicNextY(16, true)
        const customPayload = {
          isRough: false,
          isPlayableVideo: true,
          isVideoCard: true,
          videoUrl: resolvedUrl,
          videoTitle: title.trim(),
          title: title.trim(),
          description: description?.trim() || '',
          mimeType: resolvedMime,
        }

        const THUMB_W = 240
        const THUMB_H = 136
        const textX = startX + THUMB_W + 20
        const textW = Math.max(280, Math.min(920, getAvailableContentWidthPx(startY, true, startX)) - THUMB_W - 24)
        const titleLines = wrapTextToWidth(title.trim(), 20, textW, 2)
        const descText = description?.trim() || `Visual demonstration of ${title.trim()}.`
        const descLines = wrapTextToWidth(descText, 16, textW, 3)
        const titleY = startY + 10
        const descY = titleY + titleLines.length * 26 + 8
        const cardHeight = Math.max(THUMB_H, descY + descLines.length * 22 - startY)
        const thumbX = startX
        const thumbY = startY
        const playR = 22
        const playCx = thumbX + THUMB_W / 2
        const playCy = thumbY + THUMB_H / 2

        const elements = convertToExcalidrawElements([
          {
            type: 'rectangle',
            x: thumbX,
            y: thumbY,
            width: THUMB_W,
            height: THUMB_H,
            strokeColor: '#2C3038',
            backgroundColor: '#1E2228',
            fillStyle: 'solid',
            strokeWidth: 1,
            roughness: 0,
            roundness: { type: 3 },
            customData: customPayload,
          },
          ...(frameFileId
            ? [{
                type: 'image',
                x: thumbX,
                y: thumbY,
                width: THUMB_W,
                height: THUMB_H,
                fileId: frameFileId,
                status: 'saved',
                roundness: { type: 3 },
                customData: { ...customPayload, isVideoFirstFrame: true },
              } as any]
            : []),
          {
            type: 'ellipse',
            x: playCx - playR,
            y: playCy - playR,
            width: playR * 2,
            height: playR * 2,
            strokeColor: '#FFFFFF',
            backgroundColor: '#FFFFFF',
            fillStyle: 'solid',
            strokeWidth: 1,
            roughness: 0,
            customData: customPayload,
          },
          {
            type: 'line',
            x: playCx - 6,
            y: playCy - 10,
            points: [[0, 0], [0, 20], [16, 10], [0, 0]],
            strokeColor: INK_CORAL,
            backgroundColor: INK_CORAL,
            fillStyle: 'solid',
            strokeWidth: 1,
            roughness: 0,
            customData: customPayload,
          },
          {
            type: 'text',
            x: textX,
            y: titleY,
            text: titleLines.join('\n'),
            fontSize: 20,
            fontFamily: BOARD_FONT_FAMILY,
            strokeColor: INK_PRIMARY,
            customData: customPayload,
          },
          {
            type: 'text',
            x: textX,
            y: descY,
            text: descLines.join('\n'),
            fontSize: 16,
            fontFamily: BOARD_FONT_FAMILY,
            strokeColor: INK_SECONDARY,
            customData: customPayload,
          },
        ])

        const current = getCurrentElements()
        const merged = [...current, ...elements]
        updateCurrentPageElements(merged, startY + cardHeight + 20)
        onNoteRecorded?.(`[Video Demo]: ${title}`)
      } catch (err) {
        console.error('drawVideoCard error:', err)
      }
    }

    // Helper to parse multi-line / pipe-delimited / semicolon-delimited numerical solution directives without truncating inner colons
    const parseNumericalDirective = (payload: string) => {
      const normalized = (payload || '')
        .replace(/\\r\\n|\\n|\\r/g, '\n')
        .replace(
          /\s*\/n\s*(?=(?:Problem|Question|Given|To\s+(?:Find|Prove)|Formula|Theorem|Law|Substitution|Calculation|Rough|Answer|Final|Boxed|Step\s*\d+|[A-Z•\-]))|(?<=^|\s)\/n(?=\s|$)/g,
          '\n'
        )
      const parts = normalized
        .split(/(?<!\|)\|(?!\|)|\n|;\s*(?=(?:problem|given|formula|substitution|sub|calculation|rough|step\s*\d+|answer|final|unit)\s*[:\.\-])/i)
        .map((s) => s.trim())
        .filter(Boolean)
      const solutionData: any = { answer: '' }
      parts.forEach((p) => {
        const lower = p.toLowerCase()
        const colonIdx = p.indexOf(':')
        const valAfterColon = colonIdx >= 0 ? p.substring(colonIdx + 1).trim() : ''
        if (lower.startsWith('problem:') || lower.startsWith('question:')) solutionData.problem = valAfterColon
        else if (lower.startsWith('to find:') || lower.startsWith('to prove:')) solutionData.toFind = p
        else if (lower.startsWith('given:')) solutionData.given = valAfterColon
        else if (lower.startsWith('formula:') || lower.startsWith('theorem:') || lower.startsWith('law:')) solutionData.formula = valAfterColon
        else if (lower.startsWith('substitution:') || lower.startsWith('sub:') || lower.startsWith('step 1:') || lower.startsWith('step1:')) {
          solutionData.substitution = solutionData.substitution ? `${solutionData.substitution}\n${valAfterColon}` : valAfterColon
        } else if (lower.startsWith('calculation:') || lower.startsWith('step 2:') || lower.startsWith('step2:')) {
          solutionData.calculation = solutionData.calculation ? `${solutionData.calculation}\n${valAfterColon}` : valAfterColon
        } else if (/^step\s*\d+\s*:/i.test(lower)) {
          solutionData.calculation = solutionData.calculation ? `${solutionData.calculation}\n${p}` : valAfterColon
        } else if (lower.startsWith('rough:')) solutionData.rough = valAfterColon
        else if (lower.startsWith('boxed answer:') || lower.startsWith('final answer:') || lower.startsWith('answer:') || lower.startsWith('final:') || lower.startsWith('ans:')) {
          solutionData.answer = valAfterColon
        } else if (lower.startsWith('unit:') || lower.startsWith('units:')) solutionData.unit = valAfterColon
        else if (!solutionData.problem && !solutionData.given && !solutionData.formula) solutionData.problem = p
        else if (solutionData.substitution && !solutionData.answer && /^(?:therefore|hence|so|ans)\b|=/i.test(lower)) {
          solutionData.calculation = solutionData.calculation ? `${solutionData.calculation}\n${p}` : p
        } else if (!solutionData.answer) solutionData.answer = p
        else solutionData.calculation = solutionData.calculation ? `${solutionData.calculation}\n${p}` : p
      })
      if (!solutionData.answer && solutionData.calculation) {
        const calcLines = String(solutionData.calculation).split('\n').map((l) => l.trim()).filter(Boolean)
        if (calcLines.length > 0) solutionData.answer = calcLines[calcLines.length - 1]
      }
      return solutionData
    }

    // Parse AI Directives like [BOARD_TITLE: ...], [DIAGRAM: ...], [IMAGE: ...], etc.
    const handleAiDirective = (rawText: string, _transcriptId = 'global') => {
      if (!rawText) return

      // Match pseudo-code: write_chalkboard(action="...", content="...", color="...")
      const codeRegex = /write_chalkboard\s*\(\s*(?:action\s*=\s*)?["']?([a-zA-Z0-9_\-]+)["']?\s*(?:,\s*(?:content\s*=\s*)?(?:["']([^"']*)["']|([^"',\)]*)))?(?:,\s*(?:color\s*=\s*)?["']?([a-zA-Z0-9_#]+)["']?)?\s*\)/gi;
      const codeMatches = Array.from(rawText.matchAll(codeRegex));
      for (const cm of codeMatches) {
        const action = cm[1]?.toLowerCase();
        const content = (cm[2] ?? cm[3] ?? '').trim();
        const color = cm[4]?.trim();
        if (!action) continue;
        const signature = `CODE:${action}:${normalizeTitle(content)}`;
        if (executedDirectivesRef.current.has(signature)) continue;
        executedDirectivesRef.current.add(signature);

        const isBlockedDuringWait =
          pendingQuestionAwaitingStudentRef.current &&
          [
            'draw_note', 'note',
            'draw_step', 'step',
            'draw_highlight_box', 'highlight_box',
            'draw_answer_verdict', 'answer_verdict',
            'draw_table', 'table',
            'draw_flowchart', 'flowchart',
          ].includes(action)
        if (isBlockedDuringWait) {
          console.log(`[GreenChalkboard] Blocked inline CODE directive "${action}" while awaiting student answer.`)
          continue
        }

        enqueueOperation(async () => {
          if (action === 'draw_note' || action === 'note') {
            if (content && !checkIsRedundant(content)) await drawNote(content, color);
          } else if (action === 'draw_step' || action === 'step') {
            if (content && !checkIsRedundant(content)) await drawStep(content, color);
          } else if (action === 'draw_highlight_box' || action === 'highlight_box') {
            if (content && !checkIsRedundant(content)) await drawHighlightBox(content, color);
          } else if (action === 'draw_title' || action === 'title') {
            if (content && !checkIsRedundant(content)) await drawTitle(content, color);
          } else if (action === 'set_color' || action === 'color') {
            setChalkColor(content || color || '');
          } else if (action === 'draw_question' || action === 'question') {
            if (content) await drawQuestion(content, color);
          } else if (action === 'draw_student_answer' || action === 'student_answer') {
            if (content) await drawStudentAnswer(content, undefined, color);
          } else if (action === 'draw_answer_verdict' || action === 'answer_verdict') {
            if (content) await drawAnswerVerdict(content, undefined, color);
          } else if (action === 'draw_exam_question' || action === 'exam_question') {
            if (content) await drawExamQuestion(content, undefined, undefined, color);
          } else if (action === 'draw_shape' || action === 'shape' || action === 'draw_rectangle' || action === 'draw_circle' || action === 'draw_triangle') {
            if (content) await drawShape(content);
          } else if (action === 'draw_table' || action === 'table') {
            if (content) await drawTable(content);
          } else if (action === 'draw_graph' || action === 'graph') {
            if (content) {
              const graphPayload = buildGraphPayloadFromDirective(String(content))
              if (graphPayload && isValidGraphPayload(graphPayload) && onOpenGraphRequest) {
                onOpenGraphRequest(graphPayload)
              } else {
                await drawGraph(content)
              }
            }
          } else if (action === 'draw_geometry' || action === 'geometry') {
            if (content) await drawGeometry(content);
          } else if (action === 'draw_image' || action === 'image') {
            const anyContent = content as any;
            if (typeof anyContent === 'object' && anyContent !== null) {
              const url = anyContent.url || anyContent.image_url || anyContent.fullUrl;
              if (url) {
                await drawImage(url, anyContent.title, anyContent.caption);
              } else if (anyContent.query || anyContent.title) {
                try {
                  const data = await postDemoMedia<{ images?: Array<{ url?: string; title?: string; description?: string }> }>(
                    'search-image',
                    { query: anyContent.query || anyContent.title },
                  )
                  const first = data.images?.[0]
                  if (first?.url) {
                    await drawImage(first.url, anyContent.title || first.title, anyContent.caption || first.description)
                  } else {
                    await drawSvgDiagram(anyContent.title || 'Scientific Diagram', '', anyContent.caption || '')
                  }
                } catch {
                  await drawSvgDiagram(anyContent.title || 'Scientific Diagram', '', anyContent.caption || '')
                }
              }
            } else if (typeof content === 'string') {
              const trimmed = content.trim()
              if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
                try {
                  const parsed = JSON.parse(trimmed)
                  const url = parsed.url || parsed.image_url || parsed.fullUrl
                  if (url) {
                    await drawImage(url, parsed.title, parsed.caption)
                  } else {
                    const data = await postDemoMedia<{ images?: Array<{ url?: string; title?: string; description?: string }> }>(
                      'search-image',
                      { query: parsed.query || parsed.title || trimmed },
                    )
                    const first = data.images?.[0]
                    if (first?.url) await drawImage(first.url, parsed.title || first.title, parsed.caption || first.description)
                    else await drawSvgDiagram(parsed.title || 'Scientific Diagram', '', parsed.caption || '')
                  }
                } catch {
                  await drawSvgDiagram('Scientific Diagram', '', trimmed)
                }
              } else {
                const parts = trimmed.split('|').map((s) => s.trim())
                if (parts[0]?.startsWith('http') || parts[0]?.startsWith('data:')) {
                  await drawImage(parts[0], parts[1], parts[2])
                } else if (parts[1]?.startsWith('http') || parts[1]?.startsWith('data:')) {
                  await drawImage(parts[1], parts[0], parts[2])
                } else {
                  try {
                    const data = await postDemoMedia<{ images?: Array<{ url?: string; title?: string; description?: string }> }>(
                      'search-image',
                      { query: parts[0] || trimmed },
                    )
                    const first = data.images?.[0]
                    if (first?.url) {
                      await drawImage(first.url, parts[0] || first.title, parts[1] || first.description)
                    } else {
                      await drawSvgDiagram(parts[0] || 'Scientific Diagram', '', parts[1] || '')
                    }
                  } catch {
                    await drawSvgDiagram(parts[0] || 'Scientific Diagram', '', parts[1] || '')
                  }
                }
              }
            }
          } else if (action === 'draw_video' || action === 'video') {
            let vidUrl = '';
            let vidTitle = 'Demonstration';
            let vidDesc = '';
            const rawContent: any = content;
            if (typeof rawContent === 'object' && rawContent !== null) {
              vidUrl = rawContent.url || rawContent.video_url || '';
              vidTitle = rawContent.title || 'Demonstration';
              vidDesc = rawContent.description || rawContent.caption || '';
            } else if (typeof rawContent === 'string') {
              const trimmed = rawContent.trim();
              if (trimmed.startsWith('{') && trimmed.endsWith('}')) {
                try {
                  const parsed = JSON.parse(trimmed);
                  vidUrl = parsed.url || parsed.video_url || '';
                  vidTitle = parsed.title || 'Demonstration';
                  vidDesc = parsed.description || parsed.caption || '';
                } catch { }
              } else {
                const parts = trimmed.split('|').map((s) => s.trim());
                if (parts[0]?.startsWith('http')) {
                  vidUrl = parts[0];
                  vidTitle = parts[1] || 'Demonstration';
                  vidDesc = parts[2] || '';
                } else if (parts[1]?.startsWith('http')) {
                  vidTitle = parts[0];
                  vidUrl = parts[1];
                  vidDesc = parts[2] || '';
                } else {
                  vidTitle = parts[0];
                  vidDesc = parts[1] || '';
                }
              }
            }
            if (vidUrl) {
              await drawVideoCard(vidTitle, vidDesc, vidUrl);
            } else {
              try {
                const data = await postDemoMedia<{ videos?: Array<{ url?: string; title?: string; description?: string; mimeType?: string }> }>(
                  'search-video',
                  { query: vidTitle },
                )
                const first = data.videos?.[0]
                if (first?.url) {
                  await drawVideoCard(first.title || vidTitle, vidDesc || first.description, first.url, first.mimeType)
                } else {
                  await drawVideoCard(vidTitle, vidDesc)
                }
              } catch {
                await drawVideoCard(vidTitle, vidDesc)
              }
            }
          } else if (action === 'draw_numerical' || action === 'numerical' || action === 'worked_example' || action === 'solve') {
            let numericalData: any = content;
            if (typeof numericalData === 'object' && numericalData !== null) {
              if (numericalData.content && !numericalData.answer && !numericalData.problem) {
                numericalData = numericalData.content;
              }
            }
            if (typeof numericalData === 'string') {
              try {
                const parsed = JSON.parse(numericalData);
                if (parsed && typeof parsed === 'object') numericalData = parsed;
              } catch {}
            }
            if (typeof numericalData === 'object' && numericalData !== null) {
              await drawNumericalSolution(numericalData);
            } else {
              await drawNumericalSolution(parseNumericalDirective(String(numericalData || '')));
            }
          } else if (action === 'render_svg_diagram' || action === 'draw_svg' || action === 'draw_svg_diagram') {
            if (content) {
              const trimmed = content.trim();
              // Launch without awaiting to prevent blocking the main thread
              (async () => {
                if (trimmed.includes('|') && trimmed.includes('<svg')) {
                  const parts = trimmed.split('|').map((s) => s.trim());
                  await drawSvgDiagram(parts[0] || 'Educational Diagram', parts[1] || '', parts[2]);
                } else if (trimmed.includes('<svg')) {
                  await drawSvgDiagram('Educational Diagram', trimmed);
                } else {
                  await drawSvgDiagram(trimmed, '');
                }
              })();
            }
          } else if (action === 'highlight_text' || action === 'highlight_word' || action === 'highlight_sentence' || action === 'highlight') {
            if (content) highlightText(content, color); // Do not await
          } else if (action === 'draw_flowchart' || action === 'flowchart') {
            if (content) drawFlowchart(content, color); // Do not await
          } else if (action === 'draw_rough_work' || action === 'rough_work' || action === 'rough') {
            if (content) drawStep(content, color); // Do not await
          } else if (action === 'new_page') {
            console.log('[GreenChalkboard] Ignored new_page action. Pages are 1-to-1 with key concepts.');
          } else if (action === 'clear_rough') {
            clearRough();
          } else if (action === 'clear_notes') {
            clearNotes(); // Do not await
          } else if (action === 'concept_done') {
            onConceptDone?.(content);
          } else if (action === 'concept_focus') {
            onConceptFocus?.(content);
          } else if (action === 'concept_goto') {
            onConceptGoto?.(content);
          } else if (action === 'start_quiz' || action === 'open_quiz') {
            onStartQuiz?.();
          } else if (action === 'chapter_summary') {
            await drawTitle('Chapter Synthesis Summary', color);
            await drawNote(content, color);
            onNoteRecorded?.(`#### Chapter Summary:\n${content}`);
            onModuleComplete?.(content);
          }
        });
      }

      // Match pseudo-code: render_svg_diagram(title="...", svg="...", caption="...") or JSON format
      const svgToolRegex = /render_svg_diagram\s*\(([\s\S]*?)\)/gi;
      const svgMatches = Array.from(rawText.matchAll(svgToolRegex));
      for (const sm of svgMatches) {
        const body = sm[1]?.trim();
        if (!body) continue;
        let title = 'Educational Diagram';
        let svg = '';
        let caption = '';
        if (body.startsWith('{')) {
          try {
            const parsed = JSON.parse(body);
            title = parsed.title || title;
            svg = parsed.svg || '';
            caption = parsed.caption || '';
          } catch { }
        } else {
          const explicitTitle = body.match(/\btitle\s*=\s*["']([^"']*)["']/i);
          const explicitSvg = body.match(/\bsvg\s*=\s*["']([\s\S]*?)["'](?:\s*,\s*[a-zA-Z_]+\s*=|\s*$)/i);
          const explicitCaption = body.match(/\bcaption\s*=\s*["']([^"']*)["']/i);
          const explicitWhat = body.match(/\bwhat\s*=\s*["']([^"']*)["']/i);
          if (explicitSvg) {
            title = explicitTitle ? explicitTitle[1] : 'Educational Diagram';
            svg = explicitSvg[1];
            caption = explicitCaption ? explicitCaption[1] : (explicitWhat ? explicitWhat[1] : '');
          } else {
            const posMatch = body.match(/["']([^"']*)["']\s*,\s*["']([\s\S]*?)["'](?:\s*,\s*["']([^"']*)["'])?/);
            if (posMatch) {
              title = posMatch[1];
              svg = posMatch[2];
              caption = posMatch[3] || (explicitWhat ? explicitWhat[1] : '');
            }
          }
        }
        if (svg) {
          const signature = `SVG:${normalizeTitle(title)}:${svg.slice(0, 40)}`;
          if (!executedDirectivesRef.current.has(signature)) {
            executedDirectivesRef.current.add(signature);
            enqueueOperation(async () => {
              await drawSvgDiagram(title, svg, caption);
            });
          }
        }
      }

      const matches = extractBracketDirectives(rawText)

      for (const match of matches) {
        const tagType = match.tagType
        const payload = match.payload
        const signature = `${tagType}:${normalizeTitle(payload)}`

        // Prevent repeated execution of the exact same directive
        if (executedDirectivesRef.current.has(signature)) {
          continue
        }
        executedDirectivesRef.current.add(signature)

        const isBracketBlockedDuringWait =
          pendingQuestionAwaitingStudentRef.current &&
          [
            'BOARD_NOTE', 'NOTE', 'WRITE_BOARD', 'WRITE_CHALKBOARD', 'DRAW_NOTE', 'TEXT',
            'BOARD_STEP', 'STEP', 'HIGHLIGHT_BOX', 'FLOWCHART', 'ROUGH_WORK', 'ROUGH',
            'NUMERICAL', 'WORKED_EXAMPLE', 'SOLVE', 'MATH_SOLVE', 'BOARD_NUMERICAL',
            'GIVEN', 'BOARD_GIVEN', 'FORMULA', 'BOARD_FORMULA', 'SUBSTITUTION', 'SUBSTITUTE',
            'CALCULATION', 'FINAL_ANSWER', 'BOXED_ANSWER', 'TABLE', 'COMPARISON_TABLE',
            'VERDICT', 'ANSWER_VERDICT', 'CORRECTION',
          ].includes(tagType)
        if (isBracketBlockedDuringWait) {
          console.log(`[GreenChalkboard] Blocked inline bracket directive [${tagType}] while awaiting student answer.`)
          continue
        }

        enqueueOperation(async () => {
          // 1. Board & Page Operations
          if (tagType === 'NEW_PAGE' || tagType === 'PAGE_NEW' || tagType === 'NEXT_PAGE') {
            console.log('[GreenChalkboard] Ignored NEW_PAGE directive. Pages are 1-to-1 with key concepts.');
          } else if (tagType === 'CLEAR_ROUGH') {
            clearRough()
          } else if (tagType === 'CLEAR_NOTES') {
            await clearNotes()
          } else if (tagType === 'REWRITE_NOTES') {
            if (payload) await rewriteNotes(payload)
            else await clearNotes()
          } else if (tagType === 'CLEAR_BOARD' || tagType === 'ERASE_BOARD') {
            await clearBoard()
          }
          // 2. Titles & Notes (Avoid duplicating module title and clean raw parentheses)
          else if (tagType === 'BOARD_TITLE' || tagType === 'TITLE') {
            const cleanPayload = payload.replace(/^[\s\(\[\{]+|[\s\)\]\}]+$/g, '').trim()
            if (cleanPayload && !checkIsRedundant(cleanPayload)) {
              const [titleText, color] = cleanPayload.includes('|') ? cleanPayload.split('|').map((s) => s.trim()) : [cleanPayload, undefined]
              await drawTitle(titleText, color)
            }
          } else if (
            tagType === 'BOARD_NOTE' ||
            tagType === 'NOTE' ||
            tagType === 'WRITE_BOARD' ||
            tagType === 'WRITE_CHALKBOARD' ||
            tagType === 'CHALKBOARD' ||
            tagType === 'BOARD' ||
            tagType === 'DRAW_NOTE' ||
            tagType === 'TEXT'
          ) {
            if (payload && !checkIsRedundant(payload)) {
              const [noteText, color] = payload.includes('|') ? payload.split('|').map((s) => s.trim()) : [payload, undefined]
              await drawNote(noteText, color)
            }
          } else if (tagType === 'BOARD_STEP' || tagType === 'STEP') {
            if (payload && !checkIsRedundant(payload)) {
              const [stepText, color] = payload.includes('|') ? payload.split('|').map((s) => s.trim()) : [payload, undefined]
              await drawStep(stepText, color)
            }
          } else if (tagType === 'HIGHLIGHT_BOX') {
            if (payload && !checkIsRedundant(payload)) {
              const [boxText, color] = payload.includes('|') ? payload.split('|').map((s) => s.trim()) : [payload, undefined]
              await drawHighlightBox(boxText, color)
            }
          } else if (tagType === 'FLOWCHART') {
            if (payload) {
              const [flowText, color] = payload.includes('|') && !payload.includes('->') ? payload.split('|').map((s) => s.trim()) : [payload, undefined]
              await drawFlowchart(flowText, color)
            }
          } else if (tagType === 'HIGHLIGHT' || tagType === 'HIGHLIGHT_WORD' || tagType === 'HIGHLIGHT_SENTENCE' || tagType === 'FOCUS_WORD') {
            if (payload) {
              const [hlText, color] = payload.includes('|') ? payload.split('|').map((s) => s.trim()) : [payload, undefined]
              await highlightText(hlText, color)
            }
          } else if (tagType === 'ROUGH_WORK' || tagType === 'ROUGH') {
            if (payload) {
              const [roughText, color] = payload.includes('|') ? payload.split('|').map((s) => s.trim()) : [payload, undefined]
              await drawStep(roughText, color)
            }
          } else if (tagType === 'SET_COLOR' || tagType === 'CHALK_COLOR' || tagType === 'COLOR') {
            if (payload) setChalkColor(payload)
          }
          // 2b. Math & Science Step-by-Step Problem Solving Directives
          else if (
            tagType === 'NUMERICAL' ||
            tagType === 'WORKED_EXAMPLE' ||
            tagType === 'SOLVE' ||
            tagType === 'MATH_SOLVE' ||
            tagType === 'BOARD_NUMERICAL'
          ) {
            if (payload) {
              await drawNumericalSolution(parseNumericalDirective(payload))
            }
          } else if (tagType === 'GIVEN' || tagType === 'BOARD_GIVEN') {
            if (payload) await drawStep(`Given: ${payload}`)
          } else if (tagType === 'FORMULA' || tagType === 'BOARD_FORMULA') {
            if (payload) await drawHighlightBox(`Formula: ${payload}`, INK_BOTANICAL)
          } else if (tagType === 'SUBSTITUTION' || tagType === 'SUBSTITUTE') {
            if (payload) await drawStep(`Substitution: ${payload}`)
          } else if (tagType === 'CALCULATION') {
            if (payload) await drawRoughWork(payload)
          } else if (tagType === 'FINAL_ANSWER' || tagType === 'BOXED_ANSWER') {
            if (payload) await drawHighlightBox(`Answer: ${payload}`, INK_CORAL)
          }
          // 2c. Universal Tables & Geometry
          else if (tagType === 'TABLE' || tagType === 'COMPARISON_TABLE') {
            if (payload) await drawTable(payload)
          } else if (tagType === 'GEOMETRY' || tagType === 'SHAPE' || tagType === 'POLYGON' || tagType === 'DRAW_SHAPE') {
            if (payload) await drawShape(payload)
          } else if (tagType === 'QUESTION' || tagType === 'CHECKPOINT_QUESTION') {
            if (payload) await drawQuestion(payload)
          } else if (tagType === 'STUDENT_ANSWER' || tagType === 'STUDENT_RESPONSE') {
            if (payload) await drawStudentAnswer(payload)
          } else if (tagType === 'VERDICT' || tagType === 'ANSWER_VERDICT' || tagType === 'CORRECTION') {
            if (payload) await drawAnswerVerdict(payload)
          } else if (tagType === 'EXAM_QUESTION' || tagType === 'BOARD_QUESTION') {
            if (payload) await drawExamQuestion(payload)
          } else if (tagType === 'TIMELINE') {
            if (payload) await drawFlowchart(payload)
          }
          // 3. Universal Diagrams, SVG & Graphs (Any Subject)
          else if (tagType === 'SVG' || tagType === 'SVG_DIAGRAM' || tagType === 'RENDER_SVG' || tagType === 'RENDER_SVG_DIAGRAM') {
            if (payload.includes('|') && payload.includes('<svg')) {
              const parts = payload.split('|').map((s) => s.trim())
              const title = parts[0] || 'Educational Diagram'
              const svg = parts[1] || ''
              const caption = parts[2] || ''
              if (svg) await drawSvgDiagram(title, svg, caption)
            } else if (payload.includes('<svg')) {
              await drawSvgDiagram('Educational Diagram', payload)
            }
          } else if (tagType === 'GRAPH' || tagType === 'DRAW_GRAPH') {
            const graphPayload = buildGraphPayloadFromDirective(payload)
            if (graphPayload && isValidGraphPayload(graphPayload) && onOpenGraphRequest) {
              onOpenGraphRequest(graphPayload)
            } else {
              await drawGraph(payload)
            }
          } else if (tagType === 'DIAGRAM' || tagType === 'DRAW_DIAGRAM') {
            const diag = payload.toLowerCase()
            if (payload.includes('<svg') && payload.includes('</svg>')) {
              const titleMatch = payload.match(/title\s*=\s*["']([^"']+)["']/i)
              const title = titleMatch ? titleMatch[1] : 'Educational Diagram'
              const svgMatch = payload.match(/<svg[\s\S]*?<\/svg>/i)
              if (svgMatch) await drawSvgDiagram(title, svgMatch[0])
            } else if (diag.includes('triangle') || diag.includes('circle') || diag.includes('geometry') || diag.includes('polygon') || diag.includes('angle')) {
              await drawGeometry(payload)
            } else if (diag.includes('table') || diag.includes('compare') || diag.includes('vs')) {
              if (payload.includes('|')) await drawTable(payload)
              else await drawFlowchart(payload)
            } else if (diag.includes('timeline') || diag.includes('flow')) {
              await drawFlowchart(payload)
            } else if (
              isLegitimateGraphTopic(diag, subject || '') &&
              (diag.includes('graph') || diag.includes('ohm') || diag.includes('linear') || diag.includes('velocity') || diag.includes('speed') || diag.includes('distance') || diag.includes('wave') || diag.includes('parabola') || diag.includes('quad') || diag.includes('boyle') || diag.includes('curve') || diag.includes('plot') || diag.includes('='))
            ) {
              const graphPayload = buildGraphPayloadFromDirective(payload)
              if (graphPayload && isValidGraphPayload(graphPayload) && onOpenGraphRequest) {
                onOpenGraphRequest(graphPayload)
              } else {
                await drawGraph(diag)
              }
            } else {
              // Universal dynamic vector SVG diagram for any syllabus subject
              await drawSvgDiagram(payload || 'Scientific Diagram', '', '')
            }
          }
          // 4. Board Videos & Dynamic Vector Diagrams
          else if (tagType === 'IMAGE' || tagType === 'DRAW_IMAGE') {
            const parts = payload.split('|').map((s) => s.trim())
            if (parts[0]?.startsWith('http') || parts[0]?.startsWith('data:')) {
              await drawImage(parts[0], parts[1], parts[2])
            } else if (parts[1]?.startsWith('http') || parts[1]?.startsWith('data:')) {
              await drawImage(parts[1], parts[0], parts[2])
            } else {
              try {
                const data = await postDemoMedia<{ images?: Array<{ url?: string; title?: string; description?: string }> }>(
                  'search-image',
                  { query: parts[0] || payload },
                )
                const candidateImages: any[] = data.images || []
                let loaded = false
                for (const img of candidateImages) {
                  if (!img?.url) continue
                  try {
                    const pData = await postDemoMedia<{ success?: boolean; dataURL?: string }>(
                      'proxy',
                      { url: img.url, dataUrl: true },
                    )
                    if (pData.success && pData.dataURL) {
                      await drawImage(pData.dataURL, parts[0] || img.title, parts[1] || img.description)
                      loaded = true
                      break
                    }
                  } catch { }
                }
                if (!loaded) {
                  await drawSvgDiagram(parts[0] || 'Scientific Diagram', '', parts[1] || '')
                }
              } catch {
                await drawSvgDiagram(parts[0] || 'Scientific Diagram', '', parts[1] || '')
              }
            }
          } else if (tagType === 'VIDEO' || tagType === 'DRAW_VIDEO') {
            const [vidTitle, vidDesc] = payload.split('|').map((s) => s.trim())
            await drawVideoCard(vidTitle || 'Visual Demonstration', vidDesc || '')
          }
          // 5. Questions and Progress
          else if (tagType === 'BOARD_QUESTION' || tagType === 'QUESTION') {
            if (payload) {
              await drawQuestion(payload)
            }
          } else if (tagType === 'CONFIRM_END_CHAPTER') {
            if (payload) {
              await drawQuestion(payload)
              onConfirmEndChapter?.(payload)
            }
          } else if (tagType === 'START_QUIZ' || tagType === 'OPEN_QUIZ') {
            onStartQuiz?.()
          } else if (tagType === 'CHAPTER_SUMMARY') {
            if (payload) {
              await drawTitle('Chapter Synthesis Summary')
              await drawNote(payload)
              onNoteRecorded?.(`#### Chapter Summary:\n${payload}`)
              onModuleComplete?.(payload)
            }
          } else if (tagType === 'MODULE_DONE' || tagType === 'LESSON_COMPLETE') {
            // Invariant: Do NOT write "Lesson complete" on the board
            onModuleComplete?.(payload || 'Lesson finished')
          } else if (tagType === 'CONCEPT_FOCUS' || tagType === 'FOCUS') {
            const cleanPayload = (payload || '')
              .replace(/^focus:\s*/i, '')
              .replace(/^concept\s*\d*:\s*/i, '')
              .replace(/^[\s\(\[\{]+|[\s\)\]\}]+$/g, '')
              .trim()
            if (cleanPayload) {
              onConceptFocus?.(cleanPayload)
            }
          } else if (tagType === 'CONCEPT_DONE' || tagType === 'CONCEPT_MASTERED' || tagType === 'MASTERED') {
            const cleanPayload = (payload || '').trim()
            // Invariant: Do NOT write "Mastered: ..." or "Concept Done" on the board.
            onConceptDone?.(cleanPayload)
          } else if (tagType === 'CONCEPT_GOTO' || tagType === 'GOTO_CONCEPT') {
            if (payload) onConceptGoto?.(payload)
          } else if (tagType === 'RESET_MODULE_PROGRESS' || tagType === 'TEACH_FROM_START') {
            onConceptGoto?.(1)
          } else if (tagType === 'BOARD') {
            if (payload) await drawText(payload)
          }
        })
      }
    }

    const restoreBoardState = (savedPages: WhiteboardPage[], files?: Record<string, any>) => {
      if (!savedPages || !Array.isArray(savedPages) || savedPages.length === 0) return
      try {
        const api = excalidrawAPIRef.current || excalidrawAPI
        if (files && api?.addFiles) {
          const filesArr: any[] = []
          for (const f of Object.values(files) as any[]) {
            if (!f || !f.id) continue
            const cleanDataUrl = sanitizeBase64DataUrl(f.dataURL)
            if (!cleanDataUrl) continue
            f.dataURL = cleanDataUrl
            if (f.mimeType === 'image/svg+xml') {
              const { isValid } = validateSvgForExcalidraw(cleanDataUrl)
              if (!isValid) {
                const fallbackSvg = createFallbackImageSvg('Whiteboard Asset')
                f.dataURL = svgToBase64DataUrl(fallbackSvg)
              }
            }
            filesArr.push(f)
          }
          if (filesArr.length > 0) {
            try {
              api.addFiles(filesArr)
            } catch (fileErr) {
              console.warn('[restoreBoardState] excalidrawAPI.addFiles warning:', fileErr)
            }
          }
        }
        const migratedPages = savedPages.map((p) => ({
          ...p,
          elements: normalizeBoardElementFonts(p.elements || []),
        }))
        pagesRef.current = migratedPages
        setPages(migratedPages)
        const targetPageIdx = migratedPages[currentPageIndexRef.current] ? currentPageIndexRef.current : 0
        const targetPage = migratedPages[targetPageIdx]
        boardElementsRef.current = targetPage.elements || []
        nextYRef.current = targetPage.nextY || 140
        roughYRef.current = targetPage.roughY || 140
        reconstructPendingQuestionFromElements(targetPage.elements || [], targetPageIdx)

        if (api) {
          api.updateScene({
            elements: targetPage.elements || [],
            appState: {
              viewBackgroundColor: 'transparent',
              currentItemStrokeColor: INK_PRIMARY,
              currentItemFontFamily: BOARD_FONT_FAMILY,
              currentItemRoughness: 0,
              gridModeEnabled: true,
              zoom: { value: boardZoomRef.current },
              scrollX: 0,
              scrollY: 0,
            },
          })
        }

        if (storageKey && typeof window !== 'undefined') {
          safeSaveWhiteboardStorage(storageKey, migratedPages)
          if (files) {
            safeSaveWhiteboardStorage(`${storageKey}_files`, files, true)
          }
        }
      } catch (err) {
        console.warn('[GreenChalkboard] Error restoring board state:', err)
      }
    }

    // Expose imperative API
    useImperativeHandle(ref, () => ({
      highlightText: (text: string, color?: string) => enqueueOperation(async () => highlightText(text, color)),
      drawText: (text: string, x?: number, y?: number, color?: string) => enqueueOperation(async () => drawText(text, x, y, color)),
      drawTitle: (title: string, color?: string) => enqueueOperation(async () => drawTitle(title, color)),
      drawStep: (stepText: any, color?: string) => enqueueOperation(async () => drawStep(stepText, color)),
      drawNote: (noteText: any, color?: string) => enqueueOperation(async () => drawNote(noteText, color)),
      drawQuestion: (questionText: string, color?: string) => enqueueOperation(async () => drawQuestion(questionText, color)),
      drawHighlightBox: (text: string, color?: string) => enqueueOperation(async () => drawHighlightBox(text, color)),
      drawFlowchart: (flowText: string, color?: string) => enqueueOperation(async () => drawFlowchart(flowText, color)),
      drawRoughWork: (workText: string, color?: string) => enqueueOperation(async () => drawRoughWork(workText, color)),
      clearRough,
      clearNotes,
      rewriteNotes,
      clearBoard,
      resetBoard,
      setChalkColor: (colorNameOrHex: string) => setChalkColor(colorNameOrHex),
      setBoardColor: () => { },
      drawSvgDiagram: (title: string, svgMarkup: string, caption?: string, forceUpdate?: boolean) => enqueueOperation(async () => drawSvgDiagram(title, svgMarkup, caption, forceUpdate)),
      drawImage: (urlOrDataUrl: string, title?: string, caption?: string) => enqueueOperation(async () => drawImage(urlOrDataUrl, title, caption)),
      drawDiagramSkeleton,
      clearDiagramSkeleton,
      drawGraph: (type?: string) => enqueueOperation(async () => drawGraph(type)),
      drawNumericalSolution: (solution: any) => enqueueOperation(async () => drawNumericalSolution(solution)),
      drawVideoCard: (title: string, description?: string, url?: string, mimeType?: string) => enqueueOperation(async () => drawVideoCard(title, description, url, mimeType)),
      drawTable: (tableStr: string) => enqueueOperation(async () => drawTable(tableStr)),
      drawGeometry: (geomStr: string) => enqueueOperation(async () => drawGeometry(geomStr)),
      drawShape: (shapeDef: any) => enqueueOperation(async () => drawShape(shapeDef)),
      drawStudentAnswer: (answerText: string, isCorrect?: boolean, color?: string) => enqueueOperation(async () => drawStudentAnswer(answerText, isCorrect, color)),
      drawAnswerVerdict: (verdictText: string, isCorrect?: boolean, color?: string) => enqueueOperation(async () => drawAnswerVerdict(verdictText, isCorrect, color)),
      drawExamQuestion: (questionText: string, modelAnswer?: string, marks?: string, color?: string) => enqueueOperation(async () => drawExamQuestion(questionText, modelAnswer, marks, color)),
      addNewPage,
      goToPage,
      getBoardSummary,
      getCompactBoardContext,
      handleAiDirective,
      getActiveQuestion: () => activeQuestionRef.current,
      setPendingQuestionLock: (locked: boolean, questionText?: string) => {
        pendingQuestionAwaitingStudentRef.current = Boolean(locked)
        if (!locked) {
          activeQuestionRef.current = null
        } else if (!activeQuestionRef.current && questionText) {
          activeQuestionRef.current = {
            text: questionText,
            y: nextYRef.current,
            height: 80,
            pageIndex: currentPageIndexRef.current,
          }
        }
      },
      getNextY: () => nextYRef.current,
      getCurrentPageIndex: () => currentPageIndexRef.current,
      restoreBoardState,
      stopWritingQueue,
      isReady: () => Boolean(excalidrawAPIRef.current && boardInitializedRef.current),
    }))

    return (
      <div className="whiteboard-container relative w-full h-full flex flex-col rounded-2xl overflow-hidden border border-[#E5E3DB] shadow-[0_10px_30px_-10px_rgba(23,24,23,0.06)]" style={{ backgroundColor: "#FAF8F4", backgroundImage: "url('/landing_images/bg.jpg')", backgroundRepeat: "repeat", backgroundSize: "1000px auto" }}>
        {/* Excalidraw Light Engine - 100% Uninterrupted Vertical Height */}
        <div
          ref={containerRef}
          onClick={handleContainerClick}
          onClickCapture={handleContainerClick}
          className="relative flex-1 w-full h-full bg-transparent" style={{ backgroundColor: "transparent" }}
        >
          <Suspense fallback={
            <div className="w-full h-full flex flex-col items-center justify-center bg-[#FFFFFF] text-[#171817] space-y-3 font-serif">
              <div className="w-8 h-8 border-2 border-[#52715D] border-t-transparent rounded-full animate-spin" />
              <p className="text-sm tracking-wide text-[#555852]">Preparing AI Whiteboard...</p>
            </div>
          }>
            <Excalidraw
              excalidrawAPI={handleExcalidrawAPI}
              onChange={handleExcalidrawChange}
              theme="light"
              viewModeEnabled={true}
              gridModeEnabled={true}
              initialData={EXCALIDRAW_INITIAL_DATA}
              UIOptions={EXCALIDRAW_UI_OPTIONS}
            />
          </Suspense>

          {/* Handwriting overlay: same font, size, line-height and line breaks as the committed board text */}
          {activeTyping && (() => {
            const appState = excalidrawAPIRef.current?.getAppState?.()
            const zoom = appState?.zoom?.value || boardZoom
            const scrollX = appState?.scrollX || 0
            const scrollY = appState?.scrollY || 0
            let remaining = activeTyping.visibleChars
            let caretPlaced = false
            return (
              <div
                key={activeTyping.id}
                aria-hidden="true"
                style={{
                  position: 'absolute',
                  left: `${(activeTyping.canvasX + scrollX) * zoom}px`,
                  top: `${(activeTyping.canvasY + scrollY) * zoom}px`,
                  transform: `scale(${zoom})`,
                  transformOrigin: 'top left',
                  zIndex: 25,
                  pointerEvents: 'none',
                  fontFamily: 'Excalifont, Xiaolai, "Segoe UI Emoji", sans-serif',
                  fontSize: `${activeTyping.fontSize}px`,
                  lineHeight: 1.25,
                  color: activeTyping.color,
                  whiteSpace: 'pre',
                }}
                className="select-none"
              >
                {activeTyping.bulletType === 'dot' && (
                  <span
                    style={{
                      position: 'absolute',
                      left: 0,
                      top: 6,
                      width: 8,
                      height: 8,
                      borderRadius: '50%',
                      backgroundColor: activeTyping.bulletColor || activeTyping.color,
                      animation: 'chalkWordFadeIn 0.2s ease-out both',
                    }}
                  />
                )}
                <div style={{ marginLeft: activeTyping.textOffsetX }}>
                  {activeTyping.lines.map((line, idx) => {
                    const shown = line.slice(0, Math.max(0, remaining))
                    const consumed = idx < activeTyping.lines.length - 1 ? line.length + 1 : line.length
                    remaining -= consumed
                    const showCaret = !caretPlaced && (remaining < 0 || idx === activeTyping.lines.length - 1)
                    if (showCaret) caretPlaced = true
                    return (
                      <div key={idx} style={{ minHeight: '1.25em' }}>
                        {shown}
                        {showCaret && activeTyping.visibleChars < activeTyping.totalChars && (
                          <span className="chalk-nib" aria-hidden="true">
                            <svg width="16" height="16" viewBox="0 0 24 24" fill="none">
                              <path
                                d="M4 20 L8 18 L19 7 L17 5 L6 16 Z"
                                fill={activeTyping.color}
                                stroke="#2E302D"
                                strokeWidth="1.2"
                                strokeLinejoin="round"
                              />
                              <path
                                d="M12 10 L17 5 L19 7 L14 12 Z"
                                fill="#D4A359"
                                stroke="#2E302D"
                                strokeWidth="1"
                              />
                              <circle cx="3.5" cy="20.5" r="1.4" fill={activeTyping.color} opacity="0.65" />
                            </svg>
                          </span>
                        )}
                      </div>
                    )
                  })}
                </div>
              </div>
            )
          })()}
        </div>

        {/* Floating Top-Right Whiteboard Controls: Clear Board Action */}
        <div className="absolute top-3 right-32 sm:right-36 z-30 flex items-center gap-2 pointer-events-auto">
          <button
            type="button"
            onClick={() => {
              if (typeof window !== 'undefined' && window.confirm('Clear all notes and drawings from the whiteboard?')) {
                clearBoard()
              }
            }}
            className="group flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border border-[#E5E3DB] bg-white/95 backdrop-blur-md text-[#555852] hover:text-[#DC2626] hover:border-[#DC2626]/40 hover:bg-[#FEF2F2] transition-all shadow-xs hover:shadow-sm cursor-pointer active:scale-95 text-xs font-mono select-none"
            title="Clear all board notes & drawings"
            aria-label="Clear all board"
          >
            <Trash2 className="w-3.5 h-3.5 text-[#7A7C75] group-hover:text-[#DC2626] transition-colors" />
            <span className="hidden sm:inline font-medium">Clear Board</span>
          </button>
        </div>

        {/* Minimalist Bottom Bar: Multi-Page Navigation, Chalk Swatches, and Page Counter */}
        <div className="relative z-20 py-1.5 px-3 bg-[#FAF8F4] border-t border-[#E5E3DB] flex flex-wrap items-center justify-between gap-2 text-[11px] font-mono text-[#7A7C75] select-none">
          {/* Multi-Page Navigation Bar */}
          <div className="flex items-center gap-1.5 bg-white px-2 py-0.5 rounded-lg border border-[#E5E3DB] shadow-xs">
            <span className="hidden sm:inline text-[10px] text-[#7A7C75] font-mono mr-0.5">Pages:</span>
            <div className="flex items-center gap-1">
              {pages.map((p, idx) => (
                <button
                  key={p.id}
                  onClick={() => switchPage(idx)}
                  className={`px-2 py-0.5 text-[10px] font-mono rounded-md transition-all cursor-pointer ${currentPageIndex === idx
                    ? 'bg-[var(--accent-primary)] text-white font-bold shadow-xs'
                    : 'text-[#555852] hover:bg-[#FAF8F4]'
                    }`}
                  title={`View Page ${idx + 1}`}
                >
                  {idx + 1}
                </button>
              ))}
            </div>

            <button
              onClick={addNewPage}
              className="p-0.5 rounded text-[#52715D] hover:bg-[#E8F0EA] transition-colors cursor-pointer ml-0.5"
              title="Add New Whiteboard Page"
            >
              <Plus className="w-3 h-3" />
            </button>
          </div>

          {/* Multi-Color Chalk Palette */}
          <div className="flex items-center gap-1.5 bg-white px-2 py-1 rounded-lg border border-[#E5E3DB] shadow-xs">
            <span className="hidden sm:inline text-[10px] text-[#7A7C75] font-mono mr-0.5">Chalk:</span>
            {[
              { name: 'Charcoal', value: INK_PRIMARY, title: 'Charcoal / Primary Ink' },
              { name: 'Botanical', value: INK_BOTANICAL, title: 'Botanical Green' },
              { name: 'Coral', value: INK_CORAL, title: 'Coral / Red' },
              { name: 'Amber', value: INK_AMBER, title: 'Amber / Gold' },
              { name: 'Blue', value: INK_BLUE, title: 'Ocean Blue' },
              { name: 'Purple', value: INK_PURPLE, title: 'Amethyst Purple' },
            ].map((swatch) => (
              <button
                key={swatch.name}
                type="button"
                onClick={() => setChalkColor(swatch.value)}
                className={`w-3 h-3 rounded-full transition-all cursor-pointer border ${activeChalkColor === swatch.value
                  ? 'scale-125 ring-2 ring-[#52715D] ring-offset-1 border-white shadow-xs'
                  : 'border-black/10 hover:scale-115'
                  }`}
                style={{ backgroundColor: swatch.value }}
                title={swatch.title}
                aria-label={swatch.title}
              />
            ))}
          </div>

          {/* Page Counter, Clear Button & Status */}
          <div className="flex items-center gap-2 sm:gap-3">
            <span className="text-[#52715D] font-bold text-[11px]">{currentPageIndex + 1}/{pages.length}</span>
          </div>
        </div>

        {/* Full-Screen Scientific Visual Lightbox Modal */}
        {lightboxImage && (
          <div
            className="fixed inset-0 z-[100] flex flex-col bg-[#0D0E10]/92 backdrop-blur-md animate-fadeIn"
            onClick={(e) => {
              if (e.target === e.currentTarget) {
                setLightboxImage(null)
                setLightboxZoom(1)
                setLightboxPan({ x: 0, y: 0 })
              }
            }}
          >
            {/* Lightbox Header Bar */}
            <div className="flex items-center justify-between gap-4 px-4 sm:px-6 py-3.5 border-b border-white/[0.08] text-white">
              <div className="min-w-0 flex flex-col">
                <span className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#9DB8A5]">
                  Figure
                </span>
                <h3 className="text-[15px] font-serif font-medium text-white/95 truncate">
                  {lightboxImage.title}
                </h3>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={() => setLightboxZoom((prev) => Math.max(0.5, prev - 0.25))}
                  className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
                  title="Zoom Out"
                >
                  <ZoomOut className="w-4 h-4" />
                </button>
                <span className="text-xs font-mono text-white/70 px-1 min-w-[3rem] text-center">
                  {Math.round(lightboxZoom * 100)}%
                </span>
                <button
                  type="button"
                  onClick={() => setLightboxZoom((prev) => Math.min(4, prev + 0.25))}
                  className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
                  title="Zoom In"
                >
                  <ZoomIn className="w-4 h-4" />
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setLightboxZoom(1)
                    setLightboxPan({ x: 0, y: 0 })
                  }}
                  className="p-2 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
                  title="Reset Zoom"
                >
                  <Maximize2 className="w-4 h-4" />
                </button>
                <div className="h-4 w-px bg-white/20 mx-1" />
                <button
                  type="button"
                  onClick={() => {
                    setLightboxImage(null)
                    setLightboxZoom(1)
                    setLightboxPan({ x: 0, y: 0 })
                  }}
                  className="shrink-0 p-2 rounded-lg bg-white/10 hover:bg-red-500/80 text-white transition-colors cursor-pointer"
                  title="Close (Esc)"
                >
                  <X className="w-5 h-5" />
                </button>
              </div>
            </div>

            {/* Lightbox Interactive Image Stage */}
            <div
              className="flex-1 w-full h-full overflow-hidden flex items-center justify-center p-4 cursor-grab active:cursor-grabbing select-none"
              onMouseDown={(e) => {
                setIsDraggingLightbox(true)
                dragStartRef.current = {
                  startX: e.clientX,
                  startY: e.clientY,
                  initialPanX: lightboxPan.x,
                  initialPanY: lightboxPan.y,
                }
              }}
              onMouseMove={(e) => {
                if (!isDraggingLightbox) return
                const dx = e.clientX - dragStartRef.current.startX
                const dy = e.clientY - dragStartRef.current.startY
                setLightboxPan({
                  x: dragStartRef.current.initialPanX + dx,
                  y: dragStartRef.current.initialPanY + dy,
                })
              }}
              onMouseUp={() => setIsDraggingLightbox(false)}
              onMouseLeave={() => setIsDraggingLightbox(false)}
              onWheel={(e) => {
                if (e.cancelable) e.preventDefault()
                const delta = e.deltaY < 0 ? 0.15 : -0.15
                setLightboxZoom((prev) => Math.min(4, Math.max(0.5, prev + delta)))
              }}
            >
              <div
                style={{
                  transform: `translate(${lightboxPan.x}px, ${lightboxPan.y}px) scale(${lightboxZoom})`,
                  transition: isDraggingLightbox ? 'none' : 'transform 0.15s cubic-bezier(0.16, 1, 0.3, 1)',
                }}
                className="max-w-[90vw] max-h-[80vh] flex items-center justify-center"
              >
                <img
                  src={lightboxImage.url}
                  alt={lightboxImage.title}
                  referrerPolicy="no-referrer"
                  onError={(e) => {
                    const target = e.currentTarget
                    if (!target.src.includes('action=proxy')) {
                      target.src = getDemoMediaProxyUrl(lightboxImage.url)
                    }
                  }}
                  className="max-w-[85vw] max-h-[75vh] object-contain rounded-xl bg-white p-3 shadow-[0_24px_80px_rgba(0,0,0,0.55)] pointer-events-none"
                />
              </div>
            </div>

            {/* Lightbox Footer Note */}
            {lightboxImage.caption && (
              <div className="px-6 py-4 border-t border-white/[0.08] text-center">
                <p className="text-[13px] leading-relaxed font-serif italic text-white/70 max-w-3xl mx-auto">
                  {lightboxImage.caption}
                </p>
              </div>
            )}
          </div>
        )}

        {/* Educational Demonstration Video Modal (Distraction-Free, No-Ad Embed) */}
        {videoModal && (
          <ChalkboardVideoPlayerModal
            modal={videoModal}
            onClose={() => setVideoModal(null)}
          />
        )}
      </div>
    )
  }
)

GreenChalkboard.displayName = 'GreenChalkboard'

interface ChalkboardVideoModalState {
  url: string
  title: string
  description?: string
}

function extractYoutubeId(rawUrl: string): string | null {
  if (!rawUrl) return null
  const trimmed = rawUrl.trim()
  if (/^[a-zA-Z0-9_-]{11}$/.test(trimmed)) return trimmed
  const match = trimmed.match(
    /(?:youtu\.be\/|youtube\.com\/(?:embed\/|v\/|watch\?v=|watch\?.+&v=|shorts\/)|youtube-nocookie\.com\/embed\/)([a-zA-Z0-9_-]{11})/i
  )
  return match && match[1] ? match[1] : null
}

// Grab the first frame of a video as a JPEG data URL (for the board preview).
// YouTube -> official thumbnail; direct files -> seek to ~0.1s via the same-origin
// proxy (keeps the canvas untainted). Resolves null on any failure/timeout.
async function captureVideoFirstFrame(rawUrl: string, timeoutMs = 6000): Promise<string | null> {
  if (typeof window === 'undefined' || !rawUrl) return null
  const ytId = extractYoutubeId(rawUrl)
  try {
    if (ytId) {
      const thumb = `https://i.ytimg.com/vi/${ytId}/hqdefault.jpg`
      const res = await fetch(getDemoMediaProxyUrl(thumb))
      if (!res.ok) return null
      const blob = await res.blob()
      return await new Promise<string | null>((resolve) => {
        const reader = new FileReader()
        reader.onloadend = () => resolve(typeof reader.result === 'string' ? reader.result : null)
        reader.onerror = () => resolve(null)
        reader.readAsDataURL(blob)
      })
    }

    const src = rawUrl.startsWith('/') ? rawUrl : getDemoMediaProxyUrl(rawUrl)
    return await new Promise<string | null>((resolve) => {
      const video = document.createElement('video')
      let settled = false
      const finish = (val: string | null) => {
        if (settled) return
        settled = true
        clearTimeout(timer)
        video.removeAttribute('src')
        video.load()
        resolve(val)
      }
      const timer = setTimeout(() => finish(null), timeoutMs)
      video.muted = true
      video.playsInline = true
      video.preload = 'auto'
      video.crossOrigin = 'anonymous'
      video.onloadeddata = () => {
        try {
          video.currentTime = Math.min(0.1, (video.duration || 1) / 2)
        } catch {
          finish(null)
        }
      }
      video.onseeked = () => {
        try {
          const w = video.videoWidth || 640
          const h = video.videoHeight || 360
          const scale = Math.min(1, 640 / w)
          const canvas = document.createElement('canvas')
          canvas.width = Math.round(w * scale)
          canvas.height = Math.round(h * scale)
          const ctx = canvas.getContext('2d')
          if (!ctx) return finish(null)
          ctx.drawImage(video, 0, 0, canvas.width, canvas.height)
          finish(canvas.toDataURL('image/jpeg', 0.82))
        } catch {
          finish(null)
        }
      }
      video.onerror = () => finish(null)
      video.src = src
    })
  } catch {
    return null
  }
}

function ChalkboardVideoPlayerModal({
  modal,
  onClose,
}: {
  modal: ChalkboardVideoModalState
  onClose: () => void
}) {
  const [activeUrl, setActiveUrl] = useState<string>(modal.url || '')
  const [loading, setLoading] = useState<boolean>(!modal.url)
  const [hasError, setHasError] = useState<boolean>(false)
  const [posterUrl, setPosterUrl] = useState<string | null>(null)

  // Show the video's first frame while it buffers instead of a black box
  useEffect(() => {
    if (!activeUrl || extractYoutubeId(activeUrl)) return
    let cancelled = false
    captureVideoFirstFrame(activeUrl).then((frame) => {
      if (!cancelled && frame) setPosterUrl(frame)
    })
    return () => { cancelled = true }
  }, [activeUrl])

  useEffect(() => {
    if (modal.url) {
      setActiveUrl(modal.url)
      setLoading(false)
      return
    }

    let cancelled = false
    setLoading(true)
    setHasError(false)

    postDemoMedia<{ videos?: Array<{ url?: string }> }>('search-video', { query: modal.title })
      .then((data) => {
        if (cancelled) return
        const foundUrl = data.videos?.[0]?.url
        if (foundUrl) {
          setActiveUrl(foundUrl)
        } else {
          setHasError(true)
        }
      })
      .catch(() => {
        if (!cancelled) setHasError(true)
      })
      .finally(() => {
        if (!cancelled) setLoading(false)
      })

    return () => {
      cancelled = true
    }
  }, [modal.url, modal.title])

  const ytId = extractYoutubeId(activeUrl)

  const pageOrigin = typeof window !== 'undefined' ? encodeURIComponent(window.location.origin) : '';

  return (
    <div
      className="fixed inset-0 z-[100] bg-black/85 backdrop-blur-md flex flex-col items-center justify-center p-4 animate-in fade-in duration-200"
      onClick={onClose}
    >
      <div
        className="relative max-w-4xl w-full bg-[#121316] rounded-2xl overflow-hidden ring-1 ring-white/[0.08] shadow-[0_24px_80px_rgba(0,0,0,0.6)] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        {/* Minimal Header */}
        <div className="flex items-center justify-between gap-4 px-5 py-3.5 border-b border-white/[0.08]">
          <div className="min-w-0 flex flex-col">
            <span className="text-[10px] font-semibold uppercase tracking-[0.18em] text-[#E8A48C]">Video demonstration</span>
            <h3 className="text-[15px] font-serif font-medium text-white/95 truncate">{modal.title}</h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="shrink-0 p-1.5 rounded-lg bg-white/10 hover:bg-white/20 text-white transition-colors cursor-pointer"
            title="Close"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Video Player */}
        <div className="w-full bg-black flex items-center justify-center aspect-video max-h-[70vh]">
          {loading ? (
            <div className="flex items-center justify-center p-8">
              <Loader2 className="w-8 h-8 text-emerald-400 animate-spin" />
            </div>
          ) : ytId ? (
            <div className="relative w-full h-full flex flex-col items-center justify-center bg-black">
              {/* Privacy-enhanced ad-free YouTube embed */}
              <iframe
                src={`https://www.youtube-nocookie.com/embed/${ytId}?autoplay=1&rel=0&modestbranding=1&iv_load_policy=3&playsinline=1&enablejsapi=1${pageOrigin ? `&origin=${pageOrigin}` : ''}`}
                title={modal.title}
                allow="accelerometer; autoplay; clipboard-write; encrypted-media; gyroscope; picture-in-picture; web-share"
                allowFullScreen
                referrerPolicy="origin"
                className="w-full h-full border-0"
              />
            </div>
          ) : activeUrl && !hasError ? (
            <video
              src={activeUrl}
              poster={posterUrl || undefined}
              preload="metadata"
              controls
              autoPlay
              playsInline
              {...({ referrerPolicy: 'no-referrer' } as any)}
              className="w-full h-full object-contain"
              onError={(e) => {
                const target = e.currentTarget
                if (!target.src.includes('action=proxy')) {
                  target.src = getDemoMediaProxyUrl(activeUrl)
                } else {
                  setHasError(true)
                }
              }}
            />
          ) : (
            <div className="flex items-center justify-center p-8 text-center text-white/50 text-xs">
              Video demonstration unavailable.
            </div>
          )}
        </div>

        {ytId && (
          <div className="flex items-center justify-between px-5 py-2.5 bg-[#0e0f12] border-t border-white/[0.08] text-xs">
            <span className="text-white/40">Having trouble playing?</span>
            <a
              href={`https://www.youtube.com/watch?v=${ytId}`}
              target="_blank"
              rel="noopener noreferrer"
              className="text-emerald-400 hover:text-emerald-300 font-medium transition-colors"
            >
              Watch directly on YouTube ↗
            </a>
          </div>
        )}

        {modal.description && (
          <p className="px-5 py-3.5 text-[13px] leading-relaxed text-white/60 border-t border-white/[0.08]">
            {modal.description}
          </p>
        )}
      </div>
    </div>
  )
}
