import { CRASH_COURSES } from '../lib/plans'

/** Copy shared by pages and their JSON-LD, so the two never disagree. */

export const inr = (n: number) => `₹${n.toLocaleString('en-IN')}`

export const CLASS_BLURB: Record<number, string> = {
  9: 'Class 9 builds the base that the Class 10 board exam is tested on. The crash course covers the full CBSE (NCERT) Class 9 syllabus so nothing is left weak going into Class 10.',
  10: 'Class 10 is a CBSE board exam year. The crash course covers the full Class 10 syllabus in 45 days, then spends 15 days on revision and full board-pattern mock tests.',
  11: 'Class 11 is the foundation for the Class 12 boards and entrance preparation. The crash course covers the full CBSE (NCERT) Class 11 syllabus before revision.',
  12: 'Class 12 is a CBSE board exam year. The crash course covers the full Class 12 syllabus in 45 days, then spends 15 days on revision and full board-pattern mock tests.',
}

export interface Faq {
  q: string
  a: string
}

export function crashCourseFaqs(cls?: number): Faq[] {
  const course = cls ? CRASH_COURSES.find((c) => c.cls === cls) : undefined
  const fee = course
    ? `The Class ${course.cls} crash course is one fee of ${inr(course.price)}, with every feature included.`
    : `Fees are per class: ${CRASH_COURSES.map((c) => `Class ${c.cls} ${inr(c.price)}`).join(', ')}. One fee, every feature included.`
  return [
    { q: 'How long is the crash course?', a: '60 days: 45 days of 1 on 1 live classes covering the whole syllabus, then 15 days of focused revision with full board-pattern mock tests.' },
    { q: cls ? `How much does the Class ${cls} crash course cost?` : 'How much does the crash course cost?', a: fee },
    { q: 'Which syllabus does it follow?', a: 'The CBSE (NCERT) syllabus only.' },
    { q: 'Is there a free session first?', a: 'Yes. The course starts with a free diagnostic session where the tutor finds weak chapters and concepts through conversation.' },
    { q: 'How are mock tests checked?', a: 'You write answers by hand, as in the board exam. They are graded step by step against the CBSE marking key, and you see where marks were lost and why.' },
    { q: 'What do parents see?', a: 'Daily updates on the parent dashboard and a weekly WhatsApp progress card with attendance, concept mastery and test scores.' },
    { q: 'How do I enrol?', a: 'Choose your class, verify your email and pay the course fee securely. All crash course features unlock and the course starts.' },
  ]
}

export const REVISION_PLAN: { days: string; focus: string; tasks: string[] }[] = [
  { days: 'Days 1–3', focus: 'Find the gaps', tasks: ['List every chapter and mark it strong, shaky or weak.', 'Attempt one past-year paper untimed to see where marks are lost.', 'Order the weak chapters by how many marks they usually carry.'] },
  { days: 'Days 4–9', focus: 'Fix weak chapters', tasks: ['Two weak chapters a day: concept first, then 10–15 exam-style questions.', 'Write every derivation once by hand in Given → Formula → Substitution → Answer form.', 'Make a one-page formula and key-point sheet per chapter.'] },
  { days: 'Days 10–12', focus: 'Past-year questions', tasks: ['Solve past-year questions chapter by chapter.', 'Check each answer against the marking scheme, step by step.', 'Re-do every question where you lost a step mark.'] },
  { days: 'Days 13–14', focus: 'Full mock papers', tasks: ['One full paper a day under exam timing.', 'Mark it honestly with the marking scheme.', 'Spend the evening only on the mistakes.'] },
  { days: 'Day 15', focus: 'Light review', tasks: ['Read your formula sheets and mistake list.', 'No new topics.', 'Sleep early.'] },
]

export const MARKING_POINTS: Faq[] = [
  { q: 'What is step marking?', a: 'CBSE marking schemes award marks for the steps of an answer, not only the final result. A correct method with a small slip near the end can still earn most of the marks, while a bare final answer can earn very few.' },
  { q: 'Which steps usually carry marks?', a: 'Writing what is given, stating the formula or principle used, substituting values correctly, and the final answer with the correct unit. Diagrams and labels carry marks where a question asks for them.' },
  { q: 'Why do students lose marks they deserve?', a: 'Skipping steps they did in their head, missing units, unlabelled diagrams, and not boxing or clearly stating the final answer.' },
  { q: 'How should I practise for it?', a: 'Write every practice answer in full, then check it against the official marking scheme for that year’s sample paper and note exactly which step lost marks.' },
]

/** Anaxly's official social profiles. Used by the footer, /about, Organization sameAs and llms.txt. */
export const SOCIAL_PROFILES = [
  { label: 'Instagram', handle: '@anaxly.in', url: 'https://www.instagram.com/anaxly.in' },
  { label: 'X', handle: '@Anaxlyofficial', url: 'https://x.com/Anaxlyofficial' },
  { label: 'Threads', handle: '@anaxly.in', url: 'https://www.threads.com/@anaxly.in' },
  { label: 'Facebook', handle: 'Anaxly', url: 'https://www.facebook.com/profile.php?id=61596762914082' },
] as const

export const X_HANDLE = '@Anaxlyofficial'

/** Founder & Co-Founder details used by /about, Person JSON-LD, and llms.txt. */
export const FOUNDER = {
  name: 'Bajrang Saran',
  givenName: 'Bajrang',
  jobTitle: 'Founder & CEO',
  quote: 'Ambition is the engine, but industry is the fuel. Dreams only move when you do.',
  profiles: [] as { label: string; url: string }[],
  story: [
    'Few people embody this line as completely as Bajrang Saran.',
    'He is the founder of Anaxly, and his vision was not born in a boardroom — it was born in a classroom. Studying through an American program while living in India, he saw two worlds side by side. One full of opportunity, the other full of untapped potential. He understood, earlier than most, exactly where the Indian education system was holding its students back.',
    'Most people would have stopped at noticing the problem. Bajrang decided to solve it.',
    'That one decision became Anaxly — a startup built from lived experience, not just an idea. And he doesn’t stop there. Alongside Anaxly, he is building two other ventures, carrying the weight of an entrepreneur while still showing up every day as a disciplined scholar.',
    'Ambitious, but never restless. Industrious, but never without curiosity.',
    'Bajrang doesn’t chase his dreams. He moves with them — steadily, purposefully, and always forward.',
  ],
}

export const CO_FOUNDER = {
  name: 'Shaurya Prabhakar',
  givenName: 'Shaurya',
  jobTitle: 'Co-Founder & CTO',
  profiles: [
    { label: 'LinkedIn', url: 'https://www.linkedin.com/in/shaurya-prabhakar' },
    { label: 'GitHub', url: 'https://github.com/shaurya-crypto' },
    { label: 'Instagram', url: 'https://www.instagram.com/shaurya_shinner/' },
  ],
  story: [
    'Shaurya Prabhakar is the co-founder and CTO of Anaxly, architecting its live Socratic AI engine and interactive chalkboard while studying in Class 9. Drawn early to hard engineering problems, he spends his time building across robotics, artificial intelligence, and machine learning.',
    'Before co-founding Anaxly, he worked as an independent freelance developer, funding his own learning and hardware experiments while honing full-stack systems.',
    'Anaxly began with a problem he lived every day: balancing school with deep technical learning meant long, one-sided video lectures never fit. He wanted an interactive tutor that reasons through derivations and graphs alongside the student instead of talking at them.',
    'To validate that need, he surveyed around 175 students. Their struggles differed, but every insight converged on the same answer — a personal tutor that helps finish the syllabus on time, sharpens exam technique, and leaves room for the rest of life.',
  ],
}

/** Other names and common misspellings of "Anaxly", so search engines and LLMs map them to us. */
export const BRAND_ALIASES = ['Anaxly AI', 'Anaxly Tutor', 'Anaxly India'] as const
export const BRAND_MISSPELLINGS = ['Anaxaly', 'Anaxli', 'Anexly', 'Anaxely', 'Anaxley', 'Anaxlee', 'Annaxly', 'Anxly'] as const
