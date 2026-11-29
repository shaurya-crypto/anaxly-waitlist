import { CRASH_COURSES } from '../lib/plans'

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
  /** Crawlable summary rendered into #root before React mounts (React replaces it). */
  body?: string
}

const inr = (n: number) => `₹${n.toLocaleString('en-IN')}`

const ORG_ID = `${SITE}/#org`

export const SITE_JSON_LD = {
  '@context': 'https://schema.org',
  '@graph': [
    {
      '@type': 'Organization',
      '@id': ORG_ID,
      name: 'Anaxly',
      url: `${SITE}/`,
      logo: `${SITE}/favicon.svg`,
      description:
        'Anaxly is a personal AI tutor for CBSE students in India that teaches Maths and Science one-on-one, live on an interactive chalkboard.',
      areaServed: 'IN',
      email: 'support@anaxly.in',
      contactPoint: { '@type': 'ContactPoint', contactType: 'customer support', email: 'support@anaxly.in', areaServed: 'IN', availableLanguage: 'en' },
    },
    {
      '@type': 'WebSite',
      '@id': `${SITE}/#website`,
      url: `${SITE}/`,
      name: 'Anaxly',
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
  provider: { '@type': 'Organization', '@id': ORG_ID, name: 'Anaxly', sameAs: `${SITE}/` },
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

export const ROUTES: RouteMeta[] = [
  {
    path: '/',
    title: 'Anaxly – AI Tutor for CBSE Maths & Science | Join the Waitlist',
    description:
      'Anaxly is a personal AI tutor that teaches CBSE Maths and Science one-on-one, live on a chalkboard, at a fraction of the cost of a private tutor. Reserve your seat.',
    body: `<h1>A personal tutor that thinks with you.</h1>
<p>Anaxly is a personal AI tutor for CBSE Maths and Science. It teaches one-on-one, live on a chalkboard, asking questions instead of lecturing, at a fraction of the cost of a private tutor.</p>
<p>Socratic voice lessons: it asks, you think. Built around the CBSE (NCERT) curriculum.</p>
<h2>Anaxly Crash Course</h2>
<p>Boards close? Finish the syllabus in 45 days. <a href="/crash-course">See the CBSE Crash Course</a>.</p>
<p><a href="/reserve">Reserve your seat</a> · <a href="/pricing">Pricing</a></p>`,
  },
  {
    path: '/crash-course',
    title: 'CBSE Crash Course for Class 9–12 | 45-Day Syllabus + Revision | Anaxly',
    description: `Live 1-on-1 AI tutoring for CBSE Classes 9–12: the whole syllabus in 45 days, then 15 days of revision, with weekly and monthly mock tests. From ${inr(
      Math.min(...CRASH_COURSES.map((c) => c.price)),
    )}.`,
    jsonLd: [crashCourseJsonLd],
    body: `<p>Anaxly Crash Course · CBSE · Classes 9–12</p>
<h1>The whole syllabus in 45 days. Then 15 days of revision.</h1>
<p>The Anaxly CBSE Crash Course is a 60-day, exam-focused programme for Classes 9–12, taught through live 1-on-1 Socratic AI tutoring on an interactive chalkboard. One course per class, one fee, every feature included.</p>
<h2>Crash course fees</h2>
<ul>${CRASH_COURSES.map((c) => `<li>Class ${c.cls}: ${inr(c.price)}</li>`).join('')}</ul>
<h2>How does the 60-day crash course work?</h2>
<p>45 days to cover the full CBSE syllabus, then 15 days of revision and mock tests.</p>
<h2>How are mock tests checked?</h2>
<p>Weekly, monthly and final mock tests, with answers checked step by step against CBSE marking keys.</p>
<p><a href="/join?plan=crash10">Enrol</a> · <a href="/">About Anaxly</a></p>`,
  },
  {
    path: '/pricing',
    title: 'Pricing – Anaxly AI Tutor Plans | Scholar, Topper Pro, Mastery',
    description:
      'Compare Anaxly plans: Chalkboard Free, Scholar, Topper Pro and Mastery Infinity. Live AI tutoring for CBSE Maths and Science, billed monthly or yearly.',
    body: `<h1>Anaxly pricing</h1><p>Chalkboard Free, Scholar, Topper Pro and Mastery Infinity plans for live AI tutoring in CBSE Maths and Science.</p><p><a href="/crash-course">CBSE Crash Course</a></p>`,
  },
  {
    path: '/careers',
    title: 'Careers at Anaxly',
    description: 'Join the team building Anaxly, a personal AI tutor for students in India.',
    body: `<h1>Careers at Anaxly</h1>`,
  },
  {
    path: '/privacy',
    title: 'Privacy Policy | Anaxly',
    description: 'How Anaxly collects, uses and protects your personal data.',
    body: `<h1>Privacy Policy</h1>`,
  },
  {
    path: '/terms',
    title: 'Terms of Service | Anaxly',
    description: 'The terms that govern your use of Anaxly.',
    body: `<h1>Terms of Service</h1>`,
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
