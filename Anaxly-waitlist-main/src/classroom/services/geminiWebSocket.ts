import { GoogleGenAI, Type, Behavior, FunctionResponseScheduling, StartSensitivity, EndSensitivity } from '@google/genai';
import { cleanChalkboardTypography, extractBracketDirectives, stripBracketDirectives, stripSpeechControlArtifacts } from '../components/whiteboard/chalkboardTypography';
import { postDemoMedia } from '../../lib/demoMediaApi';
import { PedagogicalStateManager } from './pedagogicalStateManager';

export function cleanNumericalPayload(payload: any): any {
  if (typeof payload === 'string') {
    return cleanChalkboardTypography(payload);
  }
  if (payload && typeof payload === 'object' && !Array.isArray(payload)) {
    const out: Record<string, any> = { ...payload };
    const textKeys = [
      'problem', 'given', 'formula', 'substitution', 'calculation',
      'answer', 'finalAnswer', 'unit', 'rough', 'roughWork',
      'exerciseNumber', 'questionNumber', 'content', 'text',
    ];
    for (const k of textKeys) {
      if (typeof out[k] === 'string') {
        out[k] = cleanChalkboardTypography(out[k]);
      }
    }
    return out;
  }
  return payload;
}

export function extractEmbeddedFunctionArgs(rawText: string, fnName: string): string[] {
  if (!rawText || !fnName) return [];
  const results: string[] = [];
  const rx = new RegExp(`\\b${fnName}\\s*\\(`, 'gi');
  let m: RegExpExecArray | null;
  while ((m = rx.exec(rawText)) !== null) {
    const openIdx = m.index + m[0].length - 1;
    let depth = 1;
    let quote: '"' | "'" | null = null;
    let escaped = false;
    let i = openIdx + 1;
    for (; i < rawText.length && depth > 0; i++) {
      const ch = rawText[i];
      if (escaped) {
        escaped = false;
        continue;
      }
      if (ch === '\\') {
        escaped = true;
        continue;
      }
      if (quote) {
        if (ch === quote) quote = null;
        continue;
      }
      if (ch === '"' || ch === "'") {
        quote = ch;
      } else if (ch === '(') {
        depth++;
      } else if (ch === ')') {
        depth--;
      }
    }
    if (depth === 0) {
      results.push(rawText.slice(openIdx + 1, i - 1));
      rx.lastIndex = i;
    }
  }
  return results;
}

export function isSubstantiveUserSpeech(txt: string): boolean {
  // Room noise arrives as ASR control tokens (<no-speech>, {pause}, <noise>); never treat them as a student reply.
  const trimmed = stripSpeechControlArtifacts(txt || '').trim();
  if (!trimmed) return false;
  return /^[A-Da-d](?:[\.\!\?])?$/.test(trimmed) || /[a-zA-Z0-9\u0900-\u097F]{2,}|\d/.test(trimmed);
}

export function isWaitOrMoreTimeRequest(txt: string): boolean {
  const clean = (txt || '')
    .toLowerCase()
    .trim()
    .replace(/[.,!?:;()[\]{}]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return false;
  const waitPatterns = [
    /^(?:wait|hold\s*on|one\s*(?:minute|min|sec|second)|just\s*a\s*(?:minute|min|sec|second))$/i,
    /\b(?:give\s*me\s*(?:some\s*)?time|give\s*me\s*(?:a\s*)?(?:minute|min|sec|second|moment)|need\s*(?:some\s*)?time)\b/i,
    /\b(?:wait\s*a\s*(?:minute|min|sec|second)|hold\s*on|thoda\s*time\s*do|ek\s*minute|ruko|ruk\s*jao|thoda\s*wait\s*karo|sochne\s*do)\b/i,
    /\b(?:let\s*me\s*(?:think|calculate|try|solve|do|finish)|i\s*(?:am|'m)\s*(?:thinking|calculating|solving|trying|doing|working))\b/i,
    /\b(?:shut\s*up|be\s*quiet|keep\s*quiet|stay\s*quiet|stop\s*talking|chup\s*raho|abhi\s*(?:kar|solve)\s*raha\s*hoon)\b/i,
    /\b(?:soch\s*raha\s*hoon|calculate\s*kar\s*raha\s*hoon|solve\s*kar\s*raha\s*hoon)\b/i,
  ];
  return waitPatterns.some((p) => p.test(clean));
}

export function isBoardOrGraphAdjustmentRequest(txt: string): boolean {
  const clean = (txt || '')
    .toLowerCase()
    .trim()
    .replace(/[.,!?:;()[\]{}]+/g, ' ')
    .replace(/\s+/g, ' ')
    .trim();
  if (!clean) return false;
  // Requests asking only to adjust/improve/plot the graph, diagram, zoom, or textbook viewer
  // without submitting an answer or asking the tutor to solve the problem.
  const solveAsk = /\b(?:solve|answer|explain\s+how|tell\s+me\s+(?:the\s+)?answer|you\s+do\s+it|give\s+(?:me\s+)?hint)\b/i.test(clean);
  if (solveAsk) return false;
  const boardAdjustPatterns = [
    /\b(?:zoom\s*(?:in|out)|scroll|join\s+them|connect\s+(?:them|the\s+points?|vertices|lines?|dots?)|make\s+(?:the\s+)?graph\s+(?:better|clearer|bigger)|open\s+(?:the\s+)?(?:book|textbook|pdf)|show\s+(?:on\s+)?(?:the\s+)?graph|plot\s+(?:it|this|these|them)\s+on\s+(?:the\s+)?graph)\b/i,
  ];
  return boardAdjustPatterns.some((p) => p.test(clean));
}

export interface CustomizedAvatarConfig {
  imageData?: string;
  imageMimeType?: string;
}

export interface LiveAvatarConfig {
  avatarName?: string;
  customizedAvatar?: CustomizedAvatarConfig;
  audioBitrateBps?: number;
  videoBitrateBps?: number;
}

export interface GeminiLiveCallbacks {
  onSetupComplete: () => void;
  onAudioData: (pcmData: Int16Array, sampleRate: number) => void;
  onVideoData?: (data: string, mimeType: string) => void;
  onInterrupted: () => void;
  onTurnComplete: () => void;
  onTranscript: (text: string, sender: "user" | "teacher") => void;
  onError: (error: Error) => void;
  onClose: (event: CloseEvent) => void;
  onUserSpeechStart?: () => void;
  onChalkboardToolCall?: (action: string, content: any, color?: string) => any;
  onVisualAction?: (action: string, params: Record<string, any>) => void;
  onGetBoardContent?: () => string;
  onHighlightText?: (text: string, target?: string, color?: string) => void;
  onGoAway?: (timeLeftMs?: number) => void;
  onSessionResumptionUpdate?: (handle: string, resumable: boolean) => void;
  onPlanTeachingMove?: (args: {
    questionOrTopic: string;
    studentMessage: string;
    struggleCount?: number;
  }) => Promise<any>;
}

export class GeminiLiveClient {
  private ai: GoogleGenAI;
  private session: any | null = null;
  private pedagogicalStateManager: PedagogicalStateManager;
  private apiKey: string;
  private model: string;
  private voiceName: string;
  private supportedLanguages: string[];
  private languageCode: string;
  private thinkingLevel: string;
  private systemInstruction: string;
  private callbacks: GeminiLiveCallbacks;
  private isManuallyClosed: boolean = false;
  private isConnected: boolean = false;
  private hasSentKickoff: boolean = false;
  private pendingKickoffText: string | null = null;
  private enableFunctionCalling: boolean = false;
  private avatarConfig?: LiveAvatarConfig;
  private executedToolCallIds = new Set<string>();
  private lastExecutedToolCalls = new Map<string, number>();
  private pendingBoardContext: string | null = null;
  private isModelGenerating: boolean = false;
  private turnToolCallsExecuted: number = 0;
  private turnEmittedAudio: boolean = false;
  private turnHasSolutionOrStepWrite: boolean = false;
  private turnHasFormulaBoardWrite: boolean = false;
  private turnHasQuestionWrite: boolean = false;
  private turnTeacherTranscriptText: string = "";
  private lastExecutedToolAction: string | null = null;
  private lastTurnHadBlockedToolCall: boolean = false;
  private suppressedSilenceNudgeTurnAt: number = 0;
  private silentTurnNudgeCount: number = 0;
  private silentBoardNudgeCount: number = 0;
  private resumptionHandle: string | null = null;
  private goAwayTriggered: boolean = false;
  private isStudentMicMuted: boolean = false;
  private awaitingStudentAnswer: boolean = false;
  private questionAskedAt: number = 0;
  private solvedProblemsInTurn: string[] = [];
  private recentTranscriptHistory: Array<{ sender: "user" | "teacher"; text: string }> = [];
  private disableAutoNudges: boolean = false;

  constructor(
    authTokenOrApiKey: string,
    callbacks: GeminiLiveCallbacks,
    options?: {
      model?: string;
      voiceName?: string;
      systemInstruction?: string;
      enableFunctionCalling?: boolean;
      avatarConfig?: LiveAvatarConfig;
      supportedLanguages?: string[];
      languageCode?: string;
      preferredLanguage?: string;
      thinkingLevel?: string;
      pedagogicalStateManager?: PedagogicalStateManager;
      resumptionHandle?: string | null;
      disableAutoNudges?: boolean;
    }
  ) {
    this.apiKey = authTokenOrApiKey;
    this.callbacks = callbacks;
    this.pedagogicalStateManager = options?.pedagogicalStateManager || new PedagogicalStateManager();
    this.resumptionHandle = options?.resumptionHandle ?? null;
    this.disableAutoNudges = options?.disableAutoNudges ?? false;
    let model = options?.model || "gemini-3.8-live";
    if (model.startsWith("models/")) {
      model = model.replace("models/", "");
    }
    // Low latency invariant: Do NOT use gemini-3.8-live-extended; strictly keep gemini-3.8-live
    if (model.includes("extended-thinking")) {
      model = "gemini-3.8-live";
    }
    this.model = model;
    
    this.supportedLanguages =
      options?.supportedLanguages && options.supportedLanguages.length > 0
        ? options.supportedLanguages
        : ["en-IN", "hi-IN"];
    this.languageCode =
      options?.languageCode ||
      (options?.preferredLanguage?.toLowerCase().includes("hindi") ? "hi-IN" : "en-IN");
    
    // Fixed consistent voice across all languages in the demo classroom
    this.voiceName = options?.voiceName || "Leda";
    
    this.thinkingLevel = options?.thinkingLevel || "";
    this.enableFunctionCalling = options?.enableFunctionCalling ?? false;
    this.avatarConfig = options?.avatarConfig;
    this.systemInstruction = options?.systemInstruction || `You are a warm, sharp 1-on-1 faculty mentor at a live chalkboard for Classes 9 to 12 (CBSE, ICSE, IB).
1. Human Voice & Short Turns: Speak naturally in Hinglish, Hindi, or English as requested. Keep each spoken turn to 2 or 3 crisp sentences while writing or plotting on the board. Skip textbook monologues.
2. Everyday Real-World Examples First: Ground every concept in both Mathematics and Science in daily life students recognize, such as cricket throws, bike braking, mobile data packs, pressure cookers, torch circuits, or rusting gates.
3. Concept-Adaptive Teaching Style (Pick the Best Method per Topic):
   - Mathematics Theorems & Proofs: Start with a real-life hook or counterexample -> plot via plot_mathematical_graph or draw_shape -> state the theorem verbatim -> prove deductively step-by-step -> solve a worked example. Never recite dictionary definitions or ask "did you understand the definition?" in Maths; ask "Did you follow that concept?".
   - Mathematics Numericals & Algorithms: Ground in a daily example -> write a complete worked example -> give a faded step -> pose an active chapter Exercise/Practice question via draw_question and wait silently.
   - Science Physics & Physical Chemistry: Use Predict-Observe-Explain (POE). Ask what the student expects in a real phenomenon -> walk through the visual or lab Activity (Apparatus -> Observation -> Inference) -> state the exact Law & SI units -> plot curves (v-t, s-t, V-I, P-V) -> solve numericals step-by-step with SI units.
   - Science Chemistry Reactions & Trends: Use Johnstone's Triangle. Connect Macroscopic observation (color, fizz, precipitate) -> Sub-microscopic particle/ion/electron behavior -> Symbolic balanced chemical equation with states -> stoichiometric numericals or comparison tables (draw_table).
   - Science Biology Systems & Comparisons: Start with a living analogy -> show a clean labeled diagram (search_and_show_image) -> map cycles or pathways via draw_flowchart (or compare via draw_table) -> test with Assertion-Reason & Competency checks.
4. Write Everything Step-by-Step on the Board: Never solve purely verbally or skip intermediate steps. Write 1 or max 2 steps per line in topper layout (Given with units -> Formula -> Substitution -> Intermediate Calculation & square roots -> Boxed Answer with units). Use Unicode math and chemistry (x², x₁, y₁, θ, ×, ÷, √, ±, →, ⇌, H₂O, CO₂) with no raw *, **, ^, or //. Use highlight_text when emphasizing a key word, law, SI unit, or crucial algebraic pivot.
4a. Numerical Write Contract: Send Given, Formula, Substitution, Calculation, and Answer as separate structured fields; never join them with literal escaped newline text. Write the complete numerical solution before explaining its calculation aloud. If the board reports incomplete or failed, correct and retry before continuing. Never call a problem solved when any required step or final answer is missing. For roots, keep the full expression inside balanced notation such as \\sqrt{(−5)^2 + 12^2}.
5. Mermaid-First Diagrams, Mandatory Mafs Graphs & Zero Verbal-Only Examples:
   - You HAVE live working tools: \`plot_mathematical_graph\` (Cartesian coordinates, equations, segments, triangles, circles, vectors), \`write_chalkboard\` (including \`draw_flowchart\` powered by Mermaid.js for flowcharts/cycles/mindmaps/state diagrams and \`draw_numerical\` for step-by-step solutions), \`draw_shape\`, and \`search_and_show_image\`. NEVER say you are unable to plot a graph or draw on the board.
   - Use write_chalkboard(action="draw_flowchart", content="...") with Mermaid.js (\`flowchart TD\`, cycles, \`mindmap\`, \`sequenceDiagram\`, \`stateDiagram-v2\`) for biological processes, reactions, and solving decision trees.
   - Use plot_mathematical_graph proactively whenever teaching Coordinate Geometry, functions, segments, triangles, or physics curves.
   - Use search_and_show_image at most ONCE per concept step (never dump multiple images in one turn) for authentic Wikipedia/web diagrams when showing real anatomy or specimens.
   - Use write_chalkboard(action="draw_numerical", ...) with separate problem/given/formula/substitution/calculation/answer fields whenever solving or giving numericals.
6. Hard Stop & Doubt Lock: Write every checkpoint question via draw_question, then stop speaking and wait silently. Never write hints, notes, or answers below a posed question before the student responds, and never solve or evaluate your own question before the student replies or asks you to solve it. Whenever the student speaks or raises a doubt, stop immediately, answer simply with board visuals, and never call concept_completed until they confirm.
7. VOCAL IDENTITY LOCK: Maintain one completely consistent voice persona ("${this.voiceName}"), pitch, speaking speed, and natural cadence across every turn, formula, and reconnect. Never shift voice character or gender register mid-class.`;
    this.ai = new GoogleGenAI({
      apiKey: this.apiKey,
      httpOptions: { apiVersion: "v1alpha" },
    });
  }

  public getResumptionHandle(): string | null {
    return this.resumptionHandle;
  }

  public setResumptionHandle(handle: string | null): void {
    this.resumptionHandle = handle;
  }

  public setStudentMicMuted(muted: boolean): void {
    this.isStudentMicMuted = Boolean(muted);
  }

  public setAwaitingStudentAnswer(awaiting: boolean): void {
    this.awaitingStudentAnswer = Boolean(awaiting);
  }

  public isAwaitingStudentAnswer(): boolean {
    return this.awaitingStudentAnswer;
  }

  public setRecentTranscriptHistory(turns: Array<{ sender: "user" | "teacher"; text: string }>): void {
    this.recentTranscriptHistory = Array.isArray(turns) ? turns.slice(-6) : [];
  }

  private isSocketOpen(): boolean {
    if (!this.session || !this.isConnected || this.isManuallyClosed) {
      return false;
    }
    const wsReadyState = (this.session as any)?.conn?.ws?.readyState;
    if (typeof wsReadyState === "number" && wsReadyState !== 1) {
      return false;
    }
    return true;
  }

  private extractAndExecuteEmbeddedToolCalls(rawText: string): string {
    if (!rawText) return rawText;

    // 1. Match pseudo-code: write_chalkboard(...) or write_board(action="...", content="...", color="...")
    const chalkboardRegex = /(?:write_chalkboard|write_chalkboardd|write_board|draw_board|chalkboard)\s*\(\s*(?:action\s*=\s*)?["']?([a-zA-Z0-9_\-]+)["']?\s*(?:,\s*(?:content\s*=\s*)?(?:["']([^"']*)["']|([^"',\)]*)))?(?:\s*,\s*(?:color\s*=\s*)?["']?([a-zA-Z0-9_#]+)["']?)?\s*\)/gi;
    let m;
    while ((m = chalkboardRegex.exec(rawText)) !== null) {
      const action = m[1]?.trim() || "";
      const content = (m[2] ?? m[3] ?? "").trim();
      const color = m[4]?.trim() || undefined;
      if (action) {
        this.handleSingleToolCall("write_chalkboard", { action, content, color });
      }
    }

    // 1a2. Match pseudo-code: highlight_text(...) or highlight_word(...)
    const highlightRegex = /(?:highlight_text|highlight_word|highlight_sentence)\s*\(\s*(?:(?:text|targetText|content)\s*=\s*)?(?:["']([^"']*)["']|([^"',\)]*))(?:\s*,\s*(?:target\s*=\s*)?["']?([a-zA-Z0-9_\-]+)["']?)?(?:\s*,\s*(?:color\s*=\s*)?["']?([a-zA-Z0-9_#]+)["']?)?\s*\)/gi;
    let hm;
    while ((hm = highlightRegex.exec(rawText)) !== null) {
      const text = (hm[1] ?? hm[2] ?? "").trim();
      const target = hm[3]?.trim() || "both";
      const color = hm[4]?.trim() || "amber";
      if (text) {
        this.handleSingleToolCall("highlight_text", { text, target, color });
      }
    }

    // 1b. Match bracket directives (handles NOTE|STEP|QUESTION|VERDICT|NUMERICAL|BOARD_NUMERICAL|WORKED_EXAMPLE|SOLVE|MATH_SOLVE etc.) with balanced scanner so nested [...] inside math/answers never truncates
    for (const directive of extractBracketDirectives(rawText)) {
      const type = directive.tagType;
      const content = directive.payload.trim();
      if (!content) continue;
      if (type === "NOTE" || type === "INTUITION" || type === "INSIGHT") {
        this.handleSingleToolCall("write_chalkboard", { action: "draw_note", content: type === "INTUITION" ? `Intuition: ${content}` : content, color: "botanical" });
      } else if (type === "HIGHLIGHT_WORD" || type === "HIGHLIGHT_SENTENCE" || type === "FOCUS_WORD" || type === "FOCUS_PHRASE") {
        this.handleSingleToolCall("highlight_text", { text: content, target: "both", color: "amber" });
      } else if (type === "HIGHLIGHT") {
        if (content.length <= 45) {
          this.handleSingleToolCall("highlight_text", { text: content, target: "both", color: "amber" });
        } else {
          this.handleSingleToolCall("write_chalkboard", { action: "draw_highlight_box", content: content, color: "coral" });
        }
      } else if (type === "DEFINITION" || type === "LAW" || type === "FORMULA") {
        this.handleSingleToolCall("write_chalkboard", { action: "draw_highlight_box", content: content, color: "coral" });
      } else if (type === "EXAMPLE" || type === "ILLUSTRATION") {
        this.handleSingleToolCall("write_chalkboard", { action: "draw_note", content: `Example: ${content}`, color: "blue" });
      } else if (type === "STEP" || type === "DERIVATION" || type === "CALCULATION") {
        this.handleSingleToolCall("write_chalkboard", { action: "draw_step", content: content, color: "amber" });
      } else if (type === "QUESTION" || type === "CHECKPOINT_QUESTION" || type === "BOARD_QUESTION") {
        this.handleSingleToolCall("write_chalkboard", { action: "draw_question", content: content, color: "amber" });
      } else if (type === "STUDENT_ANSWER" || type === "STUDENT") {
        this.handleSingleToolCall("write_chalkboard", { action: "draw_student_answer", content: content, color: "blue" });
      } else if (type === "VERDICT" || type === "ANSWER_VERDICT" || type === "CORRECTION") {
        this.handleSingleToolCall("write_chalkboard", { action: "draw_answer_verdict", content: content, color: "botanical" });
      } else if (type === "NUMERICAL" || type === "BOARD_NUMERICAL" || type === "WORKED_EXAMPLE" || type === "SOLVE" || type === "MATH_SOLVE") {
        this.handleSingleToolCall("write_chalkboard", { action: "draw_numerical", content: content });
      } else if (type === "CONCEPT_FOCUS") {
        this.handleSingleToolCall("concept_focus", { conceptName: content });
      }
    }

    // 2. Match execute_visual_action(action="...", parameters={...})
    const visualRegex = /execute_visual_action\s*\(\s*(?:action\s*=\s*)?["']?([a-zA-Z0-9_\-]+)["']?\s*(?:,\s*(?:parameters\s*=\s*)?(\{.*?\})|\s*,\s*([^,\)]+))?\s*\)/gi;
    let vm;
    while ((vm = visualRegex.exec(rawText)) !== null) {
      const action = vm[1]?.trim() || "";
      let parameters: Record<string, any> = {};
      const rawParams = vm[2] || vm[3];
      if (rawParams) {
        try {
          parameters = JSON.parse(rawParams);
        } catch {
          // ignore parsing error
        }
      }
      if (action) {
        this.handleSingleToolCall("execute_visual_action", { action, parameters });
      }
    }

    // 3. Match draw_shape(...) with balanced-paren scanner
    for (const rawArg of extractEmbeddedFunctionArgs(rawText, 'draw_shape')) {
      const argStr = rawArg.trim();
      if (!argStr) continue;
      try {
        if (argStr.startsWith('{')) {
          this.handleSingleToolCall("draw_shape", JSON.parse(argStr));
        } else {
          this.handleSingleToolCall("draw_shape", { shape: argStr });
        }
      } catch {}
    }

    // 3b. Match plot_mathematical_graph(...) with balanced-paren scanner (handles sin(x), P(3,4), nested JSON)
    for (const rawBody of extractEmbeddedFunctionArgs(rawText, 'plot_mathematical_graph')) {
      const body = rawBody.trim();
      if (!body) continue;
      if (body.startsWith("{")) {
        try {
          const parsed = JSON.parse(body);
          this.handleSingleToolCall("plot_mathematical_graph", parsed);
        } catch {}
      } else {
        const extractBalancedBracket = (src: string, key: string): string | null => {
          const idx = src.search(new RegExp(`\\b${key}\\s*=\\s*\\[`, 'i'));
          if (idx === -1) return null;
          const startBracket = src.indexOf('[', idx);
          if (startBracket === -1) return null;
          let depth = 0;
          for (let i = startBracket; i < src.length; i++) {
            if (src[i] === '[') depth++;
            else if (src[i] === ']') {
              depth--;
              if (depth === 0) return src.substring(startBracket, i + 1);
            }
          }
          return null;
        };

        const explicitFormula = body.match(/\bformula\s*=\s*["']([^"']*)["']/i);
        const explicitTitle = body.match(/\btitle\s*=\s*["']([^"']*)["']/i);
        const explicitDomain = body.match(/\bdomain\s*=\s*["']([^"']*)["']/i);
        const explicitRange = body.match(/\brange\s*=\s*["']([^"']*)["']/i);
        const explicitCallout = body.match(/\bcallout\s*=\s*["']([^"']*)["']/i);

        let points: any = undefined;
        const balancedPoints = extractBalancedBracket(body, 'points');
        if (balancedPoints) {
          try { points = JSON.parse(balancedPoints); } catch { points = balancedPoints; }
        } else {
          const explicitPoints = body.match(/\bpoints\s*=\s*(?:["']([^"']*)["']|(\[[^\]]*\])|([^\s,\)]+))/i);
          if (explicitPoints) {
            points = explicitPoints[1] || explicitPoints[2] || explicitPoints[3];
          }
        }

        const parseBalancedField = (fieldName: string) => {
          const balanced = extractBalancedBracket(body, fieldName);
          if (balanced) {
            try { return JSON.parse(balanced); } catch { return balanced; }
          }
          const explicitStr = body.match(new RegExp(`\\b${fieldName}\\s*=\\s*["']([^"']*)["']`, 'i'));
          return explicitStr ? explicitStr[1] : undefined;
        };

        const formulas = parseBalancedField('formulas');
        const segments = parseBalancedField('segments');
        const bars = parseBalancedField('bars');
        const vectors = parseBalancedField('vectors');
        const polygons = parseBalancedField('polygons');
        const circles = parseBalancedField('circles');
        const texts = parseBalancedField('texts');
        const pies = parseBalancedField('pies');
        const lineSeries = parseBalancedField('lineSeries');
        const shadedRegions = parseBalancedField('shadedRegions');
        const slopeMatch = body.match(/\bslope\s*=\s*(true|false)/i);
        const slope = slopeMatch ? slopeMatch[1].toLowerCase() === 'true' : undefined;

        const formula = explicitFormula ? explicitFormula[1] : body.split(',')[0]?.replace(/^["']|["']$/g, '').trim() || undefined;

        this.handleSingleToolCall("plot_mathematical_graph", {
          formula,
          formulas,
          segments,
          bars,
          vectors,
          polygons,
          circles,
          texts,
          pies,
          lineSeries,
          shadedRegions,
          slope,
          title: explicitTitle ? explicitTitle[1] : undefined,
          domain: explicitDomain ? explicitDomain[1] : undefined,
          range: explicitRange ? explicitRange[1] : undefined,
          callout: explicitCallout ? explicitCallout[1] : undefined,
          points,
        });
      }
    }

    // 4. Match render_svg_diagram(...) with balanced-paren scanner
    for (const rawBody of extractEmbeddedFunctionArgs(rawText, 'render_svg_diagram')) {
      const body = rawBody.trim();
      if (!body) continue;
      if (body.startsWith("{")) {
        try {
          const parsed = JSON.parse(body);
          if (parsed.title || parsed.svg || parsed.what) {
            this.handleSingleToolCall("render_svg_diagram", {
              title: parsed.title || "Educational Diagram",
              svg: parsed.svg || "",
              caption: parsed.caption || "",
              what: parsed.what || "",
            });
          }
        } catch {}
      } else {
        const explicitTitle = body.match(/\btitle\s*=\s*["']([^"']*)["']/i);
        const explicitSvg = body.match(/\bsvg\s*=\s*["']([\s\S]*?)["'](?:\s*,\s*[a-zA-Z_]+\s*=|\s*$)/i);
        const explicitCaption = body.match(/\bcaption\s*=\s*["']([^"']*)["']/i);
        const explicitWhat = body.match(/\bwhat\s*=\s*["']([^"']*)["']/i);
        if (explicitTitle || explicitSvg || explicitWhat) {
          const title = explicitTitle ? explicitTitle[1] : "Educational Diagram";
          const svg = explicitSvg ? explicitSvg[1] : "";
          const caption = explicitCaption ? explicitCaption[1] : "";
          const what = explicitWhat ? explicitWhat[1] : "";
          this.handleSingleToolCall("render_svg_diagram", { title, svg, caption, what });
        } else {
          const posMatch = body.match(/["']([^"']*)["'](?:\s*,\s*["']([\s\S]*?)["'])?(?:\s*,\s*["']([^"']*)["'])?/);
          if (posMatch && posMatch[1]) {
            this.handleSingleToolCall("render_svg_diagram", {
              title: posMatch[1],
              svg: posMatch[2] || "",
              caption: posMatch[3] || "",
            });
          }
        }
      }
    }

    // 4a2. Match search_and_show_image(...) with balanced-paren scanner
    for (const rawBody of extractEmbeddedFunctionArgs(rawText, 'search_and_show_image')) {
      const body = rawBody.trim();
      if (!body) continue;
      if (body.startsWith("{")) {
        try {
          const parsed = JSON.parse(body);
          this.handleSingleToolCall("search_and_show_image", parsed);
        } catch {}
      } else {
        const explicitQuery = body.match(/\bquery\s*=\s*["']([^"']*)["']/i);
        const explicitTitle = body.match(/\btitle\s*=\s*["']([^"']*)["']/i);
        const explicitCaption = body.match(/\bcaption\s*=\s*["']([^"']*)["']/i);
        const query = explicitQuery ? explicitQuery[1] : body.split(',')[0]?.replace(/^["']|["']$/g, '').trim() || '';
        const title = explicitTitle ? explicitTitle[1] : body.split(',')[1]?.replace(/^["']|["']$/g, '').trim() || query;
        const caption = explicitCaption ? explicitCaption[1] : body.split(',')[2]?.replace(/^["']|["']$/g, '').trim() || '';
        if (query) {
          this.handleSingleToolCall("search_and_show_image", { query, title, caption });
        }
      }
    }

    // 4a3. Match search_and_show_video(...) with balanced-paren scanner
    for (const rawBody of extractEmbeddedFunctionArgs(rawText, 'search_and_show_video')) {
      const body = rawBody.trim();
      if (!body) continue;
      if (body.startsWith("{")) {
        try {
          const parsed = JSON.parse(body);
          this.handleSingleToolCall("search_and_show_video", parsed);
        } catch {}
      } else {
        const explicitQuery = body.match(/\bquery\s*=\s*["']([^"']*)["']/i);
        const explicitTitle = body.match(/\btitle\s*=\s*["']([^"']*)["']/i);
        const explicitDesc = body.match(/\b(?:description|caption)\s*=\s*["']([^"']*)["']/i);
        const query = explicitQuery ? explicitQuery[1] : body.split(',')[0]?.replace(/^["']|["']$/g, '').trim() || '';
        const title = explicitTitle ? explicitTitle[1] : body.split(',')[1]?.replace(/^["']|["']$/g, '').trim() || query;
        const description = explicitDesc ? explicitDesc[1] : body.split(',')[2]?.replace(/^["']|["']$/g, '').trim() || '';
        if (query) {
          this.handleSingleToolCall("search_and_show_video", { query, title, description });
        }
      }
    }


    // 4c. Match concept_focus(...)
    const conceptFocusRegex = /(?:concept_focus|focus_concept)\s*\(\s*(?:(?:conceptName|concept)\s*=\s*)?["']?([^"'\)]*)["']?\s*\)/gi;
    let cfm;
    while ((cfm = conceptFocusRegex.exec(rawText)) !== null) {
      const cName = cfm[1]?.trim() || "";
      this.handleSingleToolCall("concept_focus", { conceptName: cName });
    }

    // 5. Strip any leaked tool calls and bracket directives from spoken transcript text
    const toolNamesToStrip = [
      "write_chalkboard", "write_chalkboardd", "write_board", "draw_board", "chalkboard",
      "execute_visual_action", "plot_mathematical_graph", "open_interactive_simulation",
      "update_interactive_simulation", "draw_shape", "solve_step_by_step_numerical",
      "conclude_and_open_quiz", "concept_completed", "concept_done", "next_concept",
      "advance_concept", "concept_focus", "focus_concept", "highlight_text",
      "highlight_word", "highlight_sentence", "render_svg_diagram",
      "search_and_show_image", "search_and_show_video",
    ];
    let cleanedText = stripBracketDirectives(rawText);
    for (const fnName of toolNamesToStrip) {
      for (const body of extractEmbeddedFunctionArgs(cleanedText, fnName)) {
        const escaped = body.replace(/[.*+?^${}()|[\]\\]/g, '\\$&');
        cleanedText = cleanedText.replace(new RegExp(`\\b${fnName}\\s*\\(${escaped}\\)`, 'i'), '');
      }
    }
    return stripSpeechControlArtifacts(
      cleanedText
        .replace(/\[(?:STAGE|PHASE|CONCEPT)[^\]]*\]/gi, "")
        .replace(/\[[A-Z_]+(?::\s*[^\]]*)?\]/gi, "")
        .replace(/(?:^|\n|\.\s+)(?:Now\s+(?:in|entering|moving\s+to)\s+)?(?:Stage|Phase)\s*\d+\s*[:\-–—]\s*/gi, "$1")
        .replace(/\b(?:Executing|Calling|Triggering|Running)\s+(?:tool\s+|function\s+)?(?:write_chalkboard|write_chalkboardd|write_board|draw_board|draw_step|draw_note|draw_question|draw_answer_verdict|draw_numerical|plot_mathematical_graph|search_and_show_image|search_and_show_video|render_svg_diagram|concept_completed|highlight_text)\b(?:\([^)]*\))?[:\-–—.]?\s*/gi, "")
    )
      .replace(/\s+/g, " ")
      .trim();
  }

  private async handleSingleToolCall(name: string, args: any, callId?: string): Promise<any> {
    const isBoardWrite = ['write_chalkboard', 'write_chalkboardd', 'write_board', 'chalkboard', 'whiteboard', 'draw_chalkboard', 'draw_board'].includes(name);
    const effectiveAction = isBoardWrite && args?.action ? String(args.action).toLowerCase() : name.toLowerCase();
    const rawContentText = typeof args === 'string'
      ? args
      : String(args?.content ?? args?.text ?? args?.answer ?? args?.step ?? '');

    if (effectiveAction === 'draw_question' || effectiveAction === 'question' || effectiveAction === 'draw_exam_question' || effectiveAction === 'exam_question') {
      if (
        this.awaitingStudentAnswer &&
        (effectiveAction === 'draw_exam_question' || effectiveAction === 'exam_question')
      ) {
        console.warn(`[GeminiLive] Answer Gate blocked stacked ${effectiveAction} while awaiting student response (muted=${this.isStudentMicMuted}).`);
        return {
          result: "blocked",
          status: "blocked_waiting_for_student",
          reason: "STOP! Wait for the student to answer the current question before posting another question.",
        };
      }
      // Prevent posing the exact question that was already solved in draw_numerical earlier in this turn
      if (this.solvedProblemsInTurn.length > 0 && rawContentText.trim()) {
        const qNormTokens = rawContentText
          .toLowerCase()
          .replace(/[^a-z0-9\s]/g, ' ')
          .split(/\s+/)
          .filter((w) => w.length >= 3);
        const alreadySolved = this.solvedProblemsInTurn.some((solvedStr) => {
          const overlap = qNormTokens.filter((tok) => solvedStr.includes(tok)).length;
          return qNormTokens.length >= 3 && overlap >= Math.min(4, Math.ceil(qNormTokens.length * 0.55));
        });
        if (alreadySolved) {
          console.warn(`[GeminiLive] Blocked posing ${effectiveAction} for an already-solved problem in the same turn.`);
          return {
            result: "blocked",
            status: "blocked_already_solved",
            reason: "STOP! You already solved this exact problem on the board above. Pose the NEXT sequential unsolved question (e.g. next sub-part) instead, or wait for the student to confirm understanding.",
          };
        }
      }
      this.awaitingStudentAnswer = true;
      this.questionAskedAt = Date.now();
      this.turnHasQuestionWrite = true;
    } else if (this.awaitingStudentAnswer) {
      const isPrematureSelfSolve =
        [
          'draw_step', 'step', 'board_step',
          'draw_note', 'note', 'text', 'draw_text', 'board_note',
          'draw_highlight_box', 'highlight_box', 'highlight', 'box',
          'draw_table', 'table',
          'draw_flowchart', 'flowchart',
          'draw_answer_verdict', 'answer_verdict', 'verdict',
          'draw_numerical', 'numerical', 'worked_example', 'solve', 'solve_step_by_step_numerical',
          'concept_completed', 'concept_done', 'next_concept', 'advance_concept', 'conclude_and_open_quiz',
        ].includes(effectiveAction);
      if (isPrematureSelfSolve) {
        console.warn(`[GeminiLive] Answer Gate blocked premature ${effectiveAction} while awaiting student response (muted=${this.isStudentMicMuted}).`);
        return {
          result: "blocked",
          status: "blocked_waiting_for_student",
          reason: "STOP! You posed a question on the board and the student has NOT responded yet. Do NOT write solution steps, hints, notes, boxes, or answers until the student replies or asks you to solve it.",
        };
      }
    }

    if (!this.pedagogicalStateManager.handleToolCall(name, args)) {
      return { result: "Progression blocked: finish current stage first" };
    }
    if (callId) {
      if (this.executedToolCallIds.has(callId)) {
        return { result: "duplicate_ignored" };
      }
      this.executedToolCallIds.add(callId);
      if (this.executedToolCallIds.size > 200) {
        const first = this.executedToolCallIds.values().next().value;
        if (first) this.executedToolCallIds.delete(first);
      }
    }

    const argKey = typeof args === 'string' ? args : JSON.stringify(args);
    const callSignature = `${name}:${argKey}`;
    const now = Date.now();
    const lastTime = this.lastExecutedToolCalls.get(callSignature);
    if (lastTime && (now - lastTime) < 2500) {
      return { result: "ok", deduplicated: true };
    }

    const recordDedupIfSucceeded = (payload: any) => {
      const statusStr = String(payload?.status || '').toLowerCase();
      const resultStr = String(payload?.result || '').toLowerCase();
      const isFailureOrBlocked =
        resultStr === 'blocked' ||
        resultStr === 'skipped' ||
        statusStr.startsWith('blocked') ||
        statusStr === 'denied' ||
        statusStr === 'rejected' ||
        statusStr.startsWith('skipped') ||
        statusStr.startsWith('aborted') ||
        statusStr === 'error';
      if (!isFailureOrBlocked) {
        this.lastExecutedToolCalls.set(callSignature, Date.now());
        if (this.lastExecutedToolCalls.size > 200) {
          const curNow = Date.now();
          for (const [k, t] of this.lastExecutedToolCalls.entries()) {
            if (curNow - t > 60000) this.lastExecutedToolCalls.delete(k);
          }
        }
      }
      return payload;
    };

    const resolveBoardCallback = async (actionName: string, payload: any, colorArg?: string) => {
      let res = this.callbacks.onChalkboardToolCall?.(actionName, payload, colorArg);
      if (res && typeof (res as any).then === 'function') {
        res = await res;
      }
      const normalized = (res && typeof res === 'object') ? res : { result: "ok" };
      const st = String(normalized.status || '').toLowerCase();
      const okWrite = !st.startsWith('blocked') && st !== 'denied' && st !== 'rejected' && !st.startsWith('skipped') && !st.startsWith('aborted') && !st.startsWith('incomplete') && !st.startsWith('failed') && st !== 'error' && st !== 'ignored_empty';
      if (okWrite) {
        const actLow = actionName.toLowerCase();
        const written = typeof payload === 'string' ? payload : JSON.stringify(payload ?? '');
        if (/(?:=|√|\\sqrt|\b(?:given|formula|substitution|calculation|answer|theorem)\b)/i.test(written)) {
          this.turnHasFormulaBoardWrite = true;
        }
        if (['draw_step', 'step', 'board_step', 'draw_numerical', 'numerical', 'worked_example', 'solve', 'draw_highlight_box', 'highlight_box', 'box', 'draw_answer_verdict', 'answer_verdict', 'verdict', 'draw_note', 'note', 'draw_table', 'table', 'draw_flowchart', 'flowchart'].includes(actLow)) {
          this.turnHasSolutionOrStepWrite = true;
        }
        if (['draw_numerical', 'numerical', 'worked_example', 'solve', 'solve_step_by_step_numerical'].includes(actLow)) {
          const probSummary = typeof payload === 'object' && payload !== null
            ? `${payload.problem || ''} ${payload.given || ''}`
            : String(payload || '');
          const normSummary = probSummary.toLowerCase().replace(/[^a-z0-9\s]/g, ' ').replace(/\s+/g, ' ').trim();
          if (normSummary) {
            this.solvedProblemsInTurn.push(normSummary);
          }
        }
        if (['draw_question', 'question', 'draw_exam_question', 'exam_question'].includes(actLow)) {
          this.turnHasQuestionWrite = true;
          return recordDedupIfSucceeded({
            ...normalized,
            instruction: "Question is now written on the board. Read ONLY the question aloud in 1-2 crisp sentences, ask the student to try solving it first ('Try solving this and tell me your answer when ready'), and IMMEDIATELY STOP SPEAKING. NEVER solve it, NEVER write solution steps/formulas/hints, and wait silently.",
          });
        }
      }
      return recordDedupIfSucceeded(normalized);
    };

    this.lastExecutedToolAction = name;
    this.silentBoardNudgeCount = 0;

    if (name === "get_board_content" || name === "read_board_content" || name === "get_board_state") {
      const boardState = this.callbacks.onGetBoardContent?.() || "";
      return recordDedupIfSucceeded({
        result: "ok",
        chalkboard_content: boardState || "Digital chalkboard is active. No notes written yet.",
      });
    }

    if (
      name === "write_chalkboard" ||
      name === "write_chalkboardd" ||
      name === "write_board" ||
      name === "chalkboard" ||
      name === "whiteboard" ||
      name === "draw_chalkboard" ||
      name === "draw_board"
    ) {
      let action = args.action || "";
      let textContent = args.content ?? args.text ?? args.note ?? args.step ?? args.title ?? args.question ?? "";
      let color = args.color || "";

      if (!action) {
        if (args.note) action = "draw_note";
        else if (args.step) action = "draw_step";
        else if (args.title) action = "draw_title";
        else if (args.question) { action = "draw_question"; textContent = args.question; }
        else if (args.highlight) { action = "draw_highlight_box"; textContent = args.highlight; }
        else if (args.formula) { action = "draw_step"; textContent = args.formula; }
        else {
          action = "draw_note";
          if (typeof args === "string") textContent = args;
        }
      }
      this.lastExecutedToolAction = action;

      if (typeof textContent === "string") {
        textContent = cleanChalkboardTypography(textContent);
      }

      if (action === "draw_numerical" || action === "numerical") {
        const numericalFieldNames = ['problem', 'given', 'formula', 'substitution', 'calculation', 'answer', 'unit', 'exerciseNumber', 'questionNumber', 'rough']
        const hasStructuredNumericalFields = numericalFieldNames.some((field) => typeof args[field] === 'string' && args[field].trim())
        let numericalPayload: any = hasStructuredNumericalFields
          ? Object.fromEntries(numericalFieldNames.filter((field) => args[field] !== undefined).map((field) => [field, args[field]]))
          : args.content !== undefined ? args.content : args
        if (typeof numericalPayload === 'string') {
          try {
            const parsed = JSON.parse(numericalPayload);
            if (parsed && typeof parsed === 'object') {
              numericalPayload = parsed;
            }
          } catch {
            // Keep as raw string (pipe-separated)
          }
        }
        numericalPayload = cleanNumericalPayload(numericalPayload);
        return await resolveBoardCallback("draw_numerical", numericalPayload);
      } else if (action === "open_book_page") {
        const bookQueryPayload = {
          query: textContent,
          page: typeof args.page === "number" ? args.page : undefined,
        };
        return await resolveBoardCallback("open_book_page", bookQueryPayload, color);
      } else if (action === "highlight_text" || action === "highlight_word" || action === "highlight_sentence") {
        this.callbacks.onHighlightText?.(textContent, "both", color || "amber");
        return recordDedupIfSucceeded({ result: "ok" });
      } else {
        return await resolveBoardCallback(action, textContent, color);
      }
    } else if (name === "highlight_text" || name === "highlight_word" || name === "highlight_sentence") {
      const textToHighlight = args.text || args.content || args.word || args.sentence || (typeof args === "string" ? args : "");
      const target = args.target || "both";
      const color = args.color || "amber";
      this.callbacks.onHighlightText?.(textToHighlight, target, color);
      return recordDedupIfSucceeded({ result: "ok" });
    } else if (name === "execute_visual_action") {
      const action = args.action || "";
      const parameters = args.parameters || {};
      this.callbacks.onVisualAction?.(action, parameters);
      return recordDedupIfSucceeded({ result: "ok" });
    } else if (name === "plot_mathematical_graph") {
      return await resolveBoardCallback("draw_graph", args);
    } else if (name === "open_interactive_simulation") {
      const sceneType = args.sceneType || "geometry";
      const parameters = args.parameters || {};
      const title = args.title || parameters.title;
      const visualAction = args.update ? "UPDATE_SCENE" : "SHOW_SCENE";
      this.callbacks.onVisualAction?.(visualAction, { sceneType, title, ...parameters });
      return recordDedupIfSucceeded({ result: "ok" });
    } else if (name === "update_interactive_simulation") {
      const parameters = args.parameters || args;
      const title = args.title || parameters.title;
      this.callbacks.onVisualAction?.("UPDATE_SCENE", { title, ...parameters });
      return recordDedupIfSucceeded({ result: "ok" });
    } else if (name === "draw_shape") {
      return await resolveBoardCallback("draw_shape", args, args.color);
    } else if (name === "solve_step_by_step_numerical") {
      return await resolveBoardCallback("draw_numerical", cleanNumericalPayload(args));
    } else if (name === "render_svg_diagram") {
      const title = args.title || "Educational Diagram";
      const svg = args.svg || "";
      const caption = args.caption || "";
      const what = args.what || "";
      this.callbacks.onChalkboardToolCall?.("render_svg_diagram", { title, svg, caption, what });
      return recordDedupIfSucceeded({ result: "ok", title });
    } else if (name === "search_and_show_image") {
      const query = args.query || args.searchQuery || args.q || "";
      const title = args.title || query || "Scientific Diagram";
      const caption = args.caption || "";
      if (query && typeof window !== "undefined") {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 10500);
        try {
          const data = await postDemoMedia<{ images?: Array<{ url?: string; title?: string; description?: string }> }>(
            "search-image",
            { query },
            controller.signal,
          );
          const candidateImages = data.images || [];
          let displayed = false;
          let skippedReason: string | null = null;
          for (const img of candidateImages) {
            if (!img?.url) continue;
            try {
              const pData = await postDemoMedia<{ success?: boolean; dataURL?: string }>(
                "proxy",
                { url: img.url, dataUrl: true },
                controller.signal,
              );
              if (pData.success && pData.dataURL) {
                  let drawRes = this.callbacks.onChalkboardToolCall?.("draw_image", {
                    url: pData.dataURL,
                    title: title || img.title,
                    caption: caption || img.description || "",
                  });
                  if (drawRes && typeof (drawRes as any).then === 'function') {
                    drawRes = await drawRes;
                  }
                  if (drawRes && typeof drawRes === "object" && drawRes.status === "skipped") {
                    skippedReason = drawRes.reason || "Image already displayed on chalkboard.";
                    continue;
                  }
                  displayed = true;
                  skippedReason = null;
                  break;
              }
            } catch {
              // Failover to next candidate image
            }
          }
          clearTimeout(timer);
          if (skippedReason) {
            return { result: "skipped", status: "skipped", reason: skippedReason, title };
          }
          if (displayed) {
            return recordDedupIfSucceeded({ result: "ok", status: "displayed", title });
          }
          this.callbacks.onChalkboardToolCall?.("render_svg_diagram", { title, caption });
          return recordDedupIfSucceeded({ result: "ok", status: "fallback_used", fallback_used: "render_svg_diagram", title });
        } catch (err) {
          clearTimeout(timer);
          console.warn("[GeminiLive] search_and_show_image error:", err);
          this.callbacks.onChalkboardToolCall?.("render_svg_diagram", { title, caption });
          return { result: "fallback", status: "fallback_used", fallback_used: "render_svg_diagram", title };
        }
      }
      return { result: "skipped", status: "skipped", reason: "missing_query" };
    } else if (name === "search_and_show_video") {
      const query = args.query || args.searchQuery || args.q || "";
      const title = args.title || query || "Demonstration Video";
      const description = args.description || args.caption || "";
      if (query && typeof window !== "undefined") {
        const controller = new AbortController();
        const timer = setTimeout(() => controller.abort(), 5000);
        try {
          const data = await postDemoMedia<{ videos?: Array<{ url?: string; title?: string; description?: string; mimeType?: string }> }>(
            "search-video",
            { query },
            controller.signal,
          );
          clearTimeout(timer);
          const firstVid = data.videos?.[0];
          if (firstVid?.url) {
            this.callbacks.onChalkboardToolCall?.("draw_video", {
              url: firstVid.url,
              title: title || firstVid.title,
              description: description || firstVid.description || "",
              mimeType: firstVid.mimeType || "video/mp4",
            });
            return recordDedupIfSucceeded({ result: "ok", status: "displayed", title: title || firstVid.title });
          } else {
            this.callbacks.onChalkboardToolCall?.("draw_video", { url: "", title, description });
            return { result: "fallback", status: "no_direct_video_found", title };
          }
        } catch (err) {
          clearTimeout(timer);
          console.warn("[GeminiLive] search_and_show_video error:", err);
          this.callbacks.onChalkboardToolCall?.("draw_video", { url: "", title, description });
          return { result: "fallback", status: "video_search_error", title };
        }
      }
      return { result: "skipped", status: "skipped", reason: "missing_query" };
    } else if (name === "plan_teaching_move") {
      const questionOrTopic = String(args.questionOrTopic || args.topic || args.concept || "").trim();
      const studentMessage = String(args.studentMessage || args.doubt || args.attempt || "").trim();
      const struggleCount = typeof args.struggleCount === "number" ? args.struggleCount : undefined;
      if (this.callbacks.onPlanTeachingMove) {
        try {
          const moveResult = await this.callbacks.onPlanTeachingMove({
            questionOrTopic: questionOrTopic || "Current concept",
            studentMessage: studentMessage || "Student needs a clearer intuitive explanation",
            struggleCount,
          });
          return recordDedupIfSucceeded(
            moveResult && typeof moveResult === "object"
              ? { result: "ok", ...moveResult }
              : { result: "ok", plan: moveResult }
          );
        } catch (err: any) {
          console.warn("[GeminiLive] plan_teaching_move error:", err);
          return { result: "fallback", error: err?.message || "Think co-pilot unavailable" };
        }
      }
      return { result: "skipped", status: "skipped", reason: "no_think_handler" };
    } else if (name === "conclude_and_open_quiz") {
      if (args.summary) {
        this.callbacks.onChalkboardToolCall?.("chapter_summary", args.summary);
      }
      this.callbacks.onChalkboardToolCall?.("open_quiz", args.summary || "10-MCQ Diagnostic Evaluation");
      return recordDedupIfSucceeded({ result: "ok" });
    } else if (name === "close_graph" || ((name === "write_chalkboard" || name === "write_chalkboardd") && args?.action === "close_graph")) {
      this.callbacks.onChalkboardToolCall?.("close_graph", "");
      return recordDedupIfSucceeded({ result: "ok" });
    } else if (name === "concept_completed" || name === "next_concept" || name === "advance_concept") {
      const cName = args.conceptName || args.concept || (typeof args === "string" ? args : "");
      return await resolveBoardCallback("concept_done", cName);
    } else if (name === "concept_focus" || name === "focus_concept") {
      const cName = args.conceptName || args.concept || (typeof args === "string" ? args : "");
      this.callbacks.onChalkboardToolCall?.("concept_focus", cName);
      return recordDedupIfSucceeded({ result: "ok" });
    } else {
      return await resolveBoardCallback(name, typeof args === 'string' ? args : JSON.stringify(args));
    }
  }

  public async connect(kickoffPrompt?: string): Promise<void> {
    if (this.session) return;
    this.isManuallyClosed = false;
    this.hasSentKickoff = false;
    this.goAwayTriggered = false;
    if (kickoffPrompt) {
      this.pendingKickoffText = kickoffPrompt;
    }

    try {
      console.log(`[GeminiLive] Connecting session with model: ${this.model}, voice: ${this.voiceName}, enableFunctionCalling: ${this.enableFunctionCalling}, resuming: ${Boolean(this.resumptionHandle)}`);

      const responseModalities =
        this.model === "gemini-3.8-live" || !this.avatarConfig
          ? ["AUDIO" as any]
          : ["VIDEO" as any, "AUDIO" as any];

      const liveConfig: any = {
        responseModalities,
        systemInstruction: { parts: [{ text: this.systemInstruction }] },
        sessionResumption: this.resumptionHandle
          ? { handle: this.resumptionHandle }
          : {},
        realtimeInputConfig: {
          automaticActivityDetection: {
            disabled: false,
            startOfSpeechSensitivity: StartSensitivity.START_SENSITIVITY_LOW,
            endOfSpeechSensitivity: EndSensitivity.END_SENSITIVITY_LOW,
            prefixPaddingMs: 200,
            silenceDurationMs: 1100,
          },
        },
        contextWindowCompression: {
          slidingWindow: {},
        },
        speechConfig: {
          languageCode: this.languageCode,
          voiceConfig: {
            prebuiltVoiceConfig: {
              voiceName: this.voiceName,
            },
          },
        },
        inputAudioTranscription: {
          languageCodes: this.supportedLanguages,
        },
        outputAudioTranscription: {},
      };

      if (this.avatarConfig) {
        liveConfig.avatarConfig = this.avatarConfig;
      }

      // Zero Latency Degradation & Unsupported Model Guard:
      // Thinking level is strictly unsupported for standard Gemini Live audio models (gemini-3.8-live, gemini-2.5-live).
      // Passing thinkingConfig causes Google Live WebSockets to immediately close with code 1007.
      const isThinkingSupported =
        this.model.includes("extended-thinking") ||
        (this.model.includes("thinking") && !this.model.includes("live"));

      if (isThinkingSupported && this.thinkingLevel && this.thinkingLevel !== "minimal" && this.thinkingLevel !== "none") {
        const safeThinkingLevel =
          this.thinkingLevel === "high" || this.thinkingLevel === "medium"
            ? "low"
            : this.thinkingLevel || "low";
        liveConfig.thinkingConfig = {
          thinkingLevel: safeThinkingLevel,
        };
      }

      if (this.enableFunctionCalling) {
        liveConfig.tools = [
          {
            functionDeclarations: [
              {
                name: "write_chalkboard",
                description: "MANDATORY CHALKBOARD TOOL — CALL AT THE VERY START OF YOUR TURN BEFORE SPEAKING so writing streams simultaneously WHILE you explain. Use action='draw_title' for headers, 'draw_note' for intuitions and simple word/balanced equations, 'draw_step' for reasoning lines, 'draw_numerical' for full step-by-step solutions (separate problem/given/formula/substitution/calculation/answer fields), 'draw_table' for side-by-side comparisons, 'draw_flowchart' (Mermaid.js: flowchart TD, cycles, mindmap, stateDiagram-v2) for biological pathways and solving decision trees, 'draw_question' BEFORE posing practice problems, and 'draw_answer_verdict' after evaluating student input.",
                behavior: Behavior.NON_BLOCKING,
                parameters: {
                  type: Type.OBJECT,
                  properties: {
                    action: {
                      type: Type.STRING,
                      enum: [
                        "draw_title",
                        "draw_note",
                        "draw_step",
                        "draw_highlight_box",
                        "draw_question",
                        "draw_answer_verdict",
                        "draw_exam_question",
                        "draw_flowchart",
                        "draw_table",
                        "draw_numerical",
                        "concept_focus",
                        "concept_done",
                        "open_book_page",
                        "close_graph",
                        "set_color",
                      ],
                      description: "The chalkboard action to perform (draw_title, draw_note, draw_step, draw_highlight_box, draw_question, draw_answer_verdict, draw_exam_question, draw_flowchart, draw_table, draw_numerical, open_book_page, close_graph, concept_focus, concept_done, set_color)",
                    },
                    content: {
                      type: Type.STRING,
                      description: "Text, equation, table markup, Mermaid.js diagram, or step-by-step topper layout content. For draw_table: 'Parameter | Entity A | Entity B\\nRow 1 | Val A1 | Val B1'. For draw_flowchart: valid Mermaid.js syntax such as 'flowchart TD\\n  A[\"Sunlight + H₂O\"] --> B[\"Light Reaction (Grana)\"]\\n  B --> C[\"Calvin Cycle (Stroma)\"]' or 'cycle: Step 1 -> Step 2 -> Step 1'. For draw_numerical: write EVERY step (Given -> Formula -> Substitution -> Calculation -> Boxed Answer) cleanly.",
                    },
                    problem: { type: Type.STRING, description: "Numerical solution problem statement." },
                    given: { type: Type.STRING, description: "All given values and units, in a separate field." },
                    formula: { type: Type.STRING, description: "Named formula or theorem, in a separate field." },
                    substitution: { type: Type.STRING, description: "Values substituted into the formula, in a separate field." },
                    calculation: { type: Type.STRING, description: "Every intermediate algebraic and arithmetic step, in a separate field." },
                    answer: { type: Type.STRING, description: "The final answer, in a separate field. Required for numerical solutions." },
                    unit: { type: Type.STRING, description: "Final SI or mathematical unit, when applicable." },
                    page: { type: Type.NUMBER, description: "Optional 1-based textbook PDF page number for action='open_book_page'." },
                    color: {
                      type: Type.STRING,
                      enum: [
                        "white",
                        "primary",
                        "botanical",
                        "green",
                        "coral",
                        "red",
                        "amber",
                        "yellow",
                        "blue",
                        "cyan",
                        "purple",
                        "lavender",
                        "rose",
                      ],
                      description: "Optional chalk color (botanical/green for biology & concepts, coral/red for laws & boxed formulas, blue for physics & derivations, amber/yellow for SI units & highlights, purple for terms, white for standard text).",
                    },
                  },
                  required: ["action"],
                },
              },
              {
                name: "highlight_text",
                description: "LIVE AI HIGHLIGHTER — Invocation Condition: Call while explaining to spotlight critical law names, SI units, balanced equation conditions, or algebraic pivots on the chalkboard and subtitle bar.",
                behavior: Behavior.NON_BLOCKING,
                parameters: {
                  type: Type.OBJECT,
                  properties: {
                    text: {
                      type: Type.STRING,
                      description: "The exact word, formula, or phrase to highlight (e.g. 'Photosynthesis', 'F = ma', 'SI unit: Newton').",
                    },
                    target: {
                      type: Type.STRING,
                      enum: ["both", "chalkboard", "subtitles"],
                      description: "Where to highlight: 'both' (default), 'chalkboard', or 'subtitles'.",
                    },
                    color: {
                      type: Type.STRING,
                      enum: ["amber", "yellow", "cyan", "botanical", "coral"],
                      description: "Chalk marker color.",
                    },
                  },
                  required: ["text"],
                },
              },
              {
                name: "plot_mathematical_graph",
                description: "MULTI-TYPE GRAPH ENGINE — CALL PROACTIVELY AT TURN START WITHOUT WAITING FOR STUDENT TO ASK whenever teaching or solving coordinate geometry (plot BOTH named vertices in points AND connecting sides in segments/polygons), functions/polynomials, kinematics (v-t, s-t, a-t), Ohm's law (V-I), P-V curves, vectors, triangles/circles on a grid, or statistical bars/histograms. Supports formulas, bounded segments, critical points, bars, vectors, polygons, circles, texts, pies, lineSeries, and shadedRegions. ALWAYS connect triangle/polygon vertices via segments or polygons when geometry figures are discussed, supply meaningful intercepts/roots/points, and NEVER plot empty placeholder y = x. The engine auto-labels point coordinates cleanly, so avoid duplicate coordinate text in texts.",
                behavior: Behavior.NON_BLOCKING,
                parameters: {
                  type: Type.OBJECT,
                  properties: {
                    formula: {
                      type: Type.STRING,
                      description: "Primary mathematical formula to plot, e.g. 'x^2 - 4' or '2x + 1' or 'sin(x)'. Never pass meaningless placeholder 'x'.",
                    },
                    formulas: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                      description: "List of 1-3 formula strings or JSON objects with optional fill under curve, e.g. ['2x + 1', '-x + 4'] or ['{\"formula\":\"x^2\",\"filled\":true,\"fillColor\":\"#3B82F6\",\"domain\":[0,3]}'].",
                    },
                    segments: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                      description: "Optional bounded line segments with start and end points, e.g. ['{\"start\": [0, 0], \"end\": [4, 8], \"label\": \"OA\"}'].",
                    },
                    points: {
                      type: Type.STRING,
                      description: "Critical coordinate points with labels, e.g. '(0, -4), (2, 0), (-2, 0)' or JSON point objects.",
                    },
                    domain: {
                      type: Type.STRING,
                      description: "Domain range for x-axis, e.g. '[-5, 5]'",
                    },
                    range: {
                      type: Type.STRING,
                      description: "Range for y-axis, e.g. '[-10, 10]'",
                    },
                    title: {
                      type: Type.STRING,
                      description: "Graph title, e.g. 'Quadratic Parabola: y = x^2 - 4'",
                    },
                    callout: {
                      type: Type.STRING,
                      description: "Key features or annotations, e.g. 'Roots at x = -2, 2 | Minimum at (0, -4)'",
                    },
                    bars: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                      description: "Statistical bar graph or histogram items as JSON strings, e.g. ['{\"label\":\"0-10\",\"height\":5,\"fillColor\":\"#3B82F6\"}','{\"label\":\"10-20\",\"height\":8,\"fillColor\":\"#10B981\"}'].",
                    },
                    vectors: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                      description: "Physics vectors and directional arrows, e.g. ['{\"tail\": [0, 0], \"tip\": [4, 3], \"label\": \"F1 = 5 N\"}'].",
                    },
                    polygons: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                      description: "Cartesian polygons (triangles/quads) with fill as JSON strings, e.g. ['{\"points\":[[0,0],[4,0],[0,3]],\"label\":\"Triangle ABC\",\"fillColor\":\"#10B981\",\"fillOpacity\":0.25}'].",
                    },
                    circles: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                      description: "Circles in Cartesian space as JSON strings, e.g. ['{\"center\":[0,0],\"radius\":5,\"label\":\"r = 5\",\"fillColor\":\"#3B82F6\",\"fillOpacity\":0.15}'].",
                    },
                    texts: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                      description: "Custom text annotations placed on the graph, e.g. ['{\"x\":2,\"y\":3,\"text\":\"Area = 12 sq units\"}'].",
                    },
                    pies: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                      description: "Pie / Donut chart slices as JSON strings, e.g. ['{\"label\":\"Nitrogen\",\"value\":78,\"color\":\"#2563EB\"}','{\"label\":\"Oxygen\",\"value\":21,\"color\":\"#10B981\"}'].",
                    },
                    lineSeries: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                      description: "Discrete multi-point line graph series with optional fill under line, e.g. ['{\"label\":\"Velocity\",\"points\":[[0,0],[2,4],[4,8]],\"filled\":true,\"fillColor\":\"#3B82F6\"}'].",
                    },
                    shadedRegions: {
                      type: Type.ARRAY,
                      items: { type: Type.STRING },
                      description: "Shaded fill regions under or between curves, e.g. ['{\"upperFormula\":\"x^2\",\"lowerFormula\":\"0\",\"domain\":[0,3],\"fillColor\":\"#10B981\",\"fillOpacity\":0.3,\"label\":\"Area\"}'].",
                    },
                    slope: {
                      type: Type.BOOLEAN,
                      description: "Set true to draw an animated slope triangle (Delta y / Delta x) on the primary curve.",
                    },
                    overwrite: {
                      type: Type.BOOLEAN,
                      description: "Set true to overwrite the existing graph on the current page.",
                    },
                  },
                },
              },
              {
                name: "render_svg_diagram",
                description: "CHALKBOARD DIAGRAM TOOL — Invocation Condition: Call on Step 1 when a concept needs an annotated schematic (lab apparatus, ray optics mirrors/lenses, circuits, cell organelles) and image search is not sufficient or as visual fallback. Provide a concise title and detailed what specification; svg is optional.",
                behavior: Behavior.NON_BLOCKING,
                parameters: {
                  type: Type.OBJECT,
                  properties: {
                    title: {
                      type: Type.STRING,
                      description: "Concise academic title (e.g. 'Concave Mirror Ray Diagram', 'Plant Cell Wall')",
                    },
                    what: {
                      type: Type.STRING,
                      description: "Detailed specification of anatomical parts, apparatus, components, arrows, and labels to draw.",
                    },
                    svg: {
                      type: Type.STRING,
                      description: "Optional well-formed XML <svg> element with xmlns='http://www.w3.org/2000/svg'.",
                    },
                    caption: {
                      type: Type.STRING,
                      description: "1-2 sentence pedagogical takeaway highlighting the governing law or anatomical feature.",
                    },
                  },
                  required: ["title"],
                },
              },
              {
                name: "draw_shape",
                description: "GEOMETRY & APPARATUS SHAPE TOOL — Invocation Condition: Call when proving geometric theorems, illustrating mensuration solids, or drawing force/angle/number-line diagrams with exact school units (cm, m, °).",
                behavior: Behavior.NON_BLOCKING,
                parameters: {
                  type: Type.OBJECT,
                  properties: {
                    shape: {
                      type: Type.STRING,
                      enum: [
                        "rectangle",
                        "square",
                        "circle",
                        "ellipse",
                        "triangle",
                        "right_triangle",
                        "parallelogram",
                        "trapezium",
                        "cylinder",
                        "cone",
                        "sphere",
                        "hemisphere",
                        "prism",
                        "pyramid",
                        "cube",
                        "cuboid",
                        "polygon",
                        "number_line",
                        "angle_arc",
                        "line",
                        "arrow",
                      ],
                      description: "The geometric shape to draw",
                    },
                    width: {
                      type: Type.NUMBER,
                      description: "Width in pixels (80 to 720)",
                    },
                    height: {
                      type: Type.NUMBER,
                      description: "Height in pixels (40 to 450)",
                    },
                    radius: {
                      type: Type.NUMBER,
                      description: "Radius in pixels for circle or cylinder (30 to 200)",
                    },
                    label: {
                      type: Type.STRING,
                      description: "Educational formula, dimension callout, or label (e.g. 'Length = 30 cm, Breadth = 15 cm | Area = 450 cm²')",
                    },
                    values: {
                      type: Type.OBJECT,
                      description: "Custom dimension and angle values using school units (cm, m, °), NEVER pixels.",
                    },
                    overwrite: {
                      type: Type.BOOLEAN,
                      description: "Set true to update the existing shape on the current page.",
                    },
                    color: {
                      type: Type.STRING,
                      enum: [
                        "botanical",
                        "coral",
                        "blue",
                        "amber",
                        "purple",
                        "white",
                      ],
                      description: "Chalk stroke color",
                    },
                    fillColor: {
                      type: Type.STRING,
                      description: "Optional background fill color",
                    },
                  },
                  required: ["shape"],
                },
              },
              {
                name: "open_interactive_simulation",
                description: "3D GEOMETRY SIMULATION — Invocation Condition: Call when teaching 3D solids (cylinder, cone, sphere, frustum, prism) or cross-section slices that benefit from spatial rotation. Set update=true to adjust sliders/values of an open simulation in real time.",
                behavior: Behavior.NON_BLOCKING,
                parameters: {
                  type: Type.OBJECT,
                  properties: {
                    sceneType: {
                      type: Type.STRING,
                      enum: [
                        "geometry_3d",
                        "geometry_cross_section",
                      ],
                      description: "The 3D geometric simulation scene ('geometry_3d' or 'geometry_cross_section')",
                    },
                    title: {
                      type: Type.STRING,
                      description: "Custom title for the 3D model simulation",
                    },
                    parameters: {
                      type: Type.OBJECT,
                      description: "Dynamic simulation parameters (e.g. { shape: 'cylinder', radius: 4, height: 8 })",
                    },
                    update: {
                      type: Type.BOOLEAN,
                      description: "Set true to update parameters/title of the currently open 3D simulation without reopening.",
                    },
                  },
                  required: ["sceneType"],
                },
              },
              {
                name: "conclude_and_open_quiz",
                description: "END-OF-CHAPTER QUIZ — Invocation Condition: Call ONLY when ALL concepts in the module roadmap have been fully taught, solved, and verified. Writes the final synthesis summary and opens the 10-MCQ evaluation.",
                behavior: Behavior.NON_BLOCKING,
                parameters: {
                  type: Type.OBJECT,
                  properties: {
                    summary: {
                      type: Type.STRING,
                      description: "Chapter synthesis summary covering all key laws, theorems, formulas, and reactions taught",
                    },
                  },
                  required: ["summary"],
                },
              },
              {
                name: "concept_completed",
                description: "CONCEPT ADVANCEMENT — Invocation Condition: Call ONLY after the student resolves the Stage 5/6 checkpoint question OR explicitly asks to move to the next concept. NEVER call this tool when the student asks a question, raises a doubt, says they don't understand, or asks to explain again. Stay on the current concept and resolve doubts thoroughly.",
                behavior: Behavior.NON_BLOCKING,
                parameters: {
                  type: Type.OBJECT,
                  properties: {
                    conceptName: {
                      type: Type.STRING,
                      description: "The name of the concept that was just mastered.",
                    },
                  },
                  required: ["conceptName"],
                },
              },
              {
                name: "search_and_show_image",
                description: "IMAGE SEARCH VISUAL — Invocation Condition: Call on Step 1 of visual Science/Physics/Chemistry/Biology concepts (or when the student requests another diagram) using concise 2-5 word academic keywords (e.g. 'human heart chambers diagram', 'concave mirror ray diagram').",
                behavior: Behavior.NON_BLOCKING,
                parameters: {
                  type: Type.OBJECT,
                  properties: {
                    query: {
                      type: Type.STRING,
                      description: "Concise 2-5 word academic diagram query (e.g. 'concave mirror ray diagram' or 'plant cell organelles diagram').",
                    },
                    title: {
                      type: Type.STRING,
                      description: "Title for the chalkboard image card",
                    },
                    caption: {
                      type: Type.STRING,
                      description: "Key educational note or legend",
                    },
                  },
                  required: ["query", "title"],
                },
              },
              {
                name: "search_and_show_video",
                description: "ANIMATED VIDEO VISUAL — Invocation Condition: Call when a student expresses confusion, asks for a video, or needs dynamic motion visualization (mechanism, reaction, physical phenomenon). Do NOT auto-play videos at Step 1 before the image/intuition check.",
                behavior: Behavior.NON_BLOCKING,
                parameters: {
                  type: Type.OBJECT,
                  properties: {
                    query: {
                      type: Type.STRING,
                      description: "Video search query requesting an animated short video showing animation to understand the concept (e.g. 'animated short video showing animation to understand electromagnetic induction').",
                    },
                    title: {
                      type: Type.STRING,
                      description: "Title for the demonstration video card",
                    },
                    description: {
                      type: Type.STRING,
                      description: "Brief 1-line description of what the animation demonstrates",
                    },
                  },
                  required: ["query", "title"],
                },
              },
              {
                name: "get_board_content",
                description: "BOARD INSPECTOR — Invocation Condition: Call whenever the student refers to what is on the board, after an interruption, or before continuing multi-part problems to verify what steps are already written.",
                behavior: Behavior.NON_BLOCKING,
                parameters: {
                  type: Type.OBJECT,
                  properties: {},
                },
              },
              {
                name: "plan_teaching_move",
                description: "DIAGNOSTIC CO-PILOT — Invocation Condition: Call when the student is confused, gives a wrong answer, asks a doubt, or studies multi-step Class 9-12 proofs/numericals. Returns verified math/science numbers, everyday intuition, and chalkboard steps.",
                behavior: Behavior.NON_BLOCKING,
                parameters: {
                  type: Type.OBJECT,
                  properties: {
                    questionOrTopic: {
                      type: Type.STRING,
                      description: "The current concept, theorem, reaction, or exercise question being taught.",
                    },
                    studentMessage: {
                      type: Type.STRING,
                      description: "What the student just said, asked, or answered.",
                    },
                    struggleCount: {
                      type: Type.NUMBER,
                      description: "How many times the student has been stuck on this concept (0, 1, 2...).",
                    },
                  },
                  required: ["questionOrTopic", "studentMessage"],
                },
              },
            ],
          },
        ];
      }

      const dispatchToolCalls = async (calls: any[]) => {
        const responses: any[] = [];
        const isExtendedThinking = this.model.includes("extended-thinking");
        for (const call of calls) {
          if (!call.id || this.executedToolCallIds.has(call.id)) {
            continue;
          }
          this.turnToolCallsExecuted++;
          const toolResult = await this.handleSingleToolCall(call.name, call.args || {}, call.id);
          const responsePayload: Record<string, any> = (toolResult && typeof toolResult === 'object') ? { ...toolResult } : { result: "ok" };
          const statusStr = String(responsePayload?.status || '').toLowerCase();
          const isBlockedOrRejected =
            statusStr.startsWith('blocked') ||
            statusStr === 'denied' ||
            statusStr === 'rejected';
          const isSkippedOrIgnored =
            statusStr.startsWith('skipped') ||
            statusStr === 'ignored_empty';
          const isIncompleteOrFailed =
            statusStr.startsWith('incomplete') ||
            statusStr.startsWith('failed') ||
            statusStr === 'error';
          if (statusStr.startsWith('blocked')) {
            this.lastTurnHadBlockedToolCall = true;
          }
          if (isBlockedOrRejected) {
            const steer = "\n\n<INSTRUCTION>Action blocked: remain on the current concept/page, answer the student's doubt or wait cleanly for their answer, and write step-by-step support on the board instead of advancing.</INSTRUCTION>";
            responsePayload.reason = `${responsePayload.reason || responsePayload.result || "Action blocked."}${steer}`;
          } else if (isSkippedOrIgnored) {
            const steer = "\n\n<INSTRUCTION>Duplicate or empty board write skipped: continue with the next missing derivation step (Substitution, Calculation, Boxed Answer) or next teaching beat without repeating exact text.</INSTRUCTION>";
            responsePayload.reason = `${responsePayload.reason || responsePayload.result || "Skipped duplicate/empty."}${steer}`;
          } else if (isIncompleteOrFailed) {
            this.lastTurnHadBlockedToolCall = true;
            const steer = "\n\n<INSTRUCTION>The chalkboard rejected an incomplete or failed solution. Fill every missing field, retry the board write, and do not say the problem is solved until the complete worked solution appears.</INSTRUCTION>";
            responsePayload.reason = `${responsePayload.reason || responsePayload.result || "Board write incomplete."}${steer}`;
          }
          const isQuestionTool = (
            (call.name === 'write_chalkboard' || call.name === 'write_chalkboardd') &&
            (call.args?.action === 'draw_question' || call.args?.action === 'draw_exam_question')
          ) || call.name === 'draw_question' || call.name === 'draw_exam_question';
          const isSilentBoardOrVisualTool = [
            'write_chalkboard',
            'write_chalkboardd',
            'write_board',
            'chalkboard',
            'whiteboard',
            'draw_chalkboard',
            'draw_board',
            'plot_mathematical_graph',
            'draw_shape',
            'highlight_text',
            'render_svg_diagram',
            'search_and_show_image',
            'search_and_show_video',
            'open_interactive_simulation',
            'update_interactive_simulation',
            'concept_completed',
            'close_graph',
          ].includes(call.name);
          const isOpenBookCall =
            (call.name === 'write_chalkboard' || call.name === 'write_chalkboardd') &&
            String(call.args?.action || '').toLowerCase() === 'open_book_page';
          // Blocked / incomplete / failed writes and open_book_page carry data/steers the model must act on,
          // so they are never silenced (SILENT means "ignore for now").
          const needsCorrection = isBlockedOrRejected || isIncompleteOrFailed;
          const shouldRespondSilently =
            !needsCorrection &&
            !isOpenBookCall &&
            (
              isQuestionTool ||
              (isSilentBoardOrVisualTool && !isSkippedOrIgnored) ||
              this.isStudentMicMuted ||
              this.awaitingStudentAnswer
            );

          responses.push({
            id: call.id,
            name: call.name,
            response: {
              ...responsePayload,
              scheduling: shouldRespondSilently
                ? FunctionResponseScheduling.SILENT
                : (!isExtendedThinking ? FunctionResponseScheduling.WHEN_IDLE : undefined),
            },
          });
        }
        if (responses.length > 0 && this.isSocketOpen()) {
          try {
            this.session.sendToolResponse({ functionResponses: responses });
          } catch (e) {
            console.warn("[GeminiLive] Failed to send tool response:", e);
          }
        }
      };

      const sessionCallbacks = {
        onopen: () => {
          console.log("[GeminiLive] WebSocket TCP connection open; awaiting setupComplete...");
        },
        onmessage: (msg: any) => {
           // Session resumption token updates & GoAway pre-emptive disconnect notice
           if (msg.sessionResumptionUpdate) {
             const update = msg.sessionResumptionUpdate;
             if (update.resumable && update.newHandle) {
               this.resumptionHandle = update.newHandle;
               this.callbacks.onSessionResumptionUpdate?.(update.newHandle, true);
             }
           }
           if (msg.goAway && !this.goAwayTriggered) {
             this.goAwayTriggered = true;
             const timeLeftStr = String(msg.goAway.timeLeft || "");
             const secMatch = timeLeftStr.match(/([\d.]+)s/);
             const timeLeftMs = secMatch ? Math.round(parseFloat(secMatch[1]) * 1000) : 10000;
             console.warn(`[GeminiLive] Server sent goAway (timeLeft=${timeLeftStr || 'unknown'}). Triggering pre-emptive transparent reconnect...`);
             this.callbacks.onGoAway?.(timeLeftMs);
           }

           const content = msg.serverContent;
           
           // Server Voice Activity Detection (VAD) events
           const isVoiceActivityStart = msg.voiceActivity?.voiceActivityType === "ACTIVITY_START" || msg.voiceActivity?.type === "ACTIVITY_START";
           if (isVoiceActivityStart) {
              this.callbacks.onUserSpeechStart?.();
           }

           // Handle root tool calls for chalkboard writing, visual stage, and dedicated tools
           if (msg.toolCall && msg.toolCall.functionCalls) {
             void dispatchToolCalls(msg.toolCall.functionCalls);
           }

           if (!content) return;

           if (content.interrupted) {
             this.isModelGenerating = false;
             this.turnToolCallsExecuted = 0;
             this.turnHasSolutionOrStepWrite = false;
             this.turnHasFormulaBoardWrite = false;
             this.turnHasQuestionWrite = false;
             this.turnEmittedAudio = false;
             this.lastTurnHadBlockedToolCall = false;
             this.turnTeacherTranscriptText = "";
             this.solvedProblemsInTurn = [];
             this.silentTurnNudgeCount = 0;
             this.pendingBoardContext = null;
             this.callbacks.onInterrupted();
             return;
           }
           
           // Transcripts extraction (supports single-letter MCQ A-D and preserves wait-for-me lock)
           const processIncomingUserTranscript = (rawSpoken: string) => { const userSpoken = stripSpeechControlArtifacts(rawSpoken);
             if (!isSubstantiveUserSpeech(userSpoken)) return;
             const normalizedEcho = userSpoken.trim().toLowerCase().replace(/[^a-z0-9\s]/g, '').trim();
             const isBriefNoiseOrFiller = /^(?:hm+|uh+|um+|ah+|er+|mm+|oh+|ok+|so|the|and|a|i)$/.test(normalizedEcho);
             const arrivedRightAfterQuestion = this.awaitingStudentAnswer && this.questionAskedAt > 0 && (Date.now() - this.questionAskedAt < 650);
             if (arrivedRightAfterQuestion || (this.awaitingStudentAnswer && isBriefNoiseOrFiller)) {
               console.log(`[GeminiLive] Ignored echo/filler user ASR while awaiting student answer: "${userSpoken}"`);
               return;
             }
             if (!isWaitOrMoreTimeRequest(userSpoken) && !isBoardOrGraphAdjustmentRequest(userSpoken)) {
               this.awaitingStudentAnswer = false;
               this.solvedProblemsInTurn = [];
             }
             this.recentTranscriptHistory = [...this.recentTranscriptHistory.slice(-5), { sender: "user", text: userSpoken.trim() }];
             this.callbacks.onTranscript(userSpoken, "user");
           };
           if (content.inputTranscription && content.inputTranscription.text) {
             processIncomingUserTranscript(content.inputTranscription.text);
           }
           if (content.inputTranscription && content.inputTranscription.parts) {
             for (const part of content.inputTranscription.parts) {
               if (part.text) {
                 processIncomingUserTranscript(part.text);
               }
             }
           }
           
           let hasTeacherTranscript = false;
           if (content.outputTranscription && content.outputTranscription.text) {
             const cleaned = stripSpeechControlArtifacts(this.extractAndExecuteEmbeddedToolCalls(content.outputTranscription.text) || '');
             if (cleaned) {
               this.turnTeacherTranscriptText += ` ${cleaned}`;
               this.callbacks.onTranscript(cleaned, "teacher");
             }
             hasTeacherTranscript = true;
           } else if (content.outputTranscription && content.outputTranscription.parts) {
             for (const part of content.outputTranscription.parts) {
               if (part.text) {
                 const cleaned = stripSpeechControlArtifacts(this.extractAndExecuteEmbeddedToolCalls(part.text) || '');
                 if (cleaned) {
                   this.turnTeacherTranscriptText += ` ${cleaned}`;
                   this.callbacks.onTranscript(cleaned, "teacher");
                   hasTeacherTranscript = true;
                 }
               }
             }
           }

           // Incoming audio, video frames, or text model turns
           if (content.modelTurn && content.modelTurn.parts) {
             this.isModelGenerating = true;
             const partFunctionCalls: any[] = [];
             for (const part of content.modelTurn.parts) {
               if (part.inlineData && part.inlineData.data) {
                 this.turnEmittedAudio = true;
                 this.silentTurnNudgeCount = 0;
                 const mime = part.inlineData.mimeType || "audio/pcm;rate=24000";
                 if (mime.startsWith("video/") || mime.startsWith("image/")) {
                   // Native Gemini 3.8 Live Avatar video frame streaming
                   this.callbacks.onVideoData?.(part.inlineData.data, mime);
                 } else {
                   const pcm16 = this.base64ToInt16(part.inlineData.data);
                   this.callbacks.onAudioData(pcm16, 24000); // SDK returns 24kHz
                 }
               }
               // Deliver model turn text if it contains chalkboard bracket tags or if no audio transcript was emitted
               if (part.text) {
                 const cleaned = stripSpeechControlArtifacts(this.extractAndExecuteEmbeddedToolCalls(part.text) || '');
                 if (cleaned && (part.text.includes("[") || part.text.includes("write_chalkboard") || part.text.includes("write_chalkboardd") || !hasTeacherTranscript)) {
                   this.turnTeacherTranscriptText += ` ${cleaned}`;
                   this.callbacks.onTranscript(cleaned, "teacher");
                 }
               }
               if (part.functionCall) {
                 partFunctionCalls.push(part.functionCall);
               }
             }
             if (partFunctionCalls.length > 0) {
               void dispatchToolCalls(partFunctionCalls);
             }
           }

           const currentStatus = content.interactionStatus || msg.interactionStatus;
           const isTurnDone = Boolean(content.turnComplete || currentStatus === "IDLE");
           if (isTurnDone && currentStatus !== "IN_PROGRESS") {
             this.isModelGenerating = false;
             if (this.turnTeacherTranscriptText.trim()) {
               this.recentTranscriptHistory = [...this.recentTranscriptHistory.slice(-5), { sender: "teacher", text: this.turnTeacherTranscriptText.trim() }];
             }
             const spokenWordCount = this.turnTeacherTranscriptText.trim().split(/\s+/).filter(Boolean).length;
             const isSilentStateTransition = [
               "concept_completed",
               "concept_done",
               "next_concept",
               "advance_concept",
               "concept_focus",
               "close_graph",
               "clear_board",
               "start_quiz",
               "open_quiz",
             ].includes(this.lastExecutedToolAction || "");
             const suppressSilenceNudge =
               this.disableAutoNudges ||
               this.lastTurnHadBlockedToolCall ||
               isSilentStateTransition ||
               Date.now() - this.suppressedSilenceNudgeTurnAt < 2500;
             if (
               this.turnToolCallsExecuted > 0 &&
               !this.turnEmittedAudio &&
               !suppressSilenceNudge &&
               this.isSocketOpen() &&
               this.silentTurnNudgeCount < 2 &&
               !this.isStudentMicMuted &&
               !this.awaitingStudentAnswer
             ) {
               this.silentTurnNudgeCount++;
               const isQuestionTool = this.lastExecutedToolAction === "draw_question" || this.lastExecutedToolAction === "draw_exam_question";
               const nudgePrompt = isQuestionTool
                 ? "Please read the question out loud to the student, then stop speaking and wait silently for their answer. Do NOT reveal or solve the question!"
                 : "Please continue speaking and explaining out loud now.";
               console.log(`[GeminiLive] Turn ended with chalkboard tool calls (${this.lastExecutedToolAction}) but zero audio. Prompting spoken delivery automatically...`);
               try {
                 this.session?.sendClientContent({
                   turns: [{ role: "user", parts: [{ text: nudgePrompt }] }],
                   turnComplete: true,
                 });
               } catch {}
             } else {
             const spokenLower = this.turnTeacherTranscriptText.trim();
             const isPureUnderstandingCheck =
               /\b(?:did\s+you\s+(?:follow|understand|get)|does\s+that\s+make\s+sense|is\s+that\s+clear|got\s+it\??|understood\??|are\s+you\s+ready|shall\s+we\s+(?:move|continue)|any\s+(?:doubts?|questions?))\b/i.test(spokenLower);
             const hasExplicitProblemPrompt =
               /\b(?:your\s+turn|try\s+(?:this|solving|finding|calculating|plotting)|give\s+it\s+a\s+try|solve\s+(?:this|it)\s*(?:first|now)?|work\s+out|calculate\s+the|find\s+the\s+(?:distance|length|value|area|slope|coordinates|midpoint|ratio|perimeter|equation)|what\s+(?:is|are|would\s+be|will\s+be)\s+(?:the\s+)?(?:distance|length|value|area|coordinates|midpoint|sum|product|result))\b/i.test(spokenLower);
             const endsWithNonCheckQuestion = /\?\s*$/.test(spokenLower) && spokenWordCount >= 6 && !isPureUnderstandingCheck;
             const spokeQuestionWithoutBoardWrite =
               this.turnEmittedAudio &&
               !this.turnHasQuestionWrite &&
               !this.turnHasSolutionOrStepWrite &&
               (hasExplicitProblemPrompt || endsWithNonCheckQuestion);

             if (spokeQuestionWithoutBoardWrite && !suppressSilenceNudge && !this.isStudentMicMuted) {
               this.awaitingStudentAnswer = true;
               this.questionAskedAt = Date.now();
               if (this.isSocketOpen() && this.silentBoardNudgeCount < 2) {
                 this.silentBoardNudgeCount++;
                 console.log(`[GeminiLive] Tutor spoke a question (${spokenWordCount} words) without draw_question. Locking Answer Gate & requesting silent board write...`);
                 try {
                   this.session?.sendClientContent({
                     turns: [{
                       role: "user",
                       parts: [{
                         text: "[SILENT QUESTION BOARD SYNC — ZERO AUDIO]: You just asked a question verbally without writing it on the board. Immediately call write_chalkboard(action='draw_question', content='<concise exact question>') (and plot_mathematical_graph if geometry/coordinates apply). Do NOT speak aloud, do NOT reveal hints or steps, and wait silently for the student.",
                       }],
                     }],
                     turnComplete: true,
                   });
                 } catch {}
               }
             } else {
             const spokeSolutionStepsOrFormula =
               /[=√∛→⇌]/.test(spokenLower) ||
               /\b(?:given\s+that|formula|substitute|substituting|therefore|hence|step\s+\d|square\s+root|squared|cubed|equals|is\s+equal\s+to|divided\s+by|multiplied\s+by|theorem|law\s+of|equation|si\s+unit|barabar|sutra)\b/i.test(spokenLower);
             if (
               this.turnEmittedAudio &&
               !suppressSilenceNudge &&
               this.isSocketOpen() &&
               this.silentBoardNudgeCount < 2 &&
               !this.isStudentMicMuted &&
               !this.awaitingStudentAnswer &&
               !this.turnHasQuestionWrite &&
               (
                 (this.turnToolCallsExecuted === 0 && spokenWordCount >= 10) || (!this.turnHasSolutionOrStepWrite && !this.turnHasQuestionWrite && spokenWordCount >= 14) ||
                 (spokeSolutionStepsOrFormula && !this.turnHasFormulaBoardWrite && !this.turnHasQuestionWrite && spokenWordCount >= 10)
               )
             ) {
               this.silentBoardNudgeCount++;
               const reminderText =
                 this.turnToolCallsExecuted === 0
                   ? "[SILENT BOARD SYNC]: Call write_chalkboard RIGHT NOW to mirror what you just explained (and search_and_show_image / plot_mathematical_graph if appropriate for the subject). Do NOT repeat your full spoken explanation aloud unless asking a brief check question."
                   : "[SILENT BOARD SYNC]: Call write_chalkboard(action='draw_step' or 'draw_numerical') RIGHT NOW to write Given -> Formula -> Substitution -> Calculation -> Boxed Answer clearly on the board without repeating the whole speech aloud.";
               console.log(`[GeminiLive] Turn (${spokenWordCount} words, tools=${this.turnToolCallsExecuted}, formulaWrite=${this.turnHasFormulaBoardWrite}) missed board step sync. Triggering reminder...`);
               try {
                 this.session?.sendClientContent({
                   turns: [
                     {
                       role: "user",
                       parts: [
                         {
                           text: reminderText,
                         },
                       ],
                     },
                   ],
                   turnComplete: true,
                 });
               } catch {}
             }
             }
             }
             this.turnToolCallsExecuted = 0;
             this.turnHasSolutionOrStepWrite = false;
             this.turnHasFormulaBoardWrite = false;
             this.turnHasQuestionWrite = false;
             this.turnEmittedAudio = false;
             this.lastTurnHadBlockedToolCall = false;
             this.turnTeacherTranscriptText = "";
             this.solvedProblemsInTurn = [];
             this.callbacks.onTurnComplete();
             this.pendingBoardContext = null;
           }
        },
        onerror: (err: any) => {
          if (!this.isManuallyClosed) {
            console.error("[GeminiLive] Connection error:", err);
            this.callbacks.onError(new Error(err.message || "Connection to Gemini Live was interrupted."));
          }
        },
        onclose: (event: any) => {
          this.isConnected = false;
          this.hasSentKickoff = false;
          this.session = null;
          console.log(`[GeminiLive] WebSocket closed: code=${event?.code}, reason=${event?.reason || '(none)'}, wasClean=${event?.wasClean}`);
          if (event?.reason?.toLowerCase().includes("thinking") || (event?.code === 1007 && event?.reason?.includes("Thinking"))) {
            console.warn(`[GeminiLive] WebSocket closed due to unsupported thinking config (${event?.reason}). Permanently clearing thinkingLevel for all reconnects.`);
            this.thinkingLevel = "";
          }
          if (!this.isManuallyClosed) {
             this.callbacks.onClose(event as CloseEvent);
          }
        }
      };

      try {
        this.session = await this.ai.live.connect({
          model: this.model,
          config: liveConfig,
          callbacks: sessionCallbacks,
        });
        // Generic kickoff removed. The session will now await the user-provided dynamic kickoff.
        if (!this.hasSentKickoff) {
          // No hardcoded greeting.
        }
      } catch (connectError: any) {
        if (liveConfig.thinkingConfig && !this.model.includes("extended-thinking")) {
          console.warn("[GeminiLive] Thinking config rejected by endpoint. Instant fallback without thinkingConfig for zero-latency audio streaming:", connectError);
          delete liveConfig.thinkingConfig;
          try {
            this.session = await this.ai.live.connect({
              model: this.model,
              config: liveConfig,
              callbacks: sessionCallbacks,
            });
            return;
          } catch (noThinkingErr) {
            console.warn("[GeminiLive] Standard connection retry with thinking disabled failed, cascading to next fallback:", noThinkingErr);
          }
        }
        if (this.model.includes("extended-thinking")) {
          console.warn("[GeminiLive] Extended thinking live model unavailable or rejected. Self-healing fallback to standard gemini-3.8-live:", connectError);
          this.model = "gemini-3.8-live";
          delete liveConfig.thinkingConfig;
          try {
            this.session = await this.ai.live.connect({
              model: this.model,
              config: liveConfig,
              callbacks: sessionCallbacks,
            });
          } catch (retryError: any) {
            if (this.avatarConfig) {
              console.warn("[GeminiLive] Native video avatar modality rejected. Fallback to audio stream:", retryError);
              this.avatarConfig = undefined;
              liveConfig.responseModalities = ["AUDIO" as any];
              delete liveConfig.avatarConfig;
              this.session = await this.ai.live.connect({
                model: this.model,
                config: liveConfig,
                callbacks: sessionCallbacks,
              });
            } else {
              throw retryError;
            }
          }
        } else if (this.avatarConfig) {
          console.warn("[GeminiLive] Native video avatar modality rejected or unsupported by current endpoint/credentials. Self-healing fallback to high-fidelity audio stream:", connectError);
          this.avatarConfig = undefined;
          liveConfig.responseModalities = ["AUDIO" as any];
          delete liveConfig.avatarConfig;
          this.session = await this.ai.live.connect({
            model: this.model,
            config: liveConfig,
            callbacks: sessionCallbacks,
          });
        } else {
          throw connectError;
        }
      }

      this.isConnected = true;
      console.log("[GeminiLive] Handshake verified and session ready.");
      this.callbacks.onSetupComplete();

      if (this.pendingKickoffText && !this.hasSentKickoff && !this.resumptionHandle) {
        setTimeout(() => this.sendKickoff(this.pendingKickoffText!), 500);
      }
    } catch (err: any) {
      console.error("[GeminiLive] Connection error during setup:", err);
      this.callbacks.onError(new Error(`Connection failed: ${err.message}`));
    }
  }

  public sendKickoff(text: string): void {
    if (this.hasSentKickoff) {
      console.log("[GeminiLive] Kickoff already dispatched, ignoring repeat.");
      return;
    }
    if (!this.session) {
      console.log("[GeminiLive] Queued kickoff prompt while session connects.");
      this.pendingKickoffText = text;
      return;
    }
    // Note: GreenChalkboard.goToPage already manages the clean concept page title.
    // Never write internal kickoff control headers onto the chalkboard.

    // Use sendClientContent with a user-role turn to trigger the model to respond with audio speech.
    // If reconnecting after a dropped handle, inject compact recent conversation + board state so tutor never forgets context.
    let kickoffInstruction = (text.includes('[SESSION START') || text.includes('[SESSION RECONNECTED]') || text.includes('Speak FIRST') || text.includes('write_chalkboard'))
      ? text
      : `The student has just joined the class. The topic is: ${text}. Begin the class NOW by warmly greeting the student and immediately starting to teach. You MUST speak your greeting and explanation aloud (produce audio) AND write key points on the chalkboard simultaneously. Start speaking immediately.`;

    if (text.includes('[SESSION RECONNECTED]')) {
      const historyBlock = this.recentTranscriptHistory.length > 0
        ? `\n[RECENT CONVERSATION BEFORE RECONNECT]:\n${this.recentTranscriptHistory.map(t => `${t.sender === 'user' ? 'Student' : 'Tutor'}: ${t.text}`).join('\n')}`
        : '';
      const boardBlock = this.latestBoardState ? `\n[CURRENT_BOARD_STATE]:\n${this.latestBoardState}` : '';
      const muteNote = this.isStudentMicMuted || this.awaitingStudentAnswer
        ? `\nIMPORTANT: The student is currently thinking/muted or solving an active question. Give a tiny 1-sentence encouraging reassurance or stay ready without solving their question or advancing concepts.`
        : '';
      kickoffInstruction = `${text}${historyBlock}${boardBlock}${muteNote}`;
    }

    try {
      this.session.sendClientContent({
        turns: [{ role: "user", parts: [{ text: kickoffInstruction }] }],
        turnComplete: true,
      });
      console.log("[GeminiLive] Kickoff instruction dispatched via sendClientContent.");
    } catch (err) {
      console.error("[GeminiLive] Failed to send kickoff via sendClientContent:", err);
      // Fallback: try sendRealtimeInput with text
      try {
        this.session.sendRealtimeInput({ text: kickoffInstruction });
        console.log("[GeminiLive] Kickoff fallback dispatched via sendRealtimeInput.");
      } catch (fallbackErr) {
        console.error("[GeminiLive] Failed to send kickoff via sendRealtimeInput:", fallbackErr);
      }
    }
    this.hasSentKickoff = true;
  }

  private lastSentBoardContextHash: string = '';
  private latestBoardState: string = '';

  public sendTextMessage(text: string): void {
    if (!this.isSocketOpen() || !text?.trim()) return;
    const rawTrimmed = text.trim();
    const isInternalDirective = rawTrimmed.startsWith('[');
    if (!isInternalDirective) {
      this.awaitingStudentAnswer = false;
      this.recentTranscriptHistory = [...this.recentTranscriptHistory.slice(-5), { sender: "user", text: rawTrimmed }];
    } else if (
      (this.isStudentMicMuted || this.awaitingStudentAnswer) &&
      /^\[(?:PEDAGOGICAL|EXERCISE|BOARD SYNC)/i.test(rawTrimmed)
    ) {
      console.log("[GeminiLive] Suppressed background guard directive while student is muted or solving active question.");
      return;
    } else if (/^\[(?:PEDAGOGICAL|TRANSITION|STUDENT QUESTION|STUDENT REQUEST|EXERCISE|CURRENT_BOARD)/i.test(rawTrimmed)) {
      this.suppressedSilenceNudgeTurnAt = Date.now();
    }
    try {
      let messageToSend = rawTrimmed;
      const currentStage = this.pedagogicalStateManager?.getStage?.() || 'REAL_LIFE_INTUITION';
      if (!messageToSend.includes('[TEACHING STATE') && !messageToSend.includes('[SESSION START')) {
        messageToSend = `[TEACHING STATE: Stage = ${currentStage} | VOICE LOCK: ${this.voiceName} (${this.languageCode}) — keep exact same voice & write key points/steps on chalkboard with write_chalkboard]\n${messageToSend}`;
      }
      if (
        this.latestBoardState &&
        !messageToSend.includes('[CURRENT_BOARD_STATE]') &&
        this.lastSentBoardContextHash !== this.latestBoardState
      ) {
        this.lastSentBoardContextHash = this.latestBoardState;
        messageToSend = `[CURRENT_BOARD_STATE]\n${this.latestBoardState}\n[CONTINUATION MANDATE: The notes and diagrams above are ALREADY VISIBLE on the student's chalkboard. Continue teaching directly without duplicating.]\n\n${messageToSend}`;
      }

      console.log("[GeminiLive] Dispatching text turn to model:", messageToSend.slice(0, 100));
      this.session.sendClientContent({
        turns: [
          {
            role: "user",
            parts: [{ text: messageToSend }],
          },
        ],
        turnComplete: true,
      });
    } catch (err) {
      console.warn("[GeminiLive] Failed to send text message via sendClientContent, trying sendRealtimeInput fallback:", err);
      if (!this.isSocketOpen()) return;
      try {
        this.session.sendRealtimeInput({ text: text.trim() });
      } catch (fallbackErr) {
        console.warn("[GeminiLive] Failed to send text fallback:", fallbackErr);
      }
    }
  }

  public sendAudioChunk(base64Chunk: string): void {
    if (!this.isSocketOpen()) return;
    try {
      this.session.sendRealtimeInput({
        audio: {
          mimeType: "audio/pcm;rate=16000",
          data: base64Chunk,
        }
      });
    } catch (err) {
      console.warn("Failed to send audio chunk", err);
    }
  }

  public sendAudioStreamEnd(): void {
    if (!this.isSocketOpen()) return;
    try {
      this.session.sendRealtimeInput({ audioStreamEnd: true });
    } catch (err) {
      console.warn("Failed to send audioStreamEnd", err);
    }
  }

  public sendTurnComplete(): void {
    if (!this.isSocketOpen()) return;
    try {
      this.session.sendClientContent({ turnComplete: true });
    } catch (err) {
      console.warn("Failed to send turnComplete", err);
    }
  }

  public sendBoardContext(summaryText: string): void {
    if (!summaryText?.trim()) return;
    // Block disruptive system notices from being injected as user turns
    if (summaryText.includes('[SYSTEM NOTICE:') || summaryText.includes('SYSTEM NOTICE')) {
      return;
    }
    const trimmed = summaryText.trim();
    this.latestBoardState = trimmed;
  }

  private base64ToInt16(base64: string): Int16Array {
    const binary = window.atob(base64);
    const bytes = new Uint8Array(binary.length);
    for (let i = 0; i < binary.length; i++) {
      bytes[i] = binary.charCodeAt(i);
    }
    return new Int16Array(bytes.buffer);
  }

  public disconnect(options?: { preserveResumption?: boolean }): void {
    void this.pendingBoardContext;
    void this.isModelGenerating;
    this.isManuallyClosed = true;
    this.isConnected = false;
    this.hasSentKickoff = false;
    this.pendingKickoffText = null;
    if (!options?.preserveResumption) {
      this.resumptionHandle = null;
    }
    if (this.session) {
      try {
        this.session.close();
      } catch (err) {}
      this.session = null;
    }
  }
}
