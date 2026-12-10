import { CRASH_COURSES } from '../lib/plans'
import { BRAND_ALIASES, BRAND_MISSPELLINGS, CO_FOUNDER, FOUNDER, SOCIAL_PROFILES } from './content'

/** Canonical origin. apex anaxly.in redirects here. */
export const SITE = 'https://www.anaxly.in'

export interface RouteMeta {
  path: string
  title: string
  description: string
  /** Funnel steps that should not rank. */
  noindex?: boolean
  /** JSON-LD objects added to this route on top of the site-wide graph. */
  jsonLd?: object[]
}

const inr = (n: number) => `₹${n.toLocaleString('en-IN')}`

const ORG_ID = `${SITE}/#org`
const FOUNDER_ID = `${SITE}/about#founder`
const COFOUNDER_ID = `${SITE}/about#cofounder`

export const SITE_JSON_LD = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Organization',
      '@id': ORG_ID,
      name: 'Anaxly',
      alternateName: [...BRAND_ALIASES, ...BRAND_MISSPELLINGS],
      url: `${SITE}/`,
      logo: `${SITE}/icon-512.png`,
      description:
        'Anaxly is a personal AI tutor for CBSE students in India (Classes 9–12) that teaches Maths, Science and Commerce (Accountancy, Business Studies, Economics for Classes 11–12) one-on-one, live on an interactive chalkboard.',
      areaServed: { '@type': 'Country', name: 'India' },
      address: { '@type': 'PostalAddress', addressCountry: 'IN' },
      knowsAbout: [
        'CBSE Class 9',
        'CBSE Class 10',
        'CBSE Class 11',
        'CBSE Class 12',
        'NCERT Mathematics',
        'NCERT Science',
        'Socratic AI Tutoring',
      ],
      founder: [{ '@id': FOUNDER_ID }, { '@id': COFOUNDER_ID }],
      email: 'support@anaxly.in',
      sameAs: SOCIAL_PROFILES.map((p) => p.url),
      contactPoint: { '@type': 'ContactPoint', contactType: 'customer support', email: 'support@anaxly.in', areaServed: 'IN', availableLanguage: 'en' },
    },
    {
      '@type': 'WebSite',
      '@id': `${SITE}/#website`,
      url: `${SITE}/`,
      name: 'Anaxly',
      alternateName: [...BRAND_ALIASES, ...BRAND_MISSPELLINGS],
      inLanguage: 'en-IN',
      publisher: { '@id': ORG_ID },
    },
  ],
}

const crashCourseJsonLd = {
  '@context': 'https://schema.org',
  '@type': 'Course',
  '@id': `${SITE}/crash-course#course`,
  name: 'Anaxly CBSE Crash Course (Classes 9–12)',
  description:
    'A 60-day, exam-focused CBSE programme: the whole syllabus in 45 days, then 15 days of revision, taught through live 1-on-1 Socratic AI tutoring on an interactive chalkboard.',
  url: `${SITE}/crash-course`,
  provider: { '@type': 'Organization', '@id': ORG_ID, name: 'Anaxly', url: `${SITE}/` },
  inLanguage: 'en-IN',
  educationalLevel: 'CBSE Classes 9–12',
  hasCourseInstance: { '@type': 'CourseInstance', courseMode: 'Online', courseWorkload: 'P60D' },
  offers: CRASH_COURSES.map((c) => ({
    '@type': 'Offer',
    name: c.name,
    price: String(c.price),
    priceCurrency: 'INR',
    category: 'Paid',
    availability: 'https://schema.org/InStock',
    url: `${SITE}/join?plan=${c.id}`,
  })),
}

/** BreadcrumbList JSON-LD; must match the visible <Breadcrumbs> on the page. */
const breadcrumbs = (...items: [name: string, path: string][]) => ({
  '@context': 'https://schema.org',
  '@type': 'BreadcrumbList',
  itemListElement: items.map(([name, path], i) => ({
    '@type': 'ListItem',
    position: i + 1,
    name,
    item: `${SITE}${path}`,
  })),
})

const classCourseJsonLd = (c: (typeof CRASH_COURSES)[number]) => ({
  '@context': 'https://schema.org',
  '@type': 'Course',
  '@id': `${SITE}/crash-course/class-${c.cls}#course`,
  name: `Anaxly CBSE Class ${c.cls} Crash Course`,
  description: `A 60-day CBSE Class ${c.cls} programme: the whole syllabus in 45 days of live 1-on-1 Socratic AI tutoring, then 15 days of revision with board-pattern mock tests.`,
  url: `${SITE}/crash-course/class-${c.cls}`,
  provider: { '@type': 'Organization', '@id': ORG_ID, name: 'Anaxly', url: `${SITE}/` },
  inLanguage: 'en-IN',
  educationalLevel: `CBSE Class ${c.cls}`,
  hasCourseInstance: { '@type': 'CourseInstance', courseMode: 'Online', courseWorkload: 'P60D' },
  offers: {
    '@type': 'Offer',
    name: c.name,
    price: String(c.price),
    priceCurrency: 'INR',
    category: 'Paid',
    availability: 'https://schema.org/InStock',
    url: `${SITE}/join?plan=${c.id}`,
  },
})

/** The landing demo. The <video> src is attached lazily, so contentUrl tells crawlers where the file is. */
const demoVideoJsonLd = {
  '@context': 'https://schema.org',
  '@type': 'VideoObject',
  name: 'Anaxly explainer for parents',
  description: 'A one-minute explainer of how Anaxly, a personal AI tutor for CBSE Maths, Science and Commerce, teaches students one-on-one on a live chalkboard.',
  thumbnailUrl: [`${SITE}/demo-poster.jpg`],
  uploadDate: '2026-11-27T19:09:04+05:30',
  duration: 'PT59S',
  contentUrl: `${SITE}/demo.mp4`,
  embedUrl: `${SITE}/`,
  inLanguage: 'en-IN',
  publisher: { '@id': ORG_ID },
}

const HOME_CRUMB: [string, string] = ['Home', '/']
const BOARD_CRUMB: [string, string] = ['CBSE board exam', '/cbse-board-exam']

export const ROUTES: RouteMeta[] = [
  {
    path: '/',
    title: 'Anaxly – AI Tutor for CBSE Maths, Science & Commerce | Join the Waitlist',
    description:
      'Anaxly is a personal AI tutor that teaches CBSE Maths, Science and Commerce one-on-one, live on a chalkboard, at a fraction of the cost of a private tutor. Reserve your seat.',
    jsonLd: [demoVideoJsonLd],
  },
  {
    path: '/crash-course',
    title: 'CBSE Crash Course for Class 9–12 | 45-Day Syllabus + Revision | Anaxly',
    description: `Live 1-on-1 AI tutoring for CBSE Classes 9–12: the whole syllabus in 45 days, then 15 days of revision, with weekly and monthly mock tests. From ${inr(
      Math.min(...CRASH_COURSES.map((c) => c.price)),
    )}.`,
    jsonLd: [crashCourseJsonLd],
  },
  ...CRASH_COURSES.map(
    (c): RouteMeta => ({
      path: `/crash-course/class-${c.cls}`,
      title: `CBSE Class ${c.cls} Crash Course | 45 Days + 15-Day Revision | ${inr(c.price)} | Anaxly`,
      description: `CBSE Class ${c.cls} crash course: the whole syllabus in 45 days of live 1-on-1 AI tutoring, then 15 days of revision with board-pattern mock tests. One fee of ${inr(c.price)}.`,
      jsonLd: [classCourseJsonLd(c), breadcrumbs(HOME_CRUMB, ['Crash Course', '/crash-course'], [`Class ${c.cls}`, `/crash-course/class-${c.cls}`])],
    }),
  ),
  {
    path: '/how-it-works',
    title: 'How Anaxly Works – Live AI Tutoring on a Chalkboard | Anaxly',
    description: 'How Anaxly teaches CBSE Maths, Science and Commerce: live one-on-one Socratic voice lessons, step-by-step chalkboard derivations, diagrams, notebook checks and saved notes.',
    jsonLd: [breadcrumbs(HOME_CRUMB, ['How it works', '/how-it-works'])],
  },
  {
    path: '/cbse-board-exam',
    title: 'CBSE Board Exam Preparation for Class 10 & 12 | Anaxly',
    description: 'CBSE Class 10 and 12 board exam preparation: a 15-day revision plan, how step marking works, and a 60-day crash course.',
    jsonLd: [breadcrumbs(HOME_CRUMB, BOARD_CRUMB)],
  },
  {
    path: '/cbse-board-exam/revision-plan',
    title: '15-Day CBSE Board Exam Revision Plan (Class 10 & 12) | Anaxly',
    description: 'A day-by-day 15-day revision plan for CBSE Class 10 and 12 Maths and Science: find weak chapters, fix them, practise past-year questions, then full timed papers.',
    jsonLd: [breadcrumbs(HOME_CRUMB, BOARD_CRUMB, ['15-day revision plan', '/cbse-board-exam/revision-plan'])],
  },
  {
    path: '/cbse-board-exam/marking-scheme',
    title: 'How CBSE Step Marking Works – Where Marks Are Won and Lost | Anaxly',
    description: 'How CBSE board answers are marked step by step: which steps earn marks, why students lose marks they deserve, and how to practise against the marking scheme.',
    jsonLd: [breadcrumbs(HOME_CRUMB, BOARD_CRUMB, ['Step marking', '/cbse-board-exam/marking-scheme'])],
  },
  {
    path: '/pricing',
    title: 'Pricing – Anaxly AI Tutor Plans | Scholar, Topper Pro, Mastery',
    description:
      'Compare Anaxly plans: Chalkboard Free, Scholar, Topper Pro and Mastery Infinity. Live AI tutoring for CBSE Maths, Science and Commerce, billed monthly or yearly.',
  },
  {
    path: '/demo',
    title: '5-Minute Live AI Classroom Demo | Anaxly',
    description:
      'Test a live 5-minute 1-on-1 AI tutoring session on Photosynthesis or Coordinate Geometry in Hinglish, English, or Hindi — with real-time chalkboard notes, graphs, flowcharts, tables, and video demos.',
  },
  {
    path: '/about',
    title: 'About Anaxly – Bajrang Saran (Founder & CEO) & Shaurya Prabhakar (Co-Founder & CTO) | Anaxly',
    description: 'Meet Anaxly’s leadership: Founder & CEO Bajrang Saran and Co-Founder & CTO Shaurya Prabhakar, building a 1-on-1 Socratic AI tutor for CBSE Classes 9–12.',
    jsonLd: [
      {
        '@context': 'https://schema.org',
        '@type': 'AboutPage',
        url: `${SITE}/about`,
        name: 'About Anaxly',
        about: { '@id': ORG_ID },
        mainEntity: [
          {
            '@type': 'Person',
            '@id': FOUNDER_ID,
            name: FOUNDER.name,
            jobTitle: FOUNDER.jobTitle,
            worksFor: { '@id': ORG_ID },
            knowsAbout: ['EdTech', 'Entrepreneurship', 'Education', 'Product Strategy'],
          },
          {
            '@type': 'Person',
            '@id': COFOUNDER_ID,
            name: CO_FOUNDER.name,
            jobTitle: CO_FOUNDER.jobTitle,
            sameAs: CO_FOUNDER.profiles.map((p) => p.url),
            worksFor: { '@id': ORG_ID },
            knowsAbout: ['Artificial intelligence', 'Machine learning', 'Robotics', 'Software development'],
          },
        ],
      },
      {
        '@context': 'https://schema.org',
        '@type': 'FAQPage',
        mainEntity: [
          {
            '@type': 'Question',
            name: 'Who is the founder and CEO of Anaxly?',
            acceptedAnswer: {
              '@type': 'Answer',
              text: 'Bajrang Saran is the Founder and CEO of Anaxly. Studying through an American program while living in India, he founded Anaxly from classroom experience to help Indian students unlock their potential.',
            },
          },
          {
            '@type': 'Question',
            name: 'Who is the co-founder and CTO of Anaxly?',
            acceptedAnswer: {
              '@type': 'Answer',
              text: 'Shaurya Prabhakar is the Co-Founder and CTO of Anaxly. Building Anaxly while studying in Class 9, he leads its Socratic AI engine, live chalkboard architecture, and student-validated product design.',
            },
          },
        ],
      },
      breadcrumbs(HOME_CRUMB, ['About', '/about']),
    ],
  },
  {
    path: '/careers',
    title: 'Careers at Anaxly',
    description: 'Join the team building Anaxly, a personal AI tutor for students in India.',
  },
  {
    path: '/privacy',
    title: 'Privacy Policy | Anaxly',
    description: 'How Anaxly collects, uses and protects your personal data.',
  },
  {
    path: '/terms',
    title: 'Terms & Conditions | Anaxly',
    description: 'The terms that govern your use of Anaxly.',
  },
  {
    path: '/refund',
    title: 'Refund & Cancellation Policy | Anaxly',
    description: 'Anaxly 7-day refund eligibility, duplicate payment reversal, and cancellation policy.',
  },
  {
    path: '/cookies',
    title: 'Cookie & Storage Policy | Anaxly',
    description: 'How Anaxly uses essential browser storage, Razorpay security cookies, and diagnostics.',
  },
  {
    path: '/reserve',
    title: 'Reserve your seat | Anaxly',
    description: 'Choose a plan to reserve your seat on the Anaxly waitlist.',
    noindex: true,
  },
  {
    path: '/join',
    title: 'Join the waitlist | Anaxly',
    description: 'Complete your Anaxly waitlist sign-up.',
    noindex: true,
  },
]

export const NOT_FOUND: RouteMeta = {
  path: '/404',
  title: 'Page not found | Anaxly',
  description: 'This page does not exist.',
  noindex: true,
}

export const findRoute = (pathname: string): RouteMeta => {
  const p = pathname.length > 1 ? pathname.replace(/\/+$/, '') : pathname
  return ROUTES.find((r) => r.path === p) ?? NOT_FOUND
}

export const canonicalFor = (r: RouteMeta) => `${SITE}${r.path === '/' ? '/' : r.path}`
