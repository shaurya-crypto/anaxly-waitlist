import type { CrashPlanId, PlanId } from './supabase'

export interface PlanDefinition {
  id: PlanId
  name: string
  badge: string
  popular: boolean
  desc: string
  monthly: number
  annual: number
  tokens: number
  savings: string
  cta: string
  features: string[]
}

export const PLANS: PlanDefinition[] = [
  {
    id: 'free', name: 'Chalkboard Free', badge: 'Free trial', popular: false,
    desc: 'Try a focused live lesson and explore the visual study tools.',
    monthly: 0, annual: 0, tokens: 50, savings: '', cta: 'Get Started Free',
    features: [
      'Interactive Digital Chalkboard & Derivations (100% Free)',
      'Dynamic Science Diagrams & Math Graphs (100% Free)',
      '50 one-time tokens (10 live study minutes)',
      '2 flashcard decks, 2 summaries and 3 PYQ previews',
      '3-minute camera/avatar demo; advanced tools locked',
      'CBSE (NCERT) Core Curriculum standards',
    ],
  },
  {
    id: 'scholar', name: 'Scholar', badge: 'Syllabus Completion', popular: false,
    desc: 'A focused live study allowance with clean notes and board question practice.',
    monthly: 699, annual: 658, tokens: 300,
    savings: '₹7,896 billed once per year', cta: 'Start Scholar Plan',
    features: [
      '300 tokens each month (60 live study minutes)',
      '15 free camera minutes each month',
      '3 flashcard decks, 3 summaries and 5 PYQs each month',
      'Clean PDF Master Notes',
      'Chalkboard, graphs and study notes use 0 tokens',
    ],
  },
  {
    id: 'topper', name: 'Topper Pro', badge: 'Most Popular', popular: true,
    desc: 'More live study time, board question practice and a short video avatar allowance.',
    monthly: 1199, annual: 1098, tokens: 500,
    savings: '₹13,176 billed once per year', cta: 'Start Topper Pro',
    features: [
      '500 tokens each month (100 live study minutes)',
      '30 free camera minutes and 5 video avatar minutes each month',
      '5 flashcard decks, 5 summaries and 10 PYQs each month',
      'Morning Exam Blitz access',
      'Chalkboard, graphs and study notes use 0 tokens',
    ],
  },
  {
    id: 'mastery', name: 'Mastery Infinity', badge: 'All Boards', popular: false,
    desc: 'The largest monthly study allowance, mock exam access and parent progress reports.',
    monthly: 1899, annual: 1758, tokens: 790,
    savings: '₹21,096 billed once per year', cta: 'Join Mastery Infinity',
    features: [
      '790 tokens each month (158 live study minutes)',
      '45 free camera minutes each month',
      '10 flashcard decks, 10 summaries and 20 PYQs each month',
      '1 mock exam and Parent WhatsApp progress report',
      'Chalkboard, graphs and study notes use 0 tokens',
    ],
  },
]

// Anaxly Crash Course: a separate 60-day, exam-focused programme with one fixed fee per class.
export const CRASH_COURSES: { id: CrashPlanId; cls: number; name: string; price: number }[] = [
  { id: 'crash9', cls: 9, name: 'Crash Course (Class 9)', price: 4499 },
  { id: 'crash10', cls: 10, name: 'Crash Course (Class 10)', price: 4999 },
  { id: 'crash11', cls: 11, name: 'Crash Course (Class 11)', price: 5999 },
  { id: 'crash12', cls: 12, name: 'Crash Course (Class 12)', price: 6999 },
]

export const isCrashPlan = (v: string | null | undefined): v is CrashPlanId => CRASH_COURSES.some((c) => c.id === v)

export interface TokenPack {
  id: string
  name: string
  tokens: number
  price: number
  description: string
  popular?: boolean
}

export const TOKEN_PACKS: TokenPack[] = [
  { id: 'quick_doubt', name: 'Quick Doubt Pack', tokens: 100, price: 221, description: '20 live study minutes' },
  { id: 'chapter_finisher', name: 'Chapter Finisher Pack', tokens: 250, price: 529, description: '50 live study minutes' },
  { id: 'exam_sprint', name: 'Exam Sprint Pack', tokens: 600, price: 1229, description: '120 live study minutes', popular: true },
  { id: 'board_topper_vault', name: 'Board Topper Vault', tokens: 1500, price: 3049, description: '300 live study minutes' },
]

export const TOKEN_COSTS = {
  liveVoicePerMinute: 5,
  cameraPerMinute: 1,
  avatarPerMinute: 2,
  flashcard: 1,
  summary: 1,
  diagram: 1,
  pyq: 2,
  photoScan: 3,
  voiceClone: 10,
  mockExam: 32,
  examBlitz: 50,
} as const
