'use client'

import { useEffect, useRef, useState, useCallback } from 'react'
import { createAvatar, type AvatarHandle } from '@bible-strong/avatar-react'
import avatarDefinition from '@/avatar.avatar.json'
import {
  Mic,
  MicOff,
  CornerDownLeft,
  HelpCircle,
  ArrowRight,
} from 'lucide-react'
import type { WritingPositionInfo } from './GreenChalkboard'
import { stripSpeechControlArtifacts } from './chalkboardTypography'

const SobiAvatar = createAvatar(avatarDefinition as any)

export interface SobiCompanionProps {
  writingPosition?: WritingPositionInfo | null
  latestTranscript?: string
  isTeacherSpeaking?: boolean
  isListening?: boolean
  activeConceptTitle?: string
  onSubmitAnswer?: (answer: string) => void
  onVoiceAnswer?: (answer: string) => void
}

export function SobiCompanion({
  writingPosition,
  latestTranscript = '',
  isTeacherSpeaking = false,
  isListening: _isListening = true,
  activeConceptTitle: _activeConceptTitle = '',
  onSubmitAnswer,
  onVoiceAnswer,
}: SobiCompanionProps) {
  const avatarRef = useRef<AvatarHandle>(null)
  const containerRef = useRef<HTMLDivElement>(null)
  const [prefersReducedMotion, setPrefersReducedMotion] = useState(false)
  const [typedAnswer, setTypedAnswer] = useState('')
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [isDictating, setIsDictating] = useState(false)
  const [_lastSpeechBubble, setLastSpeechBubble] = useState<string>('')
  const [_speechBubbleOpen, setSpeechBubbleOpen] = useState(true)
  const [isGiggling, setIsGiggling] = useState(false)
  const [_containerWidth, setContainerWidth] = useState<number>(1000)
  const [_containerHeight, setContainerHeight] = useState<number>(700)
  const [avatarState, setAvatarState] = useState<string>('idle')
  const [avatarFace, setAvatarFace] = useState<string>('neutral')

  const activeQuestion = writingPosition?.activeQuestion
  const isQuestionActive = Boolean(
    activeQuestion?.text &&
    (activeQuestion.pageIndex === undefined || activeQuestion.pageIndex === writingPosition?.pageIndex)
  )

  // Track parent container dimensions for pixel-perfect docking & overflow protection
  useEffect(() => {
    const updateDimensions = () => {
      const parent = containerRef.current?.parentElement
      if (parent) {
        if (parent.clientWidth) setContainerWidth(parent.clientWidth)
        if (parent.clientHeight) setContainerHeight(parent.clientHeight)
      }
    }
    updateDimensions()
    window.addEventListener('resize', updateDimensions)
    return () => window.removeEventListener('resize', updateDimensions)
  }, [])

  // 1. Accessibility: Detect prefers-reduced-motion
  useEffect(() => {
    const mediaQuery = window.matchMedia('(prefers-reduced-motion: reduce)')
    setPrefersReducedMotion(mediaQuery.matches)
    const handleChange = (e: MediaQueryListEvent) => setPrefersReducedMotion(e.matches)
    mediaQuery.addEventListener('change', handleChange)
    return () => mediaQuery.removeEventListener('change', handleChange)
  }, [])

  // 2. Play animation safely
  const safePlay = useCallback(
    (anim: string) => {
      if (prefersReducedMotion) return
      setAvatarState(anim)
    },
    [prefersReducedMotion]
  )

  const safeExpression = useCallback(
    (expr: string) => {
      if (prefersReducedMotion) return
      setAvatarFace(expr)
    },
    [prefersReducedMotion]
  )

  // 3. React to teacher speaking & live transcript updates
  useEffect(() => {
    if (isTeacherSpeaking) {
      safePlay('listening')
      safeExpression('attentive-left')
      if (latestTranscript) {
        // Strip speech artifacts, bracket directives and trim
        const clean = stripSpeechControlArtifacts(latestTranscript.replace(/\[[^\]]+\]/g, '')).trim()
        if (clean) {
          setLastSpeechBubble(clean.length > 120 ? clean.slice(-120) + '...' : clean)
          setSpeechBubbleOpen(true)
        }
      }
    } else if (isQuestionActive) {
      safePlay('excited')
      safeExpression('curious-left')
      setSpeechBubbleOpen(true)
    } else {
      safePlay('idle')
      safeExpression('neutral')
    }
  }, [isTeacherSpeaking, latestTranscript, isQuestionActive, safePlay, safeExpression])

  // 4. Interactive giggle on click (skipped when finishing a drag)
  const [dragPos, setDragPos] = useState<{ x: number; y: number } | null>(null)
  const [isDragging, setIsDragging] = useState(false)
  const justDraggedRef = useRef(false)
  const dragStateRef = useRef<{
    active: boolean
    moved: boolean
    startX: number
    startY: number
    origX: number
    origY: number
    elW: number
    elH: number
    parentW: number
    parentH: number
  } | null>(null)

  const handleAvatarPointerDown = (e: React.PointerEvent<HTMLDivElement>) => {
    const asideEl = containerRef.current
    const parentEl = asideEl?.offsetParent as HTMLElement | null
    if (!asideEl || !parentEl) return
    const asideRect = asideEl.getBoundingClientRect()
    const parentRect = parentEl.getBoundingClientRect()
    e.currentTarget.setPointerCapture?.(e.pointerId)
    dragStateRef.current = {
      active: true,
      moved: false,
      startX: e.clientX,
      startY: e.clientY,
      origX: asideRect.left - parentRect.left,
      origY: asideRect.top - parentRect.top,
      elW: asideRect.width,
      elH: asideRect.height,
      parentW: parentRect.width,
      parentH: parentRect.height,
    }
    setIsDragging(true)
  }

  const handleAvatarPointerMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = dragStateRef.current
    if (!st?.active) return
    const dx = e.clientX - st.startX
    const dy = e.clientY - st.startY
    if (!st.moved && Math.hypot(dx, dy) > 5) {
      st.moved = true
    }
    if (!st.moved) return
    const pad = 12
    const maxX = Math.max(pad, st.parentW - st.elW - pad)
    const maxY = Math.max(pad, st.parentH - st.elH - 48)
    setDragPos({
      x: Math.min(maxX, Math.max(pad, st.origX + dx)),
      y: Math.min(maxY, Math.max(pad, st.origY + dy)),
    })
  }

  const handleAvatarPointerEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    const st = dragStateRef.current
    if (!st) return
    e.currentTarget.releasePointerCapture?.(e.pointerId)
    const wasMoved = st.moved
    dragStateRef.current = null
    setIsDragging(false)
    if (wasMoved) {
      justDraggedRef.current = true
      setTimeout(() => {
        justDraggedRef.current = false
      }, 100)
      setDragPos((curr) => {
        if (!curr) return curr
        const pad = 14
        const maxX = Math.max(pad, st.parentW - st.elW - pad)
        const snapX = curr.x + st.elW / 2 < st.parentW / 2 ? pad : maxX
        return { x: snapX, y: curr.y }
      })
    }
  }

  const handleSobiClick = () => {
    if (justDraggedRef.current) return
    setIsGiggling(true)
    safePlay('laughing')
    safeExpression('joyful-wide')
    const cheerfulTips = [
      'Focus on the whiteboard notes - you are mastering this!',
      'Got a question? Speak anytime or write your thoughts.',
      'Toppers always write their given data, formula, and units!',
      'Take your time - learning deeply is what matters.',
    ]
    const randomTip = cheerfulTips[Math.floor(Math.random() * cheerfulTips.length)]
    setLastSpeechBubble(randomTip)
    setSpeechBubbleOpen(true)

    setTimeout(() => {
      setIsGiggling(false)
      if (isQuestionActive) {
        safePlay('excited')
        safeExpression('curious-left')
      } else {
        safePlay('idle')
        safeExpression('neutral')
      }
    }, 2800)
  }

  // 5. Handle answer submission (typed)
  const handleAnswerSubmit = (e?: React.FormEvent) => {
    e?.preventDefault()
    if (!typedAnswer.trim() || isSubmitting) return

    const answer = typedAnswer.trim()
    setIsSubmitting(true)
    safePlay('working')
    safeExpression('attentive-left')
    setLastSpeechBubble(`Recorded answer: "${answer}". Sending to tutor...`)
    setTypedAnswer('')

    try {
      onSubmitAnswer?.(answer)
    } catch (err) {
      console.error('[SobiCompanion] submit error:', err)
    } finally {
      setTimeout(() => {
        setIsSubmitting(false)
      }, 2000)
    }
  }

  // 6. Speech recognition fallback for dictating in pod
  const handleToggleDictation = () => {
    if (typeof window === 'undefined') return
    const SpeechRecognition =
      (window as any).SpeechRecognition || (window as any).webkitSpeechRecognition
    if (!SpeechRecognition) {
      setLastSpeechBubble('Microphone active - speak naturally into your mic!')
      return
    }

    if (isDictating) {
      setIsDictating(false)
      return
    }

    try {
      const recognition = new SpeechRecognition()
      recognition.continuous = false
      recognition.interimResults = false
      recognition.lang = 'en-IN'

      recognition.onstart = () => {
        setIsDictating(true)
        safePlay('listening')
        safeExpression('attentive-left')
      }

      recognition.onresult = (event: any) => {
        const transcript = event.results?.[0]?.[0]?.transcript || ''
        if (transcript.trim()) {
          setTypedAnswer('')
          setIsSubmitting(true)
          setLastSpeechBubble(`Spoken answer: "${transcript.trim()}". Evaluating...`)
          safePlay('working')
          safeExpression('attentive-left')
          onVoiceAnswer?.(transcript.trim())
          setTimeout(() => setIsSubmitting(false), 2000)
        }
      }

      recognition.onerror = () => {
        setIsDictating(false)
      }

      recognition.onend = () => {
        setIsDictating(false)
      }

      recognition.start()
    } catch (err) {
      console.warn('[SobiCompanion] recognition start error:', err)
      setIsDictating(false)
    }
  }

  // 7. Movable corner docking (defaults bottom-right, snaps to nearest edge after drag like WhatsApp PiP)
  return (
    <aside
      ref={containerRef}
      style={
        dragPos
          ? {
              position: 'absolute',
              left: `${dragPos.x}px`,
              top: `${dragPos.y}px`,
              zIndex: 25,
              transition: isDragging ? 'none' : 'left 220ms cubic-bezier(0.22, 1, 0.36, 1), top 220ms cubic-bezier(0.22, 1, 0.36, 1)',
            }
          : {
              position: 'absolute',
              bottom: '48px',
              right: '18px',
              zIndex: 25,
            }
      }
      aria-label="Sobi Intelligent Whiteboard Companion"
      className="select-none pointer-events-none flex flex-col items-end"
    >
      {/* Main Avatar & Interactive Pod Area */}
      <div className="flex items-center gap-3 justify-end pointer-events-auto">
        {/* Interactive Response Pod (Glides with Sobi and opens when question is active) */}
        {isQuestionActive && (
          <div className="p-3 rounded-2xl bg-white/95 backdrop-blur-xl border border-[#255D88]/30 shadow-[0_16px_40px_rgba(37,93,136,0.15)] w-[260px] sm:w-[290px] animate-in fade-in zoom-in-95 duration-300">
            <div className="flex items-center justify-between pb-2 mb-2 border-b border-[#E5E3DB]">
              <span className="text-[10px] font-mono font-bold uppercase tracking-wider text-[#255D88] flex items-center gap-1.5">
                <span className="w-1.5 h-1.5 rounded-full bg-[#255D88] animate-ping" />
                <span>Your Answer</span>
              </span>
              <span className="text-[10px] text-[#7A7C75] font-mono flex items-center gap-1">
                <span>Speak or Type</span>
                <ArrowRight className="w-3 h-3 text-[#255D88]" />
              </span>
            </div>

            <form onSubmit={handleAnswerSubmit} className="space-y-2">
              <div className="relative">
                <input
                  type="text"
                  value={typedAnswer}
                  onChange={(e) => setTypedAnswer(e.target.value)}
                  placeholder="Type answer or speak..."
                  disabled={isSubmitting}
                  className="w-full pl-3 pr-8 py-2 text-xs rounded-xl bg-[#F8F6F0] border border-[#E5E3DB] text-[#171817] placeholder-[#7A7C75] focus:outline-none focus:ring-2 focus:ring-[#255D88]/40 focus:border-[#255D88] transition-all font-sans"
                />
                <button
                  type="button"
                  onClick={handleToggleDictation}
                  className={`absolute right-1.5 top-1.5 p-1 rounded-lg transition-colors cursor-pointer ${
                    isDictating
                      ? 'bg-rose-100 text-rose-600 animate-pulse'
                      : 'text-[#7A7C75] hover:text-[#171817] hover:bg-black/5'
                  }`}
                  title={isDictating ? 'Stop microphone dictation' : 'Click to speak answer'}
                >
                  {isDictating ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
                </button>
              </div>

              <div className="flex items-center justify-between gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    onSubmitAnswer?.('Understood, move to next concept')
                  }}
                  className="px-2 py-1 rounded-lg bg-[#52715D]/15 text-[#52715D] hover:bg-[#52715D]/25 text-[10px] font-semibold transition-colors cursor-pointer"
                  title="Understood, advance to next concept"
                >
                  Understood · Next
                </button>
                <button
                  type="submit"
                  disabled={!typedAnswer.trim() || isSubmitting}
                  className="px-3 py-1.5 rounded-xl bg-[#255D88] text-white text-xs font-semibold hover:bg-[#1C486B] disabled:opacity-40 disabled:cursor-not-allowed transition-all cursor-pointer flex items-center gap-1.5 shadow-xs"
                >
                  <span>Submit</span>
                  <CornerDownLeft className="w-3 h-3" />
                </button>
              </div>
            </form>
          </div>
        )}

        {/* Sobi Avatar Sphere (Cute procedural 3D mascot with blush glow, draggable like WhatsApp PiP) */}
        <div
          onPointerDown={handleAvatarPointerDown}
          onPointerMove={handleAvatarPointerMove}
          onPointerUp={handleAvatarPointerEnd}
          onPointerCancel={handleAvatarPointerEnd}
          onClick={handleSobiClick}
          style={{ touchAction: 'none' }}
          className={`cursor-grab active:cursor-grabbing transition-all duration-300 hover:scale-105 active:scale-95 flex items-center justify-center relative w-[52px] h-[52px] sm:w-[88px] sm:h-[88px] rounded-full shrink-0 ${
            isQuestionActive
              ? 'ring-4 ring-[#255D88]/30 shadow-[0_0_24px_rgba(37,93,136,0.35)]'
              : 'ring-2 ring-[#52715D]/20 shadow-[0_10px_25px_rgba(23,24,23,0.1)]'
          } ${isGiggling ? 'animate-bounce' : ''}`}
          title="Sobi - Interactive Classroom Companion"
        >
          {/* Pointer Cue from Sobi to response pod */}
          {isQuestionActive && (
            <div
              className="absolute -left-2 top-1/2 -translate-y-1/2 w-0 h-0 border-y-[6px] border-y-transparent border-r-[8px] border-r-[#255D88] drop-shadow-xs animate-pulse"
              title="Sobi pointing to input pod"
            />
          )}

          <SobiAvatar
            ref={avatarRef}
            size={72}
            paused={prefersReducedMotion}
            state={avatarState}
            face={avatarFace !== 'neutral' ? avatarFace : undefined}
            ariaLabel="Sobi Companion"
          />

          {/* Question Active Alert Badge */}
          {isQuestionActive && (
            <span className="absolute -top-1 -left-1 bg-[#255D88] text-white p-1 rounded-full shadow-xs animate-bounce">
              <HelpCircle className="w-3.5 h-3.5" />
            </span>
          )}

          {/* Teacher Speaking Live Waveform Badge */}
          {isTeacherSpeaking && !isQuestionActive && (
            <span className="absolute -top-1 -right-1 bg-[#52715D] text-white px-1.5 py-0.5 rounded-full text-[9px] font-mono shadow-xs flex items-center gap-1">
              <span className="w-1.5 h-1.5 rounded-full bg-white animate-pulse" />
              <span>LIVE</span>
            </span>
          )}
        </div>
      </div>
    </aside>
  )
}
