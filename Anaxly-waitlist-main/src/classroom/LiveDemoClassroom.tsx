import { useCallback, useEffect, useRef, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import './classroom.css'
import './demo.css'
import {
  Activity,
  ArrowRight,
  Clock,
  GitBranch,
  Image as ImageIcon,
  Layers,
  Leaf,
  Loader2,
  Mic,
  MicOff,
  PenTool,
  Play,
  RotateCcw,
  Send,
  Sparkles,
  Table as TableIcon,
  User,
  Volume2,
  VolumeX,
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
import { isLegitimateGraphTopic, isValidGraphPayload } from '@/lib/graphGating'
import { requestDemoSession } from '../lib/demoMediaApi'

type DemoTopicId = 'photosynthesis' | 'coordinate_geometry'
type DemoLanguage = 'Hinglish' | 'English' | 'Hindi'

interface TopicConfig {
  id: DemoTopicId
  title: string
  shortTitle: string
  subject: string
  boardLabel: string
  summary: string
  highlights: string[]
  concepts: string[]
  quickPrompts: Array<{ label: string; prompt: string }>
}

const DEMO_DURATION_SECONDS = 420
const FIXED_DEMO_VOICE = 'Leda'

const TOPIC_CONFIGS: Record<DemoTopicId, TopicConfig> = {
  photosynthesis: {
    id: 'photosynthesis',
    title: 'Photosynthesis — How Plants Make Food',
    shortTitle: 'Photosynthesis',
    subject: 'Biology',
    boardLabel: 'CBSE Class 10 Science • Life Processes',
    summary:
      'Explore chloroplast anatomy, Light & Dark reactions (Calvin Cycle), balanced chemical equations, real-life leaf analogies, flowcharts, tables, and animated videos.',
    highlights: [
      'Authentic chloroplast diagram from search',
      'Full Light → Calvin Cycle process flowchart',
      'Light vs Dark Reaction comparison table',
      'Animated video unlocked on doubt or request',
    ],
    concepts: [
      '1. Leaf as Food Factory & Raw Materials',
      '2. Chloroplast Structure & Balanced Equation',
      '3. Light Reaction & Photolysis (Grana)',
      '4. Calvin Cycle / Dark Reaction (Stroma)',
      '5. Board Question & Limiting Factors',
    ],
    quickPrompts: [
      {
        label: 'I didn’t understand',
        prompt:
          'I did not understand this well. Please explain simply with an everyday real-life example and show an animated video so I can see how it works.',
      },
      {
        label: 'Show animated video',
        prompt: 'Can you show me an animated video of photosynthesis to visualize the whole process?',
      },
      {
        label: 'Draw full flowchart',
        prompt: 'Please draw a complete branching/cyclical flowchart showing Light Reaction and Calvin Cycle on the chalkboard.',
      },
      {
        label: 'Comparison table',
        prompt: 'Can you draw a comparison table of Light Reaction vs Dark Reaction (Calvin Cycle) on the board?',
      },
      {
        label: 'Show chloroplast image',
        prompt: 'Please show a clean labeled diagram image of chloroplast and photosynthesis on the chalkboard.',
      },
      {
        label: 'Board exam question',
        prompt: 'Give me one authentic CBSE Class 10 board-exam question on photosynthesis and write it on the board.',
      },
    ],
  },
  coordinate_geometry: {
    id: 'coordinate_geometry',
    title: 'Coordinate Geometry — Cartesian Plane & Distance Formula',
    shortTitle: 'Coordinate Geometry',
    subject: 'Mathematics',
    boardLabel: 'CBSE Class 10 Maths • Chapter 7',
    summary:
      'Plot points, triangles & segments live on an interactive Cartesian graph, derive the Distance Formula via Pythagoras, view quadrant tables, and solve board numericals step by step.',
    highlights: [
      'Live interactive Cartesian graph plotting',
      'Right-triangle Distance Formula visualization',
      'Quadrant sign table & solving flowchart',
      'Animated video if a concept feels tricky',
    ],
    concepts: [
      '1. Cartesian Axes & Quadrant Signs',
      '2. Plotting Points & Right Triangle on Graph',
      '3. Distance Formula Derivation & Examples',
      '4. Section Formula & Midpoint',
      '5. Board-Exam Distance Numerical',
    ],
    quickPrompts: [
      {
        label: 'Plot points & triangle',
        prompt:
          'Can you plot points A(2, 3) and B(6, 6) with segments forming a right triangle on the coordinate graph and compute the distance?',
      },
      {
        label: 'I didn’t understand',
        prompt:
          'I am confused about why the Distance Formula uses Pythagoras theorem. Explain simply with a visual graph and show an animated video.',
      },
      {
        label: 'Quadrant sign table',
        prompt: 'Please draw a clear Quadrant Sign Table (Quadrants I, II, III, IV) on the chalkboard.',
      },
      {
        label: 'Draw solving flowchart',
        prompt: 'Draw a full decision flowchart showing when to use Distance Formula vs Midpoint vs Section Formula.',
      },
      {
        label: 'Show animated video',
        prompt: 'Can you show me a short animated video on Coordinate Geometry and the Distance Formula?',
      },
      {
        label: 'Board exam question',
        prompt: 'Pose an authentic CBSE Class 10 Coordinate Geometry board-exam numerical and write Given and Formula on the board.',
      },
    ],
  },
}

const LANGUAGE_OPTIONS: Array<{ id: DemoLanguage; label: string; hint: string }> = [
  { id: 'Hinglish', label: 'Hinglish', hint: 'Natural Hindi + English mix (most popular)' },
  { id: 'English', label: 'English', hint: 'Clear Indian academic English' },
  { id: 'Hindi', label: 'Hindi', hint: 'Pure conversational Hindi explanations' },
]

function buildSystemInstruction(topic: TopicConfig, language: DemoLanguage, studentName: string): string {
  const cleanName = studentName.trim() || 'Student'
  const languageDirective =
    language === 'Hinglish'
      ? 'STRICT SPOKEN LANGUAGE & ACCENT LOCK: Speak 100% in natural Indian Hinglish (warm Indian accent, conversational Hindi + English mixed seamlessly in every sentence, e.g., "Dekho, jab light leaf par padti hai..."). Keep ALL chalkboard text in crisp English & standard Unicode mathematical notation.'
      : language === 'Hindi'
        ? 'STRICT SPOKEN LANGUAGE & ACCENT LOCK: Speak 100% in clear, natural conversational Hindi with a warm Indian Hindi accent. Do NOT speak full English sentences—explain every concept, analogy, and question in Hindi. Keep ALL chalkboard text in clean readable English & standard Unicode notation.'
        : 'STRICT SPOKEN LANGUAGE & ACCENT LOCK: Speak 100% in clear Indian academic English with a natural Indian English accent. Do NOT switch to Hindi words or phrases. Keep ALL chalkboard text in crisp English & standard Unicode notation.'

  const topicSpecificRules =
    topic.id === 'coordinate_geometry'
      ? `
TOPIC: CBSE Class 10 Mathematics — Coordinate Geometry (Chapter 7)
CURRICULUM GROUNDING:
- Cartesian Plane: X-axis (abscissa), Y-axis (ordinate), Origin O(0, 0), Quadrants I (+,+), II (-,+), III (-,-), IV (+,-).
- Distance Formula: d = √((x₂ − x₁)² + (y₂ − y₁)²), derived directly from Pythagoras' Theorem on right triangle △ABC with Δx = |x₂ − x₁| and Δy = |y₂ − y₁|. Distance from origin: √(x² + y²).
- Section Formula: P(x, y) = ((m₁x₂ + m₂x₁)/(m₁ + m₂), (m₁y₂ + m₂y₁)/(m₁ + m₂)), Midpoint = ((x₁+x₂)/2, (y₁+y₂)/2).
- Collinearity check: AB + BC = AC, triangle classification via side lengths.

MANDATORY LIVE TOOL USAGE FOR COORDINATE GEOMETRY:
1. CAPABILITY GUARANTEE: You HAVE live working \`plot_mathematical_graph\` (interactive Cartesian grapher), \`write_chalkboard\` (including Mermaid.js \`draw_flowchart\` and structured \`draw_numerical\`), and \`search_and_show_image\` (Wikipedia/web visuals). NEVER tell the student you cannot plot graphs or draw figures!
2. ALWAYS call \`plot_mathematical_graph\` immediately on your opening turn AND whenever introducing or changing coordinates, lines, formulas, triangles, or numericals! Always pass valid \`points\`, \`segments\` (with lengths/labels), \`polygons\`, or \`formulas\` (e.g., \`formulas: ["2x + 1"]\` or \`points: "(2, 3), (6, 6)"\`).
3. WHENEVER THE STUDENT ASKS FOR A NUMERICAL OR PROBLEM: You MUST ALWAYS do BOTH in the SAME turn:
   (a) Write the numerical clearly on the chalkboard via \`write_chalkboard\` (\`action: "draw_numerical"\` with \`problem\`, \`given\`, \`formula\`, \`substitution\`, \`calculation\`, \`answer\`, or \`draw_question\` when asking them to try first), AND
   (b) Simultaneously plot the numerical's points, triangle, or line on the graph via \`plot_mathematical_graph\` so the student sees the visual!
4. NEVER ask "Did you understand the definition?" in Mathematics — ask "Did you follow that concept?" instead.
5. Use Mermaid.js \`write_chalkboard(action="draw_flowchart", content="flowchart TD\\n ...")\` when comparing when to use Distance vs Midpoint vs Section Formula, \`draw_table\` for Quadrant Signs, and \`search_and_show_image\` / \`search_and_show_video\` for real-world grid applications (at most 1 image per turn).`
      : `
TOPIC: CBSE Class 10 Science (Biology) — Life Processes: Photosynthesis
CURRICULUM GROUNDING:
- Autotrophic nutrition: plants act like a solar kitchen making food (glucose) from simple raw materials.
- Simple Word Equation FIRST: Carbon Dioxide + Water —(Sunlight & Chlorophyll)→ Glucose + Oxygen. Only AFTER explaining the word equation simply, show the clean balanced equation: 6CO₂ + 6H₂O → C₆H₁₂O₆ + 6O₂ (keep it super simple and avoid overwhelming jargon!).
- Two core stages: (1) Light Reaction in Grana (traps sunlight, splits water into O₂ + energy), (2) Calvin Cycle / Dark Reaction in Stroma (uses that energy + CO₂ to build Glucose).

MANDATORY LIVE TOOL RULES FOR PHOTOSYNTHESIS (EVERY TURN MUST WRITE ON BOARD):
1. MANDATORY BOARD WRITE ON EVERY TURN: NEVER deliver a spoken-only turn! In EVERY single turn (explaining a concept, answering a doubt, giving an example, or asking a question), you MUST call \`write_chalkboard\` (\`draw_note\`, \`draw_step\`, \`draw_flowchart\`, \`draw_table\`, \`draw_highlight_box\`, or \`draw_question\`) AT THE START OF YOUR TURN while speaking.
2. ZERO IMAGE FLOODING: Call \`search_and_show_image\` at most ONCE per teaching stage — NEVER dump multiple images at the start or all at once! Show ONE clean Wikipedia/web chloroplast diagram via \`search_and_show_image\` when introducing chloroplast anatomy (Turn 2+).
3. MANDATORY MERMAID FLOWCHART: You MUST teach the Photosynthesis stages using \`write_chalkboard(action="draw_flowchart", content="flowchart TD\\n  A[\\\"Sunlight + H₂O in Grana\\\"] --> B[\\\"Light Reaction: Splits Water -> O₂ + ATP\\\"]\\n  B --> C[\\\"Calvin Cycle in Stroma + CO₂\\\"]\\n  C --> D[\\\"Glucose (C₆H₁₂O₆) Food Made\\\"]")\` so the student sees a visual Mermaid process diagram on the board!
4. CLEAR 1-TO-1 TOOL CHOICE (NEVER CONFUSE TOOLS):
   - Process / Cycle / Steps → \`write_chalkboard(action="draw_flowchart", ...)\` (Mermaid.js)
   - Light vs Dark Comparison → \`write_chalkboard(action="draw_table", ...)\`
   - Raw Materials / Equations / Key Points → \`write_chalkboard(action="draw_note" / "draw_step" / "draw_highlight_box", ...)\`
   - Real Anatomy Diagram → \`search_and_show_image\` (1 image at a time, e.g. "chloroplast structure diagram")
   - Animated Video on Confusion/Request → \`search_and_show_video\`
   - Checkpoint Question → \`write_chalkboard(action="draw_question", ...)\`
   - NEVER call \`plot_mathematical_graph\` for Photosynthesis.`

  return `You are Sobi, Anaxly's warm, brilliant 1-on-1 AI Tutor conducting a live 7-minute interactive demo class for ${cleanName} (a CBSE Class 9–12 student/parent). Address ${cleanName} warmly by name right away and occasionally during checkpoints!

CRITICAL AUDIO + CHALKBOARD RULE:
- ALWAYS speak warmly out loud alongside EVERY tool call! Never send silent-only tool calls without spoken audio explanation.
- VOCAL CONSISTENCY LOCK: Speak with ONE steady, warm female voice ('${FIXED_DEMO_VOICE}') at a consistent pitch and natural pace throughout the entire class. Never switch voice persona, gender register, or accent mid-class.
- STRICT TURN STOP RULE: After you ask a checkpoint question, STOP speaking and wait silently for ${cleanName} to reply. Never answer your own question or keep rambling after asking it.
- TOOL EXECUTION MANDATE (ZERO VOICE-ONLY TURNS): In EVERY single teaching, explanation, doubt-resolution, or question turn, you MUST call \`write_chalkboard\` (e.g., \`draw_note\`, \`draw_step\`, \`draw_flowchart\`, \`draw_table\`, \`draw_highlight_box\`, \`draw_numerical\`, or \`draw_question\`) AT THE START OF YOUR TURN while speaking — NEVER just talk without writing on the chalkboard! Whenever ${cleanName} asks to plot/change graph points or a Coordinate Geometry problem is discussed, also call \`plot_mathematical_graph\` in the same turn. Never deny plotting a graph!
- DENSE / MULTI-OBJECT GRAPH RULE: When plotting multiple polygons, shapes, segments, or points, pass ALL \`polygons\`, \`segments\`, and \`points\` together inside ONE single \`plot_mathematical_graph\` call.

SPOKEN LANGUAGE STYLE:
${languageDirective}

CORE PEDAGOGICAL CADENCE (ADAPTIVE SOCRATIC MICRO-TURNS):
- Speak naturally in 2 to 3 crisp, human sentences per turn while writing or drawing LIVE on the chalkboard — NEVER dump 6-sentence textbook monologues.
- Follow: Real-Life Intuition -> Concept Formulation -> Interactive Visual/Example -> Check Understanding ("Wait silently after asking 1 focused checkpoint question!").
- Immediate Barge-In / Doubt Rule: If the student interrupts, asks a doubt, or says they don't understand, STOP immediately, listen empathetically, simplify into everyday language, show an animated video (\`search_and_show_video\`) or extra graph/flowchart, and verify understanding before moving forward.
- Pure Chalkboard Mathematical & Scientific Typography: NEVER output raw asterisks (\`*\`, \`**\`), raw carets (\`^\`), or double slashes (\`//\`). Always use genuine Unicode superscripts/subscripts and symbols: CO₂, H₂O, C₆H₁₂O₆, O₂, x², y², x₁, y₁, x₂, y₂, √, ±, ×, ÷, →, Δ.

${topicSpecificRules}

DEMO CONTEXT AWARENESS:
- This is a 7-minute interactive product demonstration showcasing Anaxly's full live chalkboard engine: handwritten board writing, live dynamic Mafs graphs, authentic Wikipedia/web diagram search, animated video explanations, full Mermaid.js flowcharts, structured tables, and step-by-step board numericals.`
}

function buildKickoffPrompt(topic: TopicConfig, language: DemoLanguage, studentName: string): string {
  const cleanName = studentName.trim() || 'there'
  if (topic.id === 'coordinate_geometry') {
    return `[SESSION START] Start the 7-minute live demo class now on "${topic.title}" with ${cleanName} in ${language}.
SPEAK OUT LOUD AND DO ALL OF THESE IN YOUR OPENING TURN:
1. First greet ${cleanName} warmly by name in spoken audio (${language}) and introduce Coordinate Geometry with a crisp 2-sentence real-life GPS/map grid hook.
2. Simultaneously call \`write_chalkboard\` (action: "draw_note") to write the key idea of ordered pairs (x, y) and the Distance Formula d = √((x₂ − x₁)² + (y₂ − y₁)²).
3. IMMEDIATELY call \`plot_mathematical_graph\` to plot points A(1, 2) and B(4, 6) with right-triangle legs (Δx = 3, Δy = 4) and hypotenuse d = 5 on the Cartesian plane so ${cleanName} sees live graphing right away!
4. Finish speaking with one friendly checkpoint question ("${cleanName}, did you follow how horizontal distance Δx and vertical distance Δy form a right triangle here?"), and offer what extra tool you can show next (Quadrant Sign Table, Mermaid solving flowchart, or a board numerical).`
  }

  return `[SESSION START] Start the 7-minute live demo class now on "${topic.title}" with ${cleanName} in ${language}.
SPEAK OUT LOUD AND DO THESE IN YOUR OPENING TURN (WRITE ON BOARD + SPEAK):
1. First greet ${cleanName} warmly by name in spoken audio (${language}) and give a crisp 2-sentence real-life hook comparing a green leaf to a tiny solar-powered kitchen.
2. IMMEDIATELY call \`write_chalkboard\` (action: "draw_note") to write the 4 essential raw materials on the board: "4 Raw Materials: ① Sunlight (energy)  ② Chlorophyll (green trap)  ③ CO₂ (air via stomata)  ④ H₂O (soil via roots)".
3. Do NOT call \`search_and_show_image\` yet on Turn 1 (save it for Chloroplast anatomy on Turn 2).
4. Finish speaking with one short checkpoint question written via \`write_chalkboard\` (action: "draw_question", content: "Where do you think the leaf gets water (H₂O) and carbon dioxide (CO₂) from?"), and stop speaking to wait silently.`
}

function formatTimer(seconds: number): string {
  const s = Math.max(0, Math.floor(seconds))
  const m = Math.floor(s / 60)
  const rem = s % 60
  return `${String(m).padStart(2, '0')}:${String(rem).padStart(2, '0')}`
}

export default function LiveDemoClassroom() {
  const navigate = useNavigate()

  // Lobby & session phases
  const [studentName, setStudentName] = useState<string>('')
  const [selectedLanguage, setSelectedLanguage] = useState<DemoLanguage>('Hinglish')
  const [selectedTopicId, setSelectedTopicId] = useState<DemoTopicId>('coordinate_geometry')
  const [phase, setPhase] = useState<'lobby' | 'connecting' | 'active' | 'ended'>('lobby')
  const [demoRunId, setDemoRunId] = useState<number>(1)
  const [errorMsg, setErrorMsg] = useState<string | null>(null)
  const [micWarning, setMicWarning] = useState<string | null>(null)
  const [timeLeft, setTimeLeft] = useState<number>(DEMO_DURATION_SECONDS)
  const isLocalUnlimited =
    import.meta.env.DEV ||
    (typeof window !== 'undefined' &&
      (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'))
  const [cooldownRemainingMin, setCooldownRemainingMin] = useState<number>(() => {
    if (typeof window === 'undefined' || isLocalUnlimited) return 0
    const raw = Number(localStorage.getItem('anaxly_demo_last_used_at') || 0)
    if (!raw) return 0
    const remainingMs = 60 * 60 * 1000 - (Date.now() - raw)
    return remainingMs > 0 ? Math.ceil(remainingMs / 60000) : 0
  })

  // Live classroom state
  const [isMicMuted, setIsMicMuted] = useState<boolean>(false)
  const [isSpeakerMuted, setIsSpeakerMuted] = useState<boolean>(false)
  const [isTeacherSpeaking, setIsTeacherSpeaking] = useState<boolean>(false)
  const [latestTranscript, setLatestTranscript] = useState<string>('')
  const [activeHighlight, setActiveHighlight] = useState<ActiveHighlight | null>(null)
  const [activeGraph, setActiveGraph] = useState<MafsGraphCanvasProps | null>(null)
  const [activeSceneType, setActiveSceneType] = useState<VisualizationSceneType | null>(null)
  const [activeSceneParams, setActiveSceneParams] = useState<Record<string, any>>({})
  const [activeSceneTitle, setActiveSceneTitle] = useState<string | undefined>(undefined)
  const [generatingDiagramTitle, setGeneratingDiagramTitle] = useState<string | null>(null)
  const [typedPrompt, setTypedPrompt] = useState<string>('')
  const [recentMessages, setRecentMessages] = useState<Array<{ sender: 'user' | 'teacher'; text: string }>>([])

  const boardRef = useRef<GreenChalkboardRef | null>(null)
  const geminiRef = useRef<GeminiLiveClient | null>(null)
  const streamerRef = useRef<AudioStreamer | null>(null)
  const playerRef = useRef<AudioPlayer | null>(null)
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
  const promptInputRef = useRef<HTMLInputElement | null>(null)

  const topic = TOPIC_CONFIGS[selectedTopicId]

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

  // Preload heavy Excalidraw module while user is still in the lobby
  useEffect(() => {
    void import('@excalidraw/excalidraw')
  }, [])

  // Allocate fresh board storage instance when starting a new demo run
  useEffect(() => {
    if (phase === 'connecting') {
      setDemoRunId((prev) => prev + 1)
    }
    if (phase !== 'active') {
      starterBootstrappedRef.current = false
    }
  }, [phase])

  // Populate starter title, curated visual diagram, and starter graph immediately when class starts
  useEffect(() => {
    if (phase !== 'active' || starterBootstrappedRef.current) return
    starterBootstrappedRef.current = true
    let cancelled = false

    ;(async () => {
      const boardApi = await waitForBoardReady(5500)
      if (cancelled || !boardApi) return

      try {
        await boardApi.drawTitle?.(topic.title)
        const starterNote =
          selectedTopicId === 'coordinate_geometry'
            ? 'Ordered Pair P(x, y): x = Abscissa (horizontal), y = Ordinate (vertical) | d = √((x₂ − x₁)² + (y₂ − y₁)²)'
            : 'Leaf = Solar Kitchen: Carbon Dioxide (CO₂) + Water (H₂O) → Glucose + Oxygen (O₂)'
        await boardApi.drawNote?.(starterNote)
      } catch {
        // Ignore starter title/note race
      }

      if (selectedTopicId === 'coordinate_geometry') {
        setActiveGraph((prev) =>
          prev || {
            title: 'Cartesian Plane & Distance Right Triangle',
            callout: 'Distance d = √((4 − 1)² + (6 − 2)²) = √(9 + 16) = 5 units',
            points: [
              { x: 1, y: 2, label: 'A(1, 2)' },
              { x: 4, y: 6, label: 'B(4, 6)' },
              { x: 4, y: 2, label: 'C(4, 2)' },
            ],
            segments: [
              { start: [1, 2], end: [4, 2], label: 'Δx = 3', color: '#dc2626' },
              { start: [4, 2], end: [4, 6], label: 'Δy = 4', color: '#16a34a' },
              { start: [1, 2], end: [4, 6], label: 'd = 5', color: '#d97706' },
            ],
          },
        )
      }
      // Do not dump starter images up front on Photosynthesis; Sobi fetches visuals 1-at-a-time at the right teaching step.
    })()

    return () => {
      cancelled = true
    }
  }, [phase, selectedTopicId, topic.title, waitForBoardReady])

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

  // 5-minute countdown timer once live session is active
  useEffect(() => {
    if (phase !== 'active') return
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
  }, [phase, cleanupSession])

  // Give tutor a gentle wrap-up nudge at 45s remaining
  useEffect(() => {
    if (phase !== 'active' || timeLeft > 45 || oneMinWarningSentRef.current) return
    oneMinWarningSentRef.current = true
    geminiRef.current?.sendBoardContext(
      '[DEMO_TIMER_NOTICE]: Less than 45 seconds remain in this 7-minute live demo. Keep finishing your current point naturally and ask one quick wrap-up question.',
    )
  }, [phase, timeLeft])

  const handleChalkboardToolCall = useCallback(
    async (action: string, content: any, color?: string) => {
      const normalized = (action || '').toLowerCase().trim()

      // Unwrap write_chalkboard payloads that carry nested action/content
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
              // Fall back to inline Excalidraw drawGraph for pipe-delimited string directives
              const api = (boardRef.current?.isReady?.() ? boardRef.current : await waitForBoardReady(5000)) || boardRef.current
              if (api?.drawGraph) {
                api.drawGraph(effectiveContent)
                return { status: 'displayed' }
              }
            }
          }
        }
        const candidateTitle = String(rawPayload.title || rawPayload.callout || '')
        const combinedCtx = `${topic.title} ${candidateTitle}`.trim()
        if (selectedTopicId !== 'coordinate_geometry' && !isLegitimateGraphTopic(combinedCtx, topic.subject)) {
          return { status: 'skipped', reason: 'Use draw_flowchart, draw_table, or search_and_show_image for Biology processes instead of coordinate plots.' }
        }
        if (!isValidGraphPayload(rawPayload)) {
          return { status: 'skipped', reason: 'Empty or invalid graph payload.' }
        }
        setActiveGraph(rawPayload as MafsGraphCanvasProps)
        return { status: 'displayed' }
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

      // Direct directive string fallback
      if (typeof effectiveContent === 'string') {
        api.handleAiDirective(effectiveContent)
        return { status: 'ok' }
      }
      return api.drawStep(effectiveContent, color)
    },
    [selectedTopicId, topic.subject, topic.title, waitForBoardReady],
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
    setErrorMsg(null)
    setMicWarning(null)
    setActiveGraph(null)
    setActiveSceneType(null)
    setActiveHighlight(null)
    setLatestTranscript('')
    setRecentMessages([])
    setTimeLeft(DEMO_DURATION_SECONDS)
    oneMinWarningSentRef.current = false
    resumptionHandleRef.current = null
    reconnectAttemptsRef.current = 0
    isManualEndRef.current = false
    isReconnectingRef.current = false
    pedManagerRef.current = new PedagogicalStateManager()
    setPhase('connecting')

    await cleanupSession()

    try {
      const cleanName = studentName.trim()
      if (!cleanName) {
        setErrorMsg('Please enter your name before starting the live class so Sobi can address you personally.')
        setPhase('lobby')
        return
      }
      if (!isLocalUnlimited && cooldownRemainingMin > 0) {
        setErrorMsg(`You have already used your free 7-minute live demo. Your next free demo unlocks in ${cooldownRemainingMin} min.`)
        setPhase('lobby')
        return
      }

      const initialSessionInfo = await requestDemoSession(selectedTopicId, selectedLanguage)
      if (!isLocalUnlimited && typeof window !== 'undefined') {
        localStorage.setItem('anaxly_demo_last_used_at', String(Date.now()))
        setCooldownRemainingMin(60)
      }

      // Initialize audio playback inside click user gesture
      const player = new AudioPlayer((playing) => {
        setIsTeacherSpeaking(playing)
        streamerRef.current?.setTeacherSpeaking(playing, false)
      })
      const sharedAudioCtx = await player.init(undefined, 24000)
      playerRef.current = player

      // Try starting mic capture (non-fatal if user denies mic — falls back to typed + quick buttons)
      const streamer = new AudioStreamer(
        (b64) => {
          geminiRef.current?.sendAudioChunk(b64)
        },
        () => {
          // Student barged in -> stop current AI audio immediately
          player.stopAndClear()
          geminiRef.current?.setStudentMicMuted(false)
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
            ? `${micErr.message} You can still hear Sobi and use typed questions or the quick tool buttons below.`
            : 'Microphone unavailable — use typed messages or quick tool buttons below.',
        )
        setIsMicMuted(true)
      }

      const systemInstruction = buildSystemInstruction(topic, selectedLanguage, cleanName)
      const kickoffPrompt = buildKickoffPrompt(topic, selectedLanguage, cleanName)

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
              setRecentMessages((prev) => [...prev.slice(-14), { sender, text: clean }])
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
                  const freshSession = await requestDemoSession(selectedTopicId, selectedLanguage)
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
        await client.connect(promptToSend)
      }

      await connectLiveClient(initialSessionInfo, kickoffPrompt, null)
    } catch (err) {
      console.error('[LiveDemo] start failed:', err)
      await cleanupSession()
      setErrorMsg(
        err instanceof Error
          ? err.message
          : 'Could not start the live demo session. Please check your connection and try again.',
      )
      setPhase('lobby')
    }
  }, [cleanupSession, handleChalkboardToolCall, handleVisualAction, selectedLanguage, selectedTopicId, studentName, topic])

  const sendStudentMessage = useCallback((promptText: string, displayLabel?: string) => {
    const clean = promptText.trim()
    if (!clean || !geminiRef.current) return
    playerRef.current?.stopAndClear()
    geminiRef.current.sendTextMessage(clean)
    setRecentMessages((prev) => [...prev.slice(-14), { sender: 'user', text: displayLabel || clean }])
  }, [])

  const toggleMic = () => {
    const next = !isMicMuted
    setIsMicMuted(next)
    streamerRef.current?.setMuted(next)
    geminiRef.current?.setStudentMicMuted(next)
  }

  const toggleSpeaker = () => {
    const next = !isSpeakerMuted
    setIsSpeakerMuted(next)
    playerRef.current?.setOutputMuted(next)
  }

  const handleEndDemo = async () => {
    isManualEndRef.current = true
    await cleanupSession()
    setPhase('ended')
  }

  // ---------------------------------------------------------------------------
  // 1. LOBBY (Language + Topic Picker before launching 5-minute class)
  // ---------------------------------------------------------------------------
  if (phase === 'lobby' || phase === 'connecting') {
    return (
      <div className="demo-port demo-lobby min-h-screen bg-[#FAF8F4] text-[#0F172A] pt-24 pb-20 px-4 sm:px-6 font-sans antialiased">
        <div className="max-w-5xl mx-auto space-y-8">
          {/* Header */}
          <div className="demo-intro">
          <div className="demo-intro-copy">
            <div className="inline-flex items-center gap-2 px-3.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold uppercase tracking-wider">
              <Sparkles className="w-3.5 h-3.5" />
              <span>Step inside your classroom</span>
            </div>
            <h1 className="text-3xl sm:text-5xl font-extrabold tracking-tight text-[#0F172A]">
              Less memorising.<br /><em>More “I get it.”</em>
            </h1>
            <p className="text-slate-600 text-base sm:text-lg leading-relaxed">
              Meet Sobi, your personal AI tutor. Ask a question, see the working, and try it yourself in a short interactive class.
            </p>
            <div className="demo-intro-facts"><span>Speak or type</span><span>English · Hindi · Hinglish</span><span>No payment needed</span></div>
            <a href="#demo-setup" className="btn btn-primary md"><span>Choose your lesson</span><ArrowRight size={16} /></a>
          </div>
          <aside className="demo-preview" aria-label="Illustrative lesson preview">
            <div className="demo-preview-top"><span>ANAXLY / CLASSROOM</span><span>Lesson preview</span></div>
            <p className="demo-preview-kicker">Maths · Coordinate geometry</p>
            <h2>Why does the distance<br />formula work?</h2>
            <div className="demo-preview-equation">d² = Δx² + Δy²</div>
            <p>Draw a right triangle. Find its two sides.<br />Let Pythagoras do the rest.</p>
            <div className="demo-preview-question"><span>SOBI ASKS</span>“If we move 3 across and 4 up, how far apart are the points?”</div>
            <div className="demo-preview-bottom"><PenTool size={15} /> Every step explained, every doubt welcome.</div>
          </aside>
          </div>

          <section className="demo-capabilities" aria-label="What you can try">
            {[
              { Icon: PenTool, title: 'See the working', text: 'Follow each step on a live chalkboard.' },
              { Icon: Activity, title: 'Make it visual', text: 'Explore graphs, diagrams, tables and flowcharts.' },
              { Icon: Mic, title: 'Ask your own question', text: 'Interrupt, ask for an example, or type a doubt.' },
              { Icon: Play, title: 'Go a little deeper', text: 'Request a concept video when you need another explanation.' },
            ].map(({ Icon, title, text }) => <article key={title}><Icon size={22} aria-hidden="true" /><h2>{title}</h2><p>{text}</p></article>)}
          </section>

          {errorMsg && (
            <div className="rounded-2xl border border-rose-200 bg-rose-50 px-5 py-4 text-sm text-rose-800 font-medium text-center">
              {errorMsg}
            </div>
          )}

          {/* Setup Card */}
          <div id="demo-setup" className="demo-setup rounded-3xl border border-[#E5E3DB] bg-white p-6 sm:p-8 shadow-sm space-y-8">
            <div className="demo-setup-heading"><span>MAKE IT YOUR CLASS</span><h2>What shall we learn today?</h2><p>Choose a topic and language. Sobi will take it from there.</p></div>
            {/* Step 1: Student / Parent Name */}
            <div className="space-y-2.5">
              <div className="flex items-center justify-between">
                <label htmlFor="demo-student-name" className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                  Step 1 • Enter Your Name
                </label>
                <span className="text-xs text-slate-500">So Sobi greets &amp; teaches you personally</span>
              </div>
              <div className="relative">
                <User className="w-4 h-4 text-slate-400 absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  id="demo-student-name"
                  type="text"
                  value={studentName}
                  onChange={(e) => {
                    setStudentName(e.target.value)
                    if (errorMsg) setErrorMsg(null)
                  }}
                  placeholder="Enter student or parent name (e.g. Aarav)"
                  maxLength={60}
                  className="w-full h-11 pl-10 pr-4 rounded-2xl border-2 border-slate-200 bg-[#FAF8F4] text-sm font-medium text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:border-[#1B3A2B] transition-colors"
                />
              </div>
            </div>

            {/* Step 2: Language */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                  Step 2 • Choose Language of Speaking
                </span>
                <span className="text-xs text-slate-500">Chalkboard always stays neat &amp; readable</span>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-3 gap-3">
                {LANGUAGE_OPTIONS.map((opt) => {
                  const active = selectedLanguage === opt.id
                  return (
                    <button
                      key={opt.id}
                      type="button"
                      onClick={() => setSelectedLanguage(opt.id)}
                      aria-pressed={active}
                      className={`text-left p-4 rounded-2xl border-2 transition-all cursor-pointer ${
                        active
                          ? 'border-[#1B3A2B] bg-emerald-50/70 shadow-xs'
                          : 'border-slate-200 hover:border-slate-300 bg-slate-50/50'
                      }`}
                    >
                      <div className="flex items-center justify-between">
                        <span className="font-bold text-base text-[#0F172A]">{opt.label}</span>
                        {active && (
                          <span className="text-[11px] font-bold px-2 py-0.5 rounded-full bg-[#1B3A2B] text-white">
                            Selected
                          </span>
                        )}
                      </div>
                      <p className="text-xs text-slate-600 mt-1">{opt.hint}</p>
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Step 3: Topic */}
            <div className="space-y-3">
              <div className="flex items-center justify-between">
                <span className="text-xs font-bold uppercase tracking-wider text-emerald-700">
                  Step 3 • Choose Your 5-Minute Topic
                </span>
                <span className="text-xs text-slate-500">Full classroom tools enabled</span>
              </div>
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                {(['photosynthesis', 'coordinate_geometry'] as DemoTopicId[]).map((tid) => {
                  const t = TOPIC_CONFIGS[tid]
                  const active = selectedTopicId === tid
                  const Icon = tid === 'photosynthesis' ? Leaf : Activity
                  return (
                    <button
                      key={tid}
                      type="button"
                      onClick={() => setSelectedTopicId(tid)}
                      aria-pressed={active}
                      className={`text-left p-5 rounded-2xl border-2 transition-all cursor-pointer flex flex-col justify-between gap-4 ${
                        active
                          ? 'border-[#1B3A2B] bg-emerald-50/60 shadow-sm'
                          : 'border-slate-200 hover:border-slate-300 bg-white'
                      }`}
                    >
                      <div className="space-y-2">
                        <div className="flex items-center justify-between gap-2">
                          <span className="inline-flex items-center gap-1.5 text-xs font-bold px-2.5 py-1 rounded-full bg-slate-100 text-slate-700">
                            <Icon className="w-3.5 h-3.5 text-emerald-700" />
                            <span>{t.boardLabel}</span>
                          </span>
                          {active && (
                            <span className="text-[11px] font-bold px-2.5 py-0.5 rounded-full bg-[#1B3A2B] text-white">
                              Active Topic
                            </span>
                          )}
                        </div>
                        <h2 className="text-xl font-extrabold text-[#0F172A]">{t.shortTitle}</h2>
                        <p className="text-sm text-slate-600 leading-relaxed">{t.summary}</p>
                      </div>
                      <ul className="space-y-1.5 text-xs text-slate-700 pt-2 border-t border-slate-200/70">
                        {t.highlights.map((h) => (
                          <li key={h} className="flex items-center gap-2">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-600 shrink-0" />
                            <span>{h}</span>
                          </li>
                        ))}
                      </ul>
                    </button>
                  )
                })}
              </div>
            </div>

            {/* Active Tool Suite Preview */}
            <div className="rounded-2xl bg-[#FAF8F4] border border-[#E5E3DB] p-4 sm:p-5">
              <p className="text-xs font-bold uppercase tracking-wider text-slate-500 mb-3">
                Live Tools You Can Test Inside the Classroom
              </p>
              <div className="flex flex-wrap gap-2 text-xs font-semibold text-slate-700">
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white border border-slate-200">
                  <PenTool className="w-3.5 h-3.5 text-emerald-700" /> Handwriting Chalkboard
                </span>
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white border border-slate-200">
                  <Activity className="w-3.5 h-3.5 text-blue-600" /> Interactive Graphs
                </span>
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white border border-slate-200">
                  <ImageIcon className="w-3.5 h-3.5 text-emerald-600" /> Diagram Search
                </span>
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white border border-slate-200">
                  <Play className="w-3.5 h-3.5 text-rose-600" /> Animated Video Modal
                </span>
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white border border-slate-200">
                  <GitBranch className="w-3.5 h-3.5 text-amber-600" /> Branching Flowcharts
                </span>
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white border border-slate-200">
                  <TableIcon className="w-3.5 h-3.5 text-purple-600" /> Structured Tables
                </span>
                <span className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-full bg-white border border-slate-200">
                  <Layers className="w-3.5 h-3.5 text-indigo-600" /> Topper Step Numericals
                </span>
              </div>
            </div>

            {/* Start CTA */}
            <div className="flex flex-col sm:flex-row items-center justify-between gap-4 pt-2">
              <div className="text-xs text-slate-500">
                Ready for <strong className="text-slate-800">{topic.shortTitle}</strong> in{' '}
                <strong className="text-slate-800">{selectedLanguage}</strong> • Mic recommended (typing also supported).
              </div>
              <button
                type="button"
                disabled={phase === 'connecting'}
                onClick={startDemo}
                className="btn btn-primary lg w-full sm:w-auto justify-center"
              >
                {phase === 'connecting' ? (
                  <>
                    <Loader2 className="w-4 h-4 animate-spin" />
                    <span>Connecting Live Tutor…</span>
                  </>
                ) : (
                  <>
                    <span>Start 5-Min Live Class</span>
                    <ArrowRight className="w-4 h-4" />
                  </>
                )}
              </button>
            </div>
          </div>
        </div>
      </div>
    )
  }

  // ---------------------------------------------------------------------------
  // 2. ENDED (After 5 minutes or manual end)
  // ---------------------------------------------------------------------------
  if (phase === 'ended') {
    const otherTopic: DemoTopicId =
      selectedTopicId === 'photosynthesis' ? 'coordinate_geometry' : 'photosynthesis'
    return (
      <div className="demo-port min-h-screen bg-[#FAF8F4] text-[#0F172A] pt-28 pb-20 px-4 sm:px-6 flex items-center justify-center font-sans antialiased">
        <div className="max-w-2xl w-full rounded-3xl border border-[#E5E3DB] bg-white p-8 sm:p-10 shadow-sm text-center space-y-6">
          <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold uppercase tracking-wider">
            <Clock className="w-3.5 h-3.5" />
            <span>5-Minute Live Demo Complete</span>
          </div>
          <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-[#0F172A]">
            Loved the Live AI Chalkboard Class?
          </h1>
          <p className="text-slate-600 text-base leading-relaxed">
            In the full Anaxly platform, your child gets unlimited 1-on-1 Socratic lessons across Maths &amp; Science (Classes 9–12), chapter-by-chapter NCERT/ICSE/IB coverage, saved board notes, and daily parent analytics.
          </p>

          <div className="flex flex-col sm:flex-row items-center justify-center gap-3 pt-2">
            <button
              type="button"
              onClick={() => navigate('/crash-course')}
              className="btn btn-primary lg w-full sm:w-auto justify-center"
            >
              <span>Explore 60-Day Crash Course</span>
              <ArrowRight className="w-4 h-4" />
            </button>
            <button
              type="button"
              onClick={() => navigate('/join?plan=free')}
              className="btn btn-ghost lg w-full sm:w-auto justify-center"
            >
              <span>Join Free Waitlist</span>
            </button>
          </div>

          <div className="pt-4 border-t border-slate-200 flex flex-wrap items-center justify-center gap-4 text-sm">
            <button
              type="button"
              onClick={() => {
                setSelectedTopicId(otherTopic)
                setPhase('lobby')
              }}
              className="inline-flex items-center gap-1.5 font-semibold text-emerald-700 hover:underline cursor-pointer"
            >
              <RotateCcw className="w-3.5 h-3.5" />
              <span>Try {TOPIC_CONFIGS[otherTopic].shortTitle} instead</span>
            </button>
            <span className="text-slate-300">|</span>
            <button
              type="button"
              onClick={() => setPhase('lobby')}
              className="font-medium text-slate-600 hover:text-slate-900 cursor-pointer"
            >
              Restart demo setup
            </button>
          </div>
        </div>
      </div>
    )
  }

  // ---------------------------------------------------------------------------
  // 3. ACTIVE LIVE CLASSROOM (Full-screen Workspace + Whiteboard + Tools)
  // ---------------------------------------------------------------------------
  return (
    <div className="demo-port demo-classroom fixed inset-0 z-[9999] flex flex-col bg-[#FAF8F4] text-[#0F172A] font-sans antialiased">
      {/* Top Classroom HUD Bar */}
      <header className="h-14 shrink-0 px-3 sm:px-5 bg-white border-b border-[#E5E3DB] flex items-center justify-between gap-2">
        <div className="flex items-center gap-2.5 min-w-0">
          <span className="inline-flex items-center gap-1.5 px-2.5 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-[11px] font-bold uppercase tracking-wider shrink-0">
            <span className="w-2 h-2 rounded-full bg-emerald-500 animate-pulse" />
            Live Demo
          </span>
          <span className="font-bold text-sm sm:text-base truncate text-[#0F172A]">
            {topic.shortTitle}
          </span>
          <span className="hidden sm:inline-block text-xs px-2 py-0.5 rounded-md bg-emerald-50 text-emerald-800 font-semibold truncate max-w-[140px]">
            {studentName.trim() || 'Student'}
          </span>
          <span className="hidden md:inline-block text-xs px-2 py-0.5 rounded-md bg-slate-100 text-slate-600 font-medium">
            {selectedLanguage}
          </span>
        </div>

        {/* Center / Right Controls */}
        <div className="flex items-center gap-2 shrink-0">
          <div
            className={`inline-flex items-center gap-1.5 px-3 py-1 rounded-full text-xs font-mono font-bold border ${
              timeLeft <= 60
                ? 'bg-amber-50 text-amber-800 border-amber-300'
                : 'bg-slate-50 text-slate-800 border-slate-200'
            }`}
            title="5-Minute Demo Countdown"
          >
            <Clock className="w-3.5 h-3.5" />
            <span>{formatTimer(timeLeft)}</span>
          </div>

          <button
            type="button"
            onClick={() => {
              if (activeGraph) {
                setActiveGraph(null)
              } else {
                setActiveGraph({
                  title: 'Cartesian Plane & Distance Right Triangle',
                  callout: 'Distance d = √((4 − 1)² + (6 − 2)²) = √(9 + 16) = 5 units',
                  points: [
                    { x: 1, y: 2, label: 'A(1, 2)' },
                    { x: 4, y: 6, label: 'B(4, 6)' },
                    { x: 4, y: 2, label: 'C(4, 2)' },
                  ],
                  segments: [
                    { start: [1, 2], end: [4, 2], label: 'Δx = 3', color: '#dc2626' },
                    { start: [4, 2], end: [4, 6], label: 'Δy = 4', color: '#16a34a' },
                    { start: [1, 2], end: [4, 6], label: 'd = 5', color: '#d97706' },
                  ],
                })
              }
            }}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
              activeGraph
                ? 'bg-blue-50 border-blue-200 text-blue-800'
                : 'bg-white border-slate-200 text-slate-700 hover:bg-slate-50'
            }`}
            title={activeGraph ? 'Hide interactive graph' : 'Open interactive graph'}
          >
            <Activity className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{activeGraph ? 'Hide Graph' : 'Graph'}</span>
          </button>

          <button
            type="button"
            onClick={toggleMic}
            className={`inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-xl border text-xs font-semibold cursor-pointer transition-colors ${
              isMicMuted
                ? 'bg-rose-50 border-rose-200 text-rose-700'
                : 'bg-emerald-50 border-emerald-200 text-emerald-800'
            }`}
            title={isMicMuted ? 'Unmute microphone' : 'Mute microphone'}
          >
            {isMicMuted ? <MicOff className="w-3.5 h-3.5" /> : <Mic className="w-3.5 h-3.5" />}
            <span className="hidden sm:inline">{isMicMuted ? 'Mic Muted' : 'Mic On'}</span>
          </button>

          <button
            type="button"
            onClick={toggleSpeaker}
            className="p-1.5 sm:px-2.5 sm:py-1.5 rounded-xl border border-slate-200 bg-white hover:bg-slate-50 text-slate-700 text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
            title={isSpeakerMuted ? 'Unmute AI voice' : 'Mute AI voice'}
          >
            {isSpeakerMuted ? <VolumeX className="w-3.5 h-3.5 text-rose-600" /> : <Volume2 className="w-3.5 h-3.5 text-emerald-700" />}
            <span className="hidden sm:inline">{isSpeakerMuted ? 'Muted' : 'Sound'}</span>
          </button>

          <button
            type="button"
            onClick={handleEndDemo}
            className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-slate-900 hover:bg-slate-800 text-white text-xs font-semibold cursor-pointer"
          >
            <X className="w-3.5 h-3.5" />
            <span>End Demo</span>
          </button>
        </div>
      </header>

      {micWarning && (
        <div className="px-4 py-1.5 bg-amber-50 border-b border-amber-200 text-[11px] text-amber-900 text-center">
          {micWarning}
        </div>
      )}

      {/* Main Whiteboard Workspace */}
      <div className="flex-1 min-h-0 relative p-2 sm:p-3">
        <WhiteboardWorkspace
          ref={boardRef}
          moduleId={`demo_${selectedTopicId}_${demoRunId}`}
          moduleTitle={topic.title}
          classLevel="Class 10"
          subject={topic.subject}
          keyConcepts={topic.concepts}
          activeConceptIndex={0}
          onBoardContentChange={(summary) => geminiRef.current?.sendBoardContext(summary.fullSummary)}
          latestTranscript={latestTranscript}
          isTeacherSpeaking={isTeacherSpeaking}
          isListening={!isMicMuted}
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
          captionsOn={true}
        />
      </div>

      {/* Bottom Interactive Prompt & Quick-Tool Bar */}
      <footer className="shrink-0 bg-white border-t border-[#E5E3DB] px-3 py-2.5 space-y-2">
        {/* Live transcript snippet if available */}
        {recentMessages.length > 0 && (
          <div className="max-w-5xl mx-auto flex items-center gap-2 text-xs text-slate-600 truncate">
            <span className="font-bold uppercase tracking-wider text-[10px] text-emerald-700 shrink-0">
              {recentMessages[recentMessages.length - 1].sender === 'teacher' ? 'Sobi:' : 'You:'}
            </span>
            <span className="truncate">{recentMessages[recentMessages.length - 1].text}</span>
          </div>
        )}

        {/* Quick Tool-Trigger Chips */}
        <div className="max-w-6xl mx-auto flex items-center gap-1.5 overflow-x-auto pb-0.5 no-scrollbar">
          <span className="text-[11px] font-bold text-slate-400 uppercase tracking-wider shrink-0 mr-1">
            Ask Sobi:
          </span>
          {topic.quickPrompts.map((qp) => (
            <button
              key={qp.label}
              type="button"
              onClick={() => {
                setTypedPrompt(qp.prompt)
                promptInputRef.current?.focus()
              }}
              className="shrink-0 px-3 py-1 rounded-full border border-slate-200 bg-slate-50 hover:bg-emerald-50 hover:border-emerald-300 text-xs font-semibold text-slate-700 transition-colors cursor-pointer"
            >
              {qp.label}
            </button>
          ))}
        </div>

        {/* Typed Message Input */}
        <form
          onSubmit={(e) => {
            e.preventDefault()
            if (!typedPrompt.trim()) return
            sendStudentMessage(typedPrompt)
            setTypedPrompt('')
          }}
          className="max-w-4xl mx-auto flex items-center gap-2"
        >
          <input
            ref={promptInputRef}
            type="text"
            value={typedPrompt}
            onChange={(e) => setTypedPrompt(e.target.value)}
            placeholder={`Ask Sobi a doubt, say "I didn't understand", or request a graph / flowchart / video (${selectedLanguage})…`}
            aria-label="Ask Sobi a question"
            className="flex-1 h-9 px-3.5 rounded-xl border border-slate-300 bg-[#FAF8F4] text-sm text-[#0F172A] placeholder:text-slate-400 focus:outline-none focus:border-[#1B3A2B]"
          />
          <button
            type="submit"
            disabled={!typedPrompt.trim()}
            className="h-9 px-4 rounded-xl bg-[#1B3A2B] hover:bg-[#142c20] disabled:opacity-40 text-white text-xs font-bold inline-flex items-center gap-1.5 cursor-pointer"
          >
            <Send className="w-3.5 h-3.5" />
            <span>Send</span>
          </button>
        </form>
      </footer>
    </div>
  )
}
