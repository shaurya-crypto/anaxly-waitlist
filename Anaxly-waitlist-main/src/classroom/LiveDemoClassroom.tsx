import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import './classroom.css'
import {
  ArrowLeft,
  ArrowRight,
  Check,
  ChevronRight,
  Clock,
  Loader2,
  Mic,
  MicOff,
  Play,
  RotateCcw,
  X,
} from 'lucide-react'
import { WhiteboardWorkspace } from '@/components/whiteboard/WhiteboardWorkspace'
import type { GreenChalkboardRef } from '@/components/whiteboard/GreenChalkboard'
import type { MafsGraphCanvasProps } from '@/components/whiteboard/MafsGraphCanvas'
import type { ActiveHighlight } from '@/components/whiteboard/LiveChalkSubtitleStreamer'
import type { VisualizationSceneType } from '@/components/whiteboard/scenes/sceneTypes'
import { GeminiLiveClient } from '@/services/geminiWebSocket'
import { AudioStreamer } from '@/services/audioStreamer'
import { AudioPlayer } from '@/services/audioPlayer'
import { PedagogicalStateManager } from '@/services/pedagogicalStateManager'
import {
  cleanChalkboardTypography,
  stripBracketDirectives,
  stripSpeechControlArtifacts,
} from '@/components/whiteboard/chalkboardTypography'
import { isValidGraphPayload } from '@/lib/graphGating'
import { requestDemoSession } from '../lib/demoMediaApi'
import { ClassroomControlBar } from './components/ClassroomControlBar'
import {
  buildCrashCourseDemoPrompts,
  DEMO_DURATION_SECONDS,
  type DemoLanguage,
  FIXED_DEMO_VOICE,
  SESSION_1_DATA,
} from './config/crashCourseSession1'

const LANGUAGE_OPTIONS: Array<{ id: DemoLanguage; label: string }> = [
  { id: 'Hinglish', label: 'Hinglish' },
  { id: 'English', label: 'English' },
  { id: 'Hindi', label: 'Hindi' },
]

function formatTimer(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds))
  const m = Math.floor(s / 60)
  const rem = s % 60
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`
}

export default function LiveDemoClassroom() {
  const navigate = useNavigate()

  // Pre-start lobby state (ONLY Name + Language)
  const [studentName, setStudentName] = useState<string>('')
  const [selectedLanguage, setSelectedLanguage] = useState<DemoLanguage>('Hinglish')
  const [phase, setPhase] = useState<'lobby' | 'connecting' | 'active' | 'ended'>('lobby')
  const [demoRunId, setDemoRunId] = useState<number>(1)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [micWarning, setMicWarning] = useState<string | null>(null)
  const [timeLeft, setTimeLeft] = useState<number>(DEMO_DURATION_SECONDS)

  const [cooldownRemainingMin, setCooldownRemainingMin] = useState<number>(() => {
    if (typeof window === 'undefined') return 0
    const raw = Number(localStorage.getItem('anaxly_demo_last_used_at') || 0)
    if (!raw) return 0
    const remainingMs = 60 * 60 * 1000 - (Date.now() - raw)
    return remainingMs > 0 ? Math.ceil(remainingMs / 60000) : 0
  })

  useEffect(() => {
    if (cooldownRemainingMin <= 0 || typeof window === 'undefined') return
    const id = window.setInterval(() => {
      const raw = Number(localStorage.getItem('anaxly_demo_last_used_at') || 0)
      if (!raw) {
        setCooldownRemainingMin(0)
        return
      }
      const remainingMs = 60 * 60 * 1000 - (Date.now() - raw)
      setCooldownRemainingMin(remainingMs > 0 ? Math.ceil(remainingMs / 60000) : 0)
    }, 30000)
    return () => window.clearInterval(id)
  }, [cooldownRemainingMin])

  // Classroom stage state (matching Crash Course UI)
  const [currentConceptIndex, setCurrentConceptIndex] = useState<number>(0)
  const [completedConcepts, setCompletedConcepts] = useState<string[]>([])
  const [sidePanel, setSidePanel] = useState<'chat' | 'concepts' | null>(null)
  const [conceptsOpen, setConceptsOpen] = useState<boolean>(false)
  const [captionsOn, setCaptionsOn] = useState<boolean>(true)
  const [isPaused, setIsPaused] = useState<boolean>(false)
  const [isMicMuted, setIsMicMuted] = useState<boolean>(false)
  const [isTeacherSpeaking, setIsTeacherSpeaking] = useState<boolean>(false)
  const [latestTranscript, setLatestTranscript] = useState<string>('')
  const [activeHighlight, setActiveHighlight] = useState<ActiveHighlight | null>(null)
  const [activeGraph, setActiveGraph] = useState<MafsGraphCanvasProps | null>(null)
  const [activeSceneType, setActiveSceneType] = useState<VisualizationSceneType | null>(null)
  const [activeSceneParams, setActiveSceneParams] = useState<Record<string, any>>({})
  const [activeSceneTitle, setActiveSceneTitle] = useState<string | undefined>(undefined)
  const [generatingDiagramTitle, setGeneratingDiagramTitle] = useState<string | null>(null)
  const [chatDraft, setChatDraft] = useState<string>('')
  const [recentMessages, setRecentMessages] = useState<Array<{ sender: 'user' | 'teacher'; text: string }>>([])

  const boardRef = useRef<GreenChalkboardRef | null>(null)
  const geminiRef = useRef<GeminiLiveClient | null>(null)
  const streamerRef = useRef<AudioStreamer | null>(null)
  const playerRef = useRef<AudioPlayer | null>(null)
  const userVolumeRef = useRef<number>(0)
  const pedManagerRef = useRef<PedagogicalStateManager>(new PedagogicalStateManager())
  const oneMinWarningSentRef = useRef<boolean>(false)
  const starterBootstrappedRef = useRef<boolean>(false)
  const resumptionHandleRef = useRef<string | null>(null)
  const reconnectAttemptsRef = useRef<number>(0)
  const isManualEndRef = useRef<boolean>(false)
  const isReconnectingRef = useRef<boolean>(false)
  const phaseRef = useRef(phase)
  phaseRef.current = phase
  const recentMessagesRef = useRef(recentMessages)
  recentMessagesRef.current = recentMessages
  const currentConceptIndexRef = useRef(currentConceptIndex)
  currentConceptIndexRef.current = currentConceptIndex

  const keyConceptsList = SESSION_1_DATA.keyConcepts
  const progressPercent =
    keyConceptsList.length > 0
      ? Math.min(100, Math.round((completedConcepts.length / keyConceptsList.length) * 100))
      : 0

  const waitForBoardReady = useCallback(async (timeoutMs = 5000): Promise<GreenChalkboardRef | null> => {
    const startedAt = Date.now()
    while (Date.now() - startedAt < timeoutMs) {
      const api = boardRef.current
      if (api && (api.isReady ? api.isReady() : true)) {
        return api
      }
      await new Promise((r) => setTimeout(r, 60))
    }
    return boardRef.current
  }, [])

  useEffect(() => {
    void import('@excalidraw/excalidraw')
  }, [])

  useEffect(() => {
    if (phase === 'connecting') {
      setDemoRunId((prev) => prev + 1)
    }
    if (phase !== 'active') {
      starterBootstrappedRef.current = false
    }
  }, [phase])

  // Bootstrap Session 1 title & first concept heading on the board once active
  useEffect(() => {
    if (phase !== 'active' || starterBootstrappedRef.current) return
    starterBootstrappedRef.current = true
    let cancelled = false

    ;(async () => {
      const boardApi = await waitForBoardReady(5500)
      if (cancelled || !boardApi) return
      try {
        await boardApi.drawTitle?.(SESSION_1_DATA.moduleTitle)
        await boardApi.drawNote?.(
          'Basics: Variable = unknown number (x, y) | Equation = math balance (LHS = RHS) | 2 unknowns need 2 equations',
        )
      } catch {
        // Ignore initial board write race
      }
    })()

    return () => {
      cancelled = true
    }
  }, [phase, waitForBoardReady])

  const cleanupSession = useCallback(async () => {
    try {
      streamerRef.current?.stop()
    } catch {}
    streamerRef.current = null

    try {
      geminiRef.current?.disconnect()
    } catch {}
    geminiRef.current = null

    try {
      await playerRef.current?.close()
    } catch {}
    playerRef.current = null

    setIsTeacherSpeaking(false)
  }, [])

  useEffect(() => {
    return () => {
      document.body.classList.remove('demo-class-active')
      void cleanupSession()
    }
  }, [cleanupSession])

  useEffect(() => {
    document.body.classList.toggle('demo-class-active', phase === 'active')
    return () => {
      document.body.classList.remove('demo-class-active')
    }
  }, [phase])

  // 7-minute countdown timer
  useEffect(() => {
    if (phase !== 'active' || isPaused) return
    const id = window.setInterval(() => {
      setTimeLeft((prev) => {
        if (prev <= 1) {
          window.clearInterval(id)
          void cleanupSession()
          setPhase('ended')
          return 0
        }
        return prev - 1
      })
    }, 1000)
    return () => window.clearInterval(id)
  }, [phase, isPaused, cleanupSession])

  useEffect(() => {
    if (phase !== 'active' || timeLeft > 45 || oneMinWarningSentRef.current) return
    oneMinWarningSentRef.current = true
    geminiRef.current?.sendBoardContext(
      '[DEMO_TIMER_NOTICE]: Less than 45 seconds remain in this live demo class. Wrap up cleanly and deliver a short summary.',
    )
  }, [phase, timeLeft])

  const advanceConcept = useCallback((targetIndex?: number) => {
    const prevIdx = currentConceptIndexRef.current
    const nextIdx =
      typeof targetIndex === 'number'
        ? Math.max(0, Math.min(keyConceptsList.length - 1, targetIndex))
        : Math.min(keyConceptsList.length - 1, prevIdx + 1)

    setCompletedConcepts((prev) => {
      const next = new Set(prev)
      for (let i = 0; i <= prevIdx; i++) {
        if (keyConceptsList[i]) next.add(keyConceptsList[i])
      }
      return Array.from(next)
    })
    setCurrentConceptIndex(nextIdx)
    setActiveGraph(null)

    const nextTitle = keyConceptsList[nextIdx]
    if (nextTitle) {
      geminiRef.current?.sendBoardContext(
        `[CONCEPT_ADVANCE]: Student moved to Concept ${nextIdx + 1} of ${keyConceptsList.length}: "${nextTitle}". Teach this concept now on the chalkboard.`,
      )
    }
  }, [keyConceptsList])

  const handleChalkboardToolCall = useCallback(
    async (action: string, content: any, color?: string) => {
      const normalized = (action || '').toLowerCase().trim()

      let effectiveAction = normalized
      let effectiveContent = content
      if (normalized === 'write_chalkboard' && typeof content === 'object' && content !== null) {
        effectiveAction = String(content.action || 'draw_step').toLowerCase()
        effectiveContent = content.content ?? content
        color = color || content.color
      }

      if (effectiveAction === 'draw_graph' || effectiveAction === 'plot_mathematical_graph') {
        let rawPayload: Record<string, any> =
          typeof effectiveContent === 'object' && effectiveContent !== null ? effectiveContent : {}
        if (typeof effectiveContent === 'string' && effectiveContent.trim()) {
          try {
            const parsed = JSON.parse(effectiveContent)
            if (parsed && typeof parsed === 'object') rawPayload = parsed
          } catch {
            const trimmedStr = effectiveContent.trim()
            if (!trimmedStr.includes('|')) {
              const candidateFormula = trimmedStr.replace(/^y\s*=\s*/i, '').trim()
              if (candidateFormula && isValidGraphPayload({ formula: candidateFormula })) {
                rawPayload = { formula: candidateFormula }
              }
            }
            if (Object.keys(rawPayload).length === 0) {
              const api = (boardRef.current?.isReady?.() ? boardRef.current : await waitForBoardReady(5000)) || boardRef.current
              if (api?.drawGraph) {
                api.drawGraph(effectiveContent)
                return { status: 'displayed' }
              }
            }
          }
        }
        if (!isValidGraphPayload(rawPayload)) {
          return { status: 'skipped', reason: 'Empty or invalid graph payload.' }
        }
        setActiveGraph(rawPayload as MafsGraphCanvasProps)
        return { status: 'displayed' }
      }

      if (effectiveAction === 'close_graph') {
        setActiveGraph(null)
        return { status: 'closed' }
      }

      if (effectiveAction === 'concept_done' || effectiveAction === 'concept_completed') {
        advanceConcept()
        return { status: 'advanced' }
      }

      if (effectiveAction === 'render_svg_diagram') {
        setGeneratingDiagramTitle(String(effectiveContent?.title || 'Diagram'))
        window.setTimeout(() => setGeneratingDiagramTitle(null), 1800)
      }

      const api = (boardRef.current?.isReady?.() ? boardRef.current : await waitForBoardReady(5000)) || boardRef.current
      if (!api) return { status: 'queued' }

      if (effectiveAction === 'draw_title' || effectiveAction === 'title') {
        return api.drawTitle?.(String(effectiveContent || ''))
      }
      if (effectiveAction === 'draw_note' || effectiveAction === 'note') {
        return api.drawNote?.(effectiveContent)
      }
      if (effectiveAction === 'draw_step' || effectiveAction === 'step') {
        return api.drawStep?.(effectiveContent)
      }
      if (effectiveAction === 'draw_highlight_box' || effectiveAction === 'highlight_box') {
        return api.drawHighlightBox?.(String(effectiveContent || ''), color)
      }
      if (effectiveAction === 'draw_question' || effectiveAction === 'question') {
        return api.drawQuestion?.(String(effectiveContent || ''))
      }
      if (effectiveAction === 'draw_exam_question' || effectiveAction === 'exam_question') {
        const obj = typeof effectiveContent === 'object' && effectiveContent !== null ? effectiveContent : null
        return api.drawExamQuestion?.(
          obj ? String(obj.question || obj.text || JSON.stringify(obj)) : String(effectiveContent || ''),
          obj?.modelAnswer,
          obj?.marks,
          color,
        )
      }
      if (effectiveAction === 'draw_flowchart' || effectiveAction === 'flowchart') {
        return api.drawFlowchart?.(effectiveContent)
      }
      if (effectiveAction === 'draw_table' || effectiveAction === 'table') {
        return api.drawTable?.(typeof effectiveContent === 'string' ? effectiveContent : JSON.stringify(effectiveContent))
      }
      if (effectiveAction === 'draw_shape' || effectiveAction === 'shape') {
        return api.drawShape?.(effectiveContent)
      }
      if (effectiveAction === 'draw_numerical' || effectiveAction === 'numerical' || effectiveAction === 'worked_example' || effectiveAction === 'solve') {
        return api.drawNumericalSolution?.(effectiveContent)
      }
      if (effectiveAction === 'draw_image' || effectiveAction === 'image') {
        const obj = typeof effectiveContent === 'object' && effectiveContent !== null ? effectiveContent : { url: String(effectiveContent || '') }
        return api.drawImage?.(obj.url || '', obj.title || 'Diagram', obj.caption || '')
      }
      if (effectiveAction === 'draw_video' || effectiveAction === 'video') {
        const obj = typeof effectiveContent === 'object' && effectiveContent !== null ? effectiveContent : { title: String(effectiveContent || 'Video Demonstration') }
        return api.drawVideoCard?.(obj.title || 'Demonstration', obj.description || '', obj.url || '', obj.mimeType)
      }
      if (effectiveAction === 'render_svg_diagram') {
        const obj = typeof effectiveContent === 'object' && effectiveContent !== null ? effectiveContent : { title: String(effectiveContent || 'Scientific Diagram') }
        return api.drawSvgDiagram?.(obj.title || 'Scientific Diagram', obj.svg || '', obj.caption || '')
      }
      if (effectiveAction === 'draw_rough_work' || effectiveAction === 'rough_work') {
        return api.drawRoughWork?.(String(effectiveContent || ''))
      }
      if (effectiveAction === 'highlight_text') {
        const txt = typeof effectiveContent === 'string' ? effectiveContent : String(effectiveContent?.text || '')
        if (txt) {
          setActiveHighlight({ text: txt, color, timestamp: Date.now() })
          return api.highlightText(txt, color)
        }
        return false
      }

      if (typeof effectiveContent === 'string') {
        api.handleAiDirective(effectiveContent)
        return { status: 'ok' }
      }
      return api.drawStep(effectiveContent, color)
    },
    [advanceConcept, waitForBoardReady],
  )

  const handleVisualAction = useCallback(
    (action: string, params: Record<string, any>) => {
      if (action === 'SHOW_GRAPH' || action === 'plot_mathematical_graph') {
        handleChalkboardToolCall('plot_mathematical_graph', params)
        return
      }
      if (action === 'SHOW_SCENE' || action === 'open_interactive_simulation') {
        const sceneType = (params.scene_type || params.sceneType || 'geometry_3d') as VisualizationSceneType
        setActiveSceneType(sceneType)
        setActiveSceneParams(params.parameters || params.params || {})
        setActiveSceneTitle(params.title || 'Interactive 3D View')
      }
    },
    [handleChalkboardToolCall],
  )

  const startDemo = useCallback(async () => {
    const cleanName = studentName.trim()
    if (!cleanName) {
      setErrorMsg('Please enter your name before starting.')
      return
    }

    setErrorMsg(null)
    setMicWarning(null)
    setPhase('connecting')
    setTimeLeft(DEMO_DURATION_SECONDS)
    setCurrentConceptIndex(0)
    setCompletedConcepts([])
    setIsPaused(false)
    setActiveGraph(null)
    setActiveSceneType(null)
    setLatestTranscript('')
    setRecentMessages([])
    oneMinWarningSentRef.current = false
    resumptionHandleRef.current = null
    reconnectAttemptsRef.current = 0
    isManualEndRef.current = false
    isReconnectingRef.current = false
    pedManagerRef.current = new PedagogicalStateManager()

    const lastRaw = Number(localStorage.getItem('anaxly_demo_last_used_at') || 0)
    if (lastRaw && Date.now() - lastRaw < 60 * 60 * 1000) {
      const mins = Math.ceil((60 * 60 * 1000 - (Date.now() - lastRaw)) / 60000)
      setCooldownRemainingMin(mins)
      setErrorMsg(`Free demo can be used once per hour. Please try again in ~${mins} min.`)
      setPhase('lobby')
      return
    }

    try {
      const initialSessionInfo = await requestDemoSession(SESSION_1_DATA.topicId, selectedLanguage)

      const AudioCtx =
        window.AudioContext ||
        (window as unknown as { webkitAudioContext: typeof AudioContext }).webkitAudioContext
      const sharedAudioCtx = new AudioCtx({ sampleRate: 16000 })
      if (sharedAudioCtx.state === 'suspended') {
        await sharedAudioCtx.resume()
      }

      const player = new AudioPlayer((speaking) => {
        setIsTeacherSpeaking(speaking)
        streamerRef.current?.setTeacherSpeaking(speaking)
      })
      await player.init(undefined, 24000)
      playerRef.current = player

      const streamer = new AudioStreamer(
        (pcmBase64) => {
          geminiRef.current?.sendAudioChunk(pcmBase64)
        },
        () => {
          player.stopAndClear()
          geminiRef.current?.setStudentMicMuted(false)
        },
        () => {
          userVolumeRef.current = 0.6
        },
        () => {
          userVolumeRef.current = 0
        },
      )

      try {
        await streamer.start(sharedAudioCtx)
        streamerRef.current = streamer
        setIsMicMuted(false)
      } catch (micErr) {
        console.warn('[LiveDemo] Microphone unavailable, continuing in listen+type mode:', micErr)
        setMicWarning(
          micErr instanceof Error
            ? `${micErr.message} You can still hear Sobi and chat via the Chat panel.`
            : 'Microphone unavailable — use the Chat panel to reply.',
        )
        setIsMicMuted(true)
      }

      const { systemInstruction, kickoffPrompt } = buildCrashCourseDemoPrompts(cleanName, selectedLanguage)

      const connectLiveClient = async (
        sessionCfg: typeof initialSessionInfo,
        promptToSend: string,
        handle: string | null,
      ) => {
        const client = new GeminiLiveClient(
          sessionCfg.token,
          {
            onSetupComplete: () => {
              isReconnectingRef.current = false
              reconnectAttemptsRef.current = 0
              setPhase('active')
            },
            onSessionResumptionUpdate: (newHandle) => {
              if (newHandle) {
                resumptionHandleRef.current = newHandle
              }
            },
            onAudioData: (pcmData, sampleRate) => {
              player.playChunk(pcmData, sampleRate)
            },
            onInterrupted: () => {
              player.stopAndClear()
              setIsTeacherSpeaking(false)
            },
            onTurnComplete: () => {
              player.onTurnComplete()
            },
            onTranscript: (text, sender) => {
              const stripped = (text || '')
                .replace(/<\/?[a-z_][a-z0-9_-]*>?/gi, ' ')
                .replace(/\b(?:speech|thought|spoken|control\d*)\s*>/gi, ' ')
              const clean = cleanChalkboardTypography(
                stripSpeechControlArtifacts(stripBracketDirectives(stripped)),
              ).trim()
              if (!clean) return
              if (sender === 'teacher') {
                setLatestTranscript(clean)
              }
              setRecentMessages((prev) => [...prev.slice(-29), { sender, text: clean }])
            },
            onError: (err) => {
              console.error('[LiveDemo] Gemini error:', err)
              if (phaseRef.current === 'connecting' && !isReconnectingRef.current) {
                setErrorMsg(err.message || 'Live AI connection encountered an error.')
                void cleanupSession()
                setPhase('lobby')
              }
            },
            onClose: () => {
              if (isManualEndRef.current) return
              if (phaseRef.current !== 'active') return
              if (isReconnectingRef.current) return

              if (reconnectAttemptsRef.current >= 3) {
                setErrorMsg('Live connection dropped. Please restart the demo.')
                setPhase('ended')
                return
              }

              isReconnectingRef.current = true
              reconnectAttemptsRef.current += 1
              void (async () => {
                try {
                  const freshSession = await requestDemoSession(SESSION_1_DATA.topicId, selectedLanguage)
                  const historySnippet = recentMessagesRef.current
                    .slice(-8)
                    .map((m) => `${m.sender === 'user' ? cleanName : 'Sobi'}: ${m.text}`)
                    .join('\n')
                  const boardContext =
                    boardRef.current?.getCompactBoardContext?.() ||
                    boardRef.current?.getBoardSummary?.()?.fullSummary ||
                    ''
                  const resumePrompt = `[SESSION RECONNECTED]: Continue seamlessly in the exact same voice ('${FIXED_DEMO_VOICE}') without re-introducing yourself. Remember everything already covered.\n${historySnippet ? `Recent conversation:\n${historySnippet}\n` : ''}${boardContext ? `Current chalkboard:\n${boardContext}\n` : ''}Wait for ${cleanName} if you already asked a question, or continue naturally from the exact point you stopped.`
                  await connectLiveClient(freshSession, resumePrompt, resumptionHandleRef.current)
                } catch (reErr) {
                  console.error('[LiveDemo] Transparent reconnect failed:', reErr)
                  isReconnectingRef.current = false
                  setPhase('ended')
                }
              })()
            },
            onChalkboardToolCall: handleChalkboardToolCall,
            onVisualAction: handleVisualAction,
            onGetBoardContent: () =>
              boardRef.current?.getCompactBoardContext?.() || boardRef.current?.getBoardSummary()?.fullSummary || '',
            onHighlightText: (txt, _target, clr) => {
              if (txt) {
                setActiveHighlight({ text: txt, color: clr, timestamp: Date.now() })
                boardRef.current?.highlightText(txt, clr)
              }
            },
          },
          {
            model: sessionCfg.model || 'gemini-3.8-live',
            voiceName: FIXED_DEMO_VOICE,
            languageCode: sessionCfg.languageCode || 'hi-IN',
            supportedLanguages: ['en-IN', 'hi-IN'],
            preferredLanguage: selectedLanguage,
            systemInstruction,
            enableFunctionCalling: true,
            pedagogicalStateManager: pedManagerRef.current,
            resumptionHandle: handle,
            disableAutoNudges: false,
          },
        )

        geminiRef.current = client
        await client.connect()
        client.sendTextMessage(promptToSend)
      }

      await connectLiveClient(initialSessionInfo, kickoffPrompt, null)

      localStorage.setItem('anaxly_demo_last_used_at', String(Date.now()))
      setCooldownRemainingMin(60)
    } catch (err) {
      console.error('[LiveDemo] Start failed:', err)
      await cleanupSession()
      const msg = err instanceof Error ? err.message : 'Unable to start live demo right now.'
      setErrorMsg(msg)
      setPhase('lobby')
    }
  }, [cleanupSession, handleChalkboardToolCall, handleVisualAction, selectedLanguage, studentName])

  const toggleMic = () => {
    const next = !isMicMuted
    setIsMicMuted(next)
    streamerRef.current?.setMuted(next)
    geminiRef.current?.setStudentMicMuted(next)
  }

  const togglePause = () => {
    const next = !isPaused
    setIsPaused(next)
    if (next) {
      streamerRef.current?.setMuted(true)
      geminiRef.current?.setStudentMicMuted(true)
      playerRef.current?.stopAndClear()
    } else if (!isMicMuted) {
      streamerRef.current?.setMuted(false)
      geminiRef.current?.setStudentMicMuted(false)
    }
  }

  const sendStudentMessage = (text: string) => {
    const clean = text.trim()
    if (!clean || !geminiRef.current) return
    setRecentMessages((prev) => [...prev.slice(-29), { sender: 'user', text: clean }])
    geminiRef.current.sendTextMessage(clean)
    setChatDraft('')
  }

  const handleEndDemo = async () => {
    isManualEndRef.current = true
    await cleanupSession()
    setPhase('ended')
  }

  const togglePanel = (panel: 'chat' | 'concepts') => {
    setSidePanel((prev) => (prev === panel ? null : panel))
  }

  const inSession = phase === 'active'
  const statusDot =
    phase === 'connecting'
      ? 'bg-amber-400 animate-pulse'
      : isTeacherSpeaking
        ? 'bg-emerald-400 animate-pulse'
        : inSession
          ? 'bg-emerald-400'
          : 'bg-slate-400'
  const statusLabel =
    phase === 'connecting'
      ? 'Connecting…'
      : isPaused
        ? 'Paused'
        : isTeacherSpeaking
          ? 'Sobi speaking'
          : inSession
            ? 'Listening'
            : 'Ready'

  const conceptList = (
    <div className="space-y-1.5">
      {keyConceptsList.map((concept, idx) => {
        const done = completedConcepts.includes(concept)
        const current = idx === currentConceptIndex
        return (
          <button
            key={concept}
            type="button"
            onClick={() => advanceConcept(idx)}
            className={`flex w-full items-start gap-2.5 rounded-xl px-3 py-2.5 text-left text-xs transition-colors cursor-pointer ${
              current
                ? 'bg-[#1F3852] text-white font-semibold'
                : done
                  ? 'bg-emerald-50 text-emerald-900 hover:bg-emerald-100/70'
                  : 'bg-stone-50 text-[#0F172A] hover:bg-stone-100'
            }`}
          >
            <span
              className={`mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full text-[11px] font-bold ${
                current
                  ? 'bg-white text-[#1F3852]'
                  : done
                    ? 'bg-emerald-600 text-white'
                    : 'bg-stone-200 text-stone-700'
              }`}
            >
              {done && !current ? <Check className="h-3 w-3" /> : idx + 1}
            </span>
            <span className="leading-snug">{concept}</span>
          </button>
        )
      })}
    </div>
  )

  return (
    <div
      className="demo-port fixed inset-0 z-[9999] flex flex-col overflow-hidden bg-[#202124] text-[#E8EAED] font-sans antialiased"
      style={{ height: '100dvh' }}
    >
      {/* Top bar (exact Crash Course header) */}
      <header className="flex h-12 shrink-0 items-center gap-2 px-2 sm:px-4">
        <button
          type="button"
          onClick={() => {
            if (inSession) {
              void handleEndDemo()
            } else {
              navigate('/')
            }
          }}
          aria-label="Back"
          title="Back"
          className="flex h-9 w-9 shrink-0 items-center justify-center rounded-full text-[#E8EAED] hover:bg-white/10 cursor-pointer"
        >
          <ArrowLeft className="h-5 w-5" />
        </button>
        <h1 className="min-w-0 flex-1 truncate text-sm font-medium sm:text-base">
          {SESSION_1_DATA.moduleTitle}
        </h1>
        <span className="flex shrink-0 items-center gap-1.5 rounded-full bg-white/10 px-2.5 py-1 text-xs">
          <span className={`h-1.5 w-1.5 rounded-full ${statusDot}`} />
          {statusLabel}
          {inSession && <span className="tabular-nums text-[#9AA0A6] lg:hidden">· {formatTimer(timeLeft)}</span>}
        </span>
        <span className="hidden shrink-0 text-xs text-[#9AA0A6] sm:inline">
          Concept {Math.min(currentConceptIndex + 1, keyConceptsList.length)} of {keyConceptsList.length} · {progressPercent}%
        </span>
      </header>

      {/* Main stage + participant tiles + side panel */}
      <div className="flex min-h-0 flex-1 gap-2 px-2 sm:gap-3 sm:px-3">
        <section className="relative flex min-h-0 min-w-0 flex-1 flex-col overflow-hidden rounded-xl bg-[#FAF8F4] text-[#0F172A]">
          {micWarning && inSession && (
            <div className="z-40 border-b border-amber-200 bg-amber-50 px-4 py-1.5 text-center text-[11px] text-amber-900">
              {micWarning}
            </div>
          )}

          {/* Pre-start Live Demo card (ONLY Name + Language) */}
          {(phase === 'lobby' || phase === 'connecting') && (
            <div className="absolute inset-0 z-30 flex items-center justify-center overflow-y-auto bg-[#FAF8F4] p-4 sm:p-6">
              <div className="my-auto w-full max-w-xl rounded-2xl bg-[#1F3852] p-6 sm:p-8 text-white shadow-xl space-y-5">
                <div className="flex flex-wrap items-center gap-2">
                  <span className="text-xs font-medium text-white/80">Live 1-on-1 Demo</span>
                  <span className="rounded-full bg-white/10 px-3 py-0.5 text-xs font-medium text-white ring-1 ring-white/25">
                    Class 9 Maths · Ch 13 · Session 2
                  </span>
                </div>

                <div className="space-y-2">
                  <h2 className="text-2xl sm:text-3xl font-bold leading-tight text-white">
                    {SESSION_1_DATA.moduleTitle}
                  </h2>
                  <p className="text-sm leading-relaxed text-white/80">
                    {SESSION_1_DATA.description}
                  </p>
                </div>

                {errorMsg && (
                  <div className="rounded-xl border border-rose-300/40 bg-rose-950/60 px-4 py-3 text-xs text-rose-100">
                    {errorMsg}
                  </div>
                )}

                {cooldownRemainingMin > 0 && (
                  <div className="rounded-xl border border-amber-300/40 bg-amber-950/50 px-4 py-2.5 text-xs text-amber-100">
                    Free demo is limited to 1 session per hour. Next demo unlocks in ~{cooldownRemainingMin} min.
                  </div>
                )}

                <div className="space-y-4">
                  <div className="space-y-1.5">
                    <label htmlFor="demo-student-name" className="block text-xs font-semibold uppercase tracking-wider text-white/75">
                      Your Name
                    </label>
                    <input
                      id="demo-student-name"
                      type="text"
                      value={studentName}
                      onChange={(e) => {
                        setStudentName(e.target.value)
                        if (errorMsg) setErrorMsg(null)
                      }}
                      onKeyDown={(e) => {
                        if (e.key === 'Enter' && phase === 'lobby') {
                          void startDemo()
                        }
                      }}
                      placeholder="Enter your name"
                      maxLength={60}
                      className="h-11 w-full rounded-lg border border-white/20 bg-white/10 px-3.5 text-sm text-white placeholder:text-white/50 focus:border-white focus:outline-none"
                    />
                  </div>

                  <div className="space-y-1.5">
                    <span className="block text-xs font-semibold uppercase tracking-wider text-white/75">
                      Language
                    </span>
                    <div className="grid grid-cols-3 gap-2">
                      {LANGUAGE_OPTIONS.map((opt) => {
                        const active = selectedLanguage === opt.id
                        return (
                          <button
                            key={opt.id}
                            type="button"
                            onClick={() => setSelectedLanguage(opt.id)}
                            className={`h-10 rounded-lg text-sm font-semibold transition-colors cursor-pointer ${
                              active
                                ? 'bg-white text-[#1F3852]'
                                : 'bg-white/10 text-white hover:bg-white/20 ring-1 ring-white/20'
                            }`}
                          >
                            {opt.label}
                          </button>
                        )
                      })}
                    </div>
                  </div>
                </div>

                <div className="pt-1">
                  <button
                    type="button"
                    disabled={phase === 'connecting' || cooldownRemainingMin > 0}
                    onClick={() => void startDemo()}
                    className="inline-flex min-h-12 w-full sm:w-auto items-center justify-center gap-2.5 rounded-lg bg-white px-6 py-3 text-base font-semibold text-[#1F3852] shadow-xs transition-colors hover:bg-white/90 disabled:opacity-60 cursor-pointer"
                  >
                    {phase === 'connecting' ? (
                      <>
                        <Loader2 className="h-5 w-5 animate-spin" />
                        <span>Starting lesson…</span>
                      </>
                    ) : cooldownRemainingMin > 0 ? (
                      <>
                        <Clock className="h-5 w-5" />
                        <span>Unlocks in ~{cooldownRemainingMin} min</span>
                      </>
                    ) : (
                      <>
                        <Play className="h-5 w-5 fill-current" />
                        <span>Start lesson</span>
                      </>
                    )}
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Ended state */}
          {phase === 'ended' && (
            <div className="absolute inset-0 z-30 flex items-center justify-center overflow-y-auto bg-[#FAF8F4] p-4 sm:p-6">
              <div className="w-full max-w-xl rounded-2xl border border-[#E5E3DB] bg-white p-6 sm:p-8 shadow-sm text-center space-y-5">
                <div className="inline-flex items-center gap-2 rounded-full bg-emerald-50 border border-emerald-200 px-3 py-1 text-xs font-bold uppercase tracking-wider text-emerald-800">
                  <Clock className="h-3.5 w-3.5" />
                  <span>Live Demo Complete</span>
                </div>
                <h2 className="text-2xl sm:text-3xl font-extrabold text-[#0F172A]">
                  Loved the Live AI Chalkboard Class?
                </h2>
                <p className="text-sm sm:text-base text-slate-600 leading-relaxed">
                  Join the 60-day CBSE Crash Course starting 16 December for full 1-on-1 Socratic lessons, saved chalkboard notes, and board-pattern mock tests.
                </p>
                <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-1">
                  <button
                    type="button"
                    onClick={() => navigate('/crash-course')}
                    className="inline-flex h-11 w-full sm:w-auto items-center justify-center gap-2 rounded-lg bg-[#1F3852] px-5 text-sm font-semibold text-white hover:bg-[#16293d] cursor-pointer"
                  >
                    <span>Explore Crash Course</span>
                    <ArrowRight className="h-4 w-4" />
                  </button>
                  <button
                    type="button"
                    disabled={cooldownRemainingMin > 0}
                    onClick={() => setPhase('lobby')}
                    className="inline-flex h-11 w-full sm:w-auto items-center justify-center gap-2 rounded-lg border border-slate-200 bg-white px-5 text-sm font-semibold text-slate-700 hover:bg-slate-50 disabled:opacity-60 cursor-pointer"
                  >
                    <RotateCcw className="h-4 w-4" />
                    <span>{cooldownRemainingMin > 0 ? `Unlocks in ~${cooldownRemainingMin} min` : 'Restart Demo'}</span>
                  </button>
                </div>
              </div>
            </div>
          )}

          {/* Live Whiteboard Workspace */}
          <WhiteboardWorkspace
            ref={boardRef}
            moduleId={`demo_session1_${demoRunId}`}
            moduleTitle={SESSION_1_DATA.moduleTitle}
            classLevel={SESSION_1_DATA.classLevel}
            subject={SESSION_1_DATA.subject}
            keyConcepts={keyConceptsList}
            activeConceptIndex={currentConceptIndex}
            onPageChange={(pageIdx) => {
              setCurrentConceptIndex(pageIdx)
              setActiveGraph(null)
            }}
            onBoardContentChange={(summary) => geminiRef.current?.sendBoardContext(summary.fullSummary)}
            latestTranscript={latestTranscript}
            isTeacherSpeaking={isTeacherSpeaking}
            isListening={inSession && !isMicMuted}
            onSubmitStudentAnswer={(ans) => sendStudentMessage(ans)}
            onVoiceStudentAnswer={(ans) => sendStudentMessage(ans)}
            activeGraph={activeGraph}
            onCloseGraph={() => setActiveGraph(null)}
            onOpenGraphRequest={(payload) => setActiveGraph(payload)}
            activeSceneType={activeSceneType}
            activeSceneParams={activeSceneParams}
            activeSceneTitle={activeSceneTitle}
            onCloseScene={() => setActiveSceneType(null)}
            generatingDiagramTitle={generatingDiagramTitle}
            activeHighlight={activeHighlight}
            captionsOn={captionsOn}
            onConceptDone={() => advanceConcept()}
          />

          {/* Mobile floating Tutor tile */}
          {inSession && (
            <div className="absolute right-2 top-2 z-20 flex flex-col gap-2 md:hidden pointer-events-none">
              <div className="relative flex h-20 w-20 items-center justify-center overflow-hidden rounded-xl bg-[#3C4043] shadow-lg ring-1 ring-white/15">
                <div
                  className={`flex h-10 w-10 items-center justify-center rounded-full text-sm font-bold text-white transition-transform duration-200 ${
                    isTeacherSpeaking ? 'scale-110 bg-emerald-500 ring-4 ring-emerald-400/30' : 'bg-[#1F3852]'
                  }`}
                >
                  S
                </div>
                <span className="absolute bottom-1 left-1.5 text-[10px] font-medium text-white/90">Sobi</span>
              </div>
            </div>
          )}
        </section>

        {/* Desktop participant tiles (matching Crash Course right column) */}
        <aside className="hidden md:flex md:w-[220px] md:shrink-0 md:flex-col md:gap-3 md:overflow-y-auto lg:w-[260px]">
          <div className="relative flex aspect-[4/3] shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[#3C4043]">
            <div className="flex flex-col items-center gap-2">
              <div
                className={`flex h-16 w-16 items-center justify-center rounded-full text-xl font-bold text-white transition-all duration-200 ${
                  isTeacherSpeaking
                    ? 'scale-105 bg-emerald-500 ring-8 ring-emerald-400/25'
                    : 'bg-[#1F3852]'
                }`}
              >
                S
              </div>
              <span className="text-xs text-[#9AA0A6]">AI Faculty · Leda</span>
            </div>
            <div className="absolute bottom-2 left-2 rounded-md bg-black/50 px-2 py-0.5 text-xs text-white">
              Sobi{isTeacherSpeaking ? ' · speaking' : ''}
            </div>
          </div>

          <div className="relative flex aspect-[4/3] shrink-0 items-center justify-center overflow-hidden rounded-xl bg-[#3C4043]">
            <div className="flex h-14 w-14 items-center justify-center rounded-full bg-[#5F6368] text-lg font-semibold text-white">
              {(studentName.trim()[0] || 'Y').toUpperCase()}
            </div>
            <div className="absolute bottom-2 left-2 flex items-center gap-1.5 rounded-md bg-black/50 px-2 py-0.5 text-xs text-white">
              {isMicMuted ? <MicOff className="h-3 w-3 text-[#EA4335]" /> : <Mic className="h-3 w-3 text-[#81C995]" />}
              <span className="truncate max-w-[140px]">{studentName.trim() || 'You'}</span>
            </div>
          </div>
        </aside>

        {/* Side panel: concepts / chat */}
        {sidePanel && (
          <aside className="fixed inset-0 z-50 flex flex-col bg-white text-[#0F172A] md:static md:z-auto md:w-[320px] md:shrink-0 md:rounded-xl">
            <div className="flex items-center justify-between px-4 py-3 border-b border-stone-100">
              <span className="text-base font-medium">
                {sidePanel === 'chat' ? 'Chat with tutor' : `Concepts · ${progressPercent}%`}
              </span>
              <button
                type="button"
                onClick={() => setSidePanel(null)}
                aria-label="Close panel"
                className="flex h-9 w-9 items-center justify-center rounded-full hover:bg-stone-100 cursor-pointer"
              >
                <X className="h-5 w-5" />
              </button>
            </div>
            {sidePanel === 'concepts' ? (
              <div className="min-h-0 flex-1 overflow-y-auto px-3 py-3">
                <div className="mx-1 mb-3 h-1 overflow-hidden rounded-full bg-stone-200">
                  <div
                    className="h-full bg-[#1F3852] transition-all duration-500"
                    style={{ width: `${progressPercent}%` }}
                  />
                </div>
                {conceptList}
                <button
                  type="button"
                  onClick={() => advanceConcept(0)}
                  className="mt-3 px-2 text-xs text-[#1F3852] hover:underline cursor-pointer"
                >
                  Restart from first concept
                </button>
              </div>
            ) : (
              <>
                <div className="flex min-h-0 flex-1 flex-col-reverse overflow-y-auto px-4 py-3">
                  <div className="space-y-3">
                    {recentMessages.length === 0 && (
                      <p className="pt-6 text-center text-sm text-slate-500">
                        Type a question and Sobi will answer it out loud and on the board.
                      </p>
                    )}
                    {recentMessages.slice(-40).map((m, idx) => (
                      <div key={idx} className={m.sender === 'user' ? 'text-right' : ''}>
                        <p className="text-[11px] font-medium text-slate-500">
                          {m.sender === 'user' ? studentName.trim() || 'You' : 'Sobi'}
                        </p>
                        <p
                          className={`inline-block max-w-[90%] rounded-2xl px-3 py-2 text-left text-sm leading-snug ${
                            m.sender === 'user' ? 'bg-[#1F3852] text-white' : 'bg-stone-100 text-[#0F172A]'
                          }`}
                        >
                          {m.text}
                        </p>
                      </div>
                    ))}
                  </div>
                </div>
                <form
                  onSubmit={(e) => {
                    e.preventDefault()
                    sendStudentMessage(chatDraft)
                  }}
                  className="m-3 flex items-center gap-2 rounded-full bg-stone-100 py-1 pl-4 pr-1"
                >
                  <input
                    value={chatDraft}
                    onChange={(e) => setChatDraft(e.target.value)}
                    placeholder={inSession ? 'Ask your tutor…' : 'Start the lesson to chat'}
                    disabled={!inSession}
                    className="min-w-0 flex-1 bg-transparent text-sm text-[#0F172A] outline-none placeholder:text-stone-400"
                  />
                  <button
                    type="submit"
                    disabled={!inSession || !chatDraft.trim()}
                    aria-label="Send"
                    className="flex h-9 w-9 items-center justify-center rounded-full bg-[#1F3852] text-white disabled:opacity-40 cursor-pointer"
                  >
                    <ChevronRight className="h-5 w-5" />
                  </button>
                </form>
              </>
            )}
          </aside>
        )}
      </div>

      {/* Bottom Google-Meet-style Crash Course Control Bar */}
      {inSession ? (
        <ClassroomControlBar
          isMuted={isMicMuted}
          userVolumeRef={userVolumeRef}
          onToggleMute={toggleMic}
          isPaused={isPaused}
          onTogglePause={togglePause}
          captionsOn={captionsOn}
          onToggleCaptions={() => setCaptionsOn((c) => !c)}
          activePanel={sidePanel}
          onTogglePanel={togglePanel}
          conceptProgress={`${Math.min(currentConceptIndex + 1, keyConceptsList.length)}/${keyConceptsList.length}`}
          onNextConcept={() => advanceConcept()}
          onEndCall={() => void handleEndDemo()}
          onRestartDemo={() => {
            isManualEndRef.current = true
            void cleanupSession()
            setPhase('lobby')
          }}
          elapsed={formatTimer(timeLeft)}
          title={SESSION_1_DATA.shortTitle}
        />
      ) : (
        <div className="h-3 shrink-0" />
      )}

      {/* Mobile concepts bottom sheet */}
      {conceptsOpen && (
        <div className="md:hidden fixed inset-0 z-50 flex items-end bg-black/40" onClick={() => setConceptsOpen(false)}>
          <div
            className="w-full max-h-[70dvh] overflow-y-auto rounded-t-3xl bg-white p-4 pb-6 text-[#0F172A]"
            onClick={(e) => e.stopPropagation()}
          >
            <div className="flex items-center justify-between pb-2">
              <span className="text-sm font-medium">Concepts · {progressPercent}%</span>
              <button
                type="button"
                onClick={() => setConceptsOpen(false)}
                aria-label="Close"
                className="w-9 h-9 flex items-center justify-center rounded-full hover:bg-stone-100 cursor-pointer"
              >
                <X className="w-5 h-5" />
              </button>
            </div>
            {conceptList}
          </div>
        </div>
      )}
    </div>
  )
}
