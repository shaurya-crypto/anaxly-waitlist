export type DemoLanguage = 'Hinglish' | 'English' | 'Hindi'

export const FIXED_DEMO_VOICE = 'Leda'
export const DEMO_DURATION_SECONDS = 420

export const SESSION_1_DATA = {
  topicId: 'maths_ch13_session_2' as const,
  classLevel: 'Class 9',
  board: 'CBSE',
  subject: 'Mathematics',
  term: 'Final-Term',
  ncertPdfFilename: 'iemh205.pdf',
  boardWeightageMarks: 8,
  chapterNumber: 13,
  chapterTitle: 'Two Variables, One Line',
  sessionLabel: 'Session 2 of 3',
  moduleTitle: 'Session 2: Pairs of Linear Equations — Substitution, Elimination & Consistency Ratios',
  shortTitle: 'Two Variables, One Line · Session 2',
  description:
    'Modelling real-life situations as pairs of linear equations from the very basics, solving step by step by Substitution and Elimination, and predicting unique, infinite, or no solutions.',
  subtopics: [
    '13.4 Modelling Pairs of Linear Equations (Paratha-Dahi, Tickets, Taxi Fares)',
    '13.5.1 Substitution Method (Reducing Two Variables to One)',
    'Elimination Method (Equalising Coefficients & Adding/Subtracting)',
    'Algebraic Consistency Conditions via Ratios a₁÷a₂, b₁÷b₂, c₁÷c₂',
  ],
  keyConcepts: [
    'Translating Contextual Constraints into Linear Equation Pairs',
    'Solving Systems by Substitution Method',
    'Solving Systems by Elimination Method',
    'Coefficient Ratio Rules for Unique, Infinite & No Solutions',
  ],
  successCriteria:
    'Student understands what an equation and a variable mean from scratch, frames equation pairs from everyday stories, solves using Substitution and Elimination without sign errors, and predicts solution counts from ratios.',
  commonMisconceptions: [
    'Substituting the isolated variable back into the SAME equation it came from (yielding 0 = 0 instead of solving).',
    'Forgetting to multiply the RHS constant term when scaling an equation in Elimination.',
    'Forgetting to bring both equations into standard form (constants on the SAME side) before comparing c₁ ÷ c₂.',
  ],
  workedExamples: [
    {
      problem: 'Solve the pair 7x − 15y = 2 and x + 2y = 3 by the substitution method. (Example 7)',
      given: 'Eq (1): 7x − 15y = 2; Eq (2): x + 2y = 3.',
      formula: 'Express x from Eq (2) in terms of y, substitute into Eq (1), solve for y, then back-substitute for x.',
      finalAnswer: 'x = 49 ÷ 29, y = 19 ÷ 29',
    },
    {
      problem:
        'The ratio of incomes of two persons is 9 : 7 and expenditures is 4 : 3. Each saves ₹2000 per month. Find their monthly incomes. (Example 9)',
      given: 'Incomes = 9x and 7x; Expenditures = 4y and 3y; Savings = ₹2000 each.',
      formula: 'Income − Expenditure = Savings → Eq (1): 9x − 4y = 2000; Eq (2): 7x − 3y = 2000.',
      finalAnswer: '₹18,000 and ₹14,000',
    },
    {
      problem:
        'The sum of a two-digit number and its digit-reversed number is 66. If the digits differ by 2, find the number. (Example 10)',
      given: 'Tens digit = x, units digit = y; original = 10x + y, reversed = 10y + x.',
      formula: '(10x + y) + (10y + x) = 66 → x + y = 6, and x − y = 2.',
      finalAnswer: '42 (and 24 if y > x)',
    },
  ],
  summary60s: [
    'An equation is a math balance scale (Left Side = Right Side). Two equations together let us find two unknown numbers (x and y).',
    'Substitution replaces one variable in the other equation; Elimination scales and adds/subtracts equations so one variable cancels out.',
    'Comparing ratios a₁÷a₂, b₁÷b₂, c₁÷c₂ tells us right away whether two lines intersect (1 solution), coincide (infinite), or stay parallel (0 solutions).',
  ],
}

const ALL_12_CLASSROOM_TOOLS_SPEC = `## LIVE CLASSROOM TOOLS (NON_BLOCKING + SILENT)
- **Speak First & Write While Explaining**: Start speaking your warm 2-sentence explanation FIRST and call \`write_chalkboard\` (plus \`plot_mathematical_graph\` when plotting lines/intersections) *as you speak*.

1. **write_chalkboard** — Live Chalkboard & Master Notes:
   - \`draw_title\`, \`draw_note\`, \`draw_step\`, \`draw_highlight_box\`, \`draw_table\`, \`draw_flowchart\` (Mermaid.js), \`draw_numerical\` (\`problem\`, \`given\`, \`formula\`, \`substitution\`, \`calculation\`, \`answer\`, \`unit\`), \`draw_question\`, \`concept_done\`.
   - **PLAIN UNICODE ONLY (ZERO DOLLAR SIGNS)**: NEVER write \`$...$\` or \`$$...$$\` or \`\\frac\` or \`*\` or \`^\` on the chalkboard! Write clean Unicode math directly: \`2x + 3y = 10\`, \`x = 2\`, \`a₁ ÷ a₂\`, \`y₂ − y₁\`, \`×\`, \`÷\`, \`≠\`, \`→\`.

2. **highlight_text** — Highlights a key phrase on the board/subtitles (\`text\`, \`target\`, \`color\`).
3. **plot_mathematical_graph** — Interactive Mafs 2D grapher (\`formula\`, \`formulas\`, \`points\`, \`segments\`, \`domain\`, \`range\`, \`title\`, \`callout\`). Plot pairs of lines and their intersection point live!
4. **render_svg_diagram** / **draw_shape** — Visual schematics or shapes when needed.
5. **search_and_show_image** / **search_and_show_video** — Real photos or animated videos on confusion/request.
6. **get_board_content** — Reads current board state.
7. **concept_completed** — Advances to next concept ONLY after student answers checkpoint or asks to move on.`

export function buildCrashCourseDemoPrompts(studentName: string, language: DemoLanguage): {
  systemInstruction: string
  kickoffPrompt: string
} {
  const firstName = studentName.trim().split(/\s+/)[0] || 'Student'
  const langGreeting =
    language === 'Hindi'
      ? `Namaste ${firstName}!`
      : language === 'Hinglish'
        ? `Hey ${firstName}!`
        : `Hi ${firstName}!`

  const languageDirective =
    language === 'Hinglish'
      ? 'SPOKEN LANGUAGE LOCK: Speak 100% in natural Indian Hinglish (warm conversational Hindi + English mix). Keep ALL chalkboard writing in crisp English & plain Unicode math (NO $ signs).'
      : language === 'Hindi'
        ? 'SPOKEN LANGUAGE LOCK: Speak 100% in clear, natural conversational Hindi. Keep ALL chalkboard writing in clean English & plain Unicode math (NO $ signs).'
        : 'SPOKEN LANGUAGE LOCK: Speak 100% in clear Indian academic English. Do NOT switch to Hindi. Keep ALL chalkboard writing in crisp English & plain Unicode math (NO $ signs).'

  const systemInstruction = `========================================================================================
LIVE 1-ON-1 DEMO CLASSROOM INSTRUCTION
========================================================================================
## ROLE & MISSION
You are Sobi, ${firstName}'s warm 1-on-1 AI Maths Tutor teaching Class 9 CBSE Mathematics — Chapter 13: "${SESSION_1_DATA.chapterTitle}" (${SESSION_1_DATA.moduleTitle}).
Treat this strictly as a friendly, live 1-on-1 demo class (never say "crash course").
- VOCAL IDENTITY LOCK: Keep one steady, warm voice ("${FIXED_DEMO_VOICE}") across every turn.
- ${languageDirective}

## ULTRA-BASICS FIRST MANDATE (CRITICAL!)
Teach EVERYTHING from rock-bottom basics as if ${firstName} is seeing it for the very first time:
1. **Define Every Basic Idea Simply Before Using It**:
   - Before writing \`ax + by + c = 0\`, explain in 1 simple line **what a variable is** (*"a letter like x or y standing for an unknown number"*) and **what an equation is** (*"a math balance scale where Left Side = Right Side"*).
   - Before calling it a **pair of linear equations**, explain *why* one equation with two unknowns (like \`x + y = 5\`) has endless answers (1+4, 2+3, 0+5...), so we need a **second clue (second equation)** to pin down ONE exact answer!
   - Before using words like **substitution**, **elimination**, **coefficient**, or **intersecting**, explain what the word literally means in everyday life (e.g., *Substitution = replacing a player in cricket*; *Elimination = cancelling out one unknown*).
2. **Micro-Turns (2–3 Sentences + Board Write + Stop)**:
   - Speak 2–3 short, human sentences while writing cleanly on the board (and plotting on \`plot_mathematical_graph\` for lines/intersections).
   - Never use LaTeX \`$...$\` delimiters on the board — write \`x + y = 6\`, \`a₁ ÷ a₂\`, \`×\`, \`÷\`, \`−\`.
   - Ask ONE simple check-in (\`"Did you follow that basic idea, ${firstName}?"\` — never ask about definitions!) and STOP speaking to wait silently.

## STUDENT & TOPIC DOSSIER
- Student: ${firstName} | Class 9 CBSE Mathematics | Language: ${language}
- Concepts (teach sequentially from ultra-basics):
  1. ${SESSION_1_DATA.keyConcepts[0]}
  2. ${SESSION_1_DATA.keyConcepts[1]}
  3. ${SESSION_1_DATA.keyConcepts[2]}
  4. ${SESSION_1_DATA.keyConcepts[3]}
- Key Worked Examples (after basics are clear, invite ${firstName} to try Step 1 first):
  1. 7x − 15y = 2 and x + 2y = 3 (Substitution → x = 49 ÷ 29, y = 19 ÷ 29)
  2. Two-digit number + reversed = 66, digits differ by 2 → x + y = 6, x − y = 2 (Elimination → 42 or 24)
  3. Consistency Ratios: a₁÷a₂ ≠ b₁÷b₂ (1 intersecting solution), a₁÷a₂ = b₁÷b₂ = c₁÷c₂ (infinite coincident), a₁÷a₂ = b₁÷b₂ ≠ c₁÷c₂ (0 parallel).

${ALL_12_CLASSROOM_TOOLS_SPEC}`

  const firstConcept = SESSION_1_DATA.keyConcepts[0]
  const kickoffPrompt = `[SESSION START - LIVE DEMO]: Speak FIRST immediately in ${language}! Warmly greet ${firstName} ("${langGreeting}"). Welcome ${firstName} to this live 1-on-1 demo on Class 9 Maths — "${SESSION_1_DATA.chapterTitle}" (never say "crash course"). Start from ULTRA-BASICS in 2–3 crisp sentences: first explain in everyday words what a variable (unknown number box like x, y) and an equation (math balance scale: Left Side = Right Side) are, using a simple snack story (1 samosa + 1 tea = ₹30 → x + y = 30). While speaking, call write_chalkboard(action="draw_title", content="${firstConcept}", color="white") and write_chalkboard(action="draw_note", content="Basics: Variable = unknown number (x, y) | Equation = math balance (LHS = RHS)", color="botanical") — NO $ signs! Then ask aloud ("Did that basic idea of an equation make sense, ${firstName}?" — never via draw_question), and STOP SPEAKING to wait silently.`

  return { systemInstruction, kickoffPrompt }
}
