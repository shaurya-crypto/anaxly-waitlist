import { lazy, Suspense, useEffect } from 'react'
import { Route, Routes, useLocation, useNavigate } from 'react-router-dom'
import Lenis from 'lenis'
import { gsap } from 'gsap'
import { ScrollTrigger } from 'gsap/ScrollTrigger'
import Nav from './components/Nav'
import Footer from './components/Footer'
import LineField from './components/LineField'
import Landing from './pages/Landing'
const Pricing = lazy(() => import('./pages/Pricing'))
const Join = lazy(() => import('./pages/Join'))
const Careers = lazy(() => import('./pages/Careers'))
const About = lazy(() => import('./pages/About'))
const LiveDemo = lazy(() => import('./pages/LiveDemo'))
import CrashCourse from './pages/CrashCourse'
const HowItWorks = lazy(() => import('./pages/HowItWorks'))
const BoardExamHub = lazy(() => import('./pages/BoardExam').then((m) => ({ default: m.BoardExamHub })))
const RevisionPlan = lazy(() => import('./pages/BoardExam').then((m) => ({ default: m.RevisionPlan })))
const MarkingScheme = lazy(() => import('./pages/BoardExam').then((m) => ({ default: m.MarkingScheme })))
const Privacy = lazy(() => import('./pages/Legal').then((m) => ({ default: m.Privacy })))
const Terms = lazy(() => import('./pages/Legal').then((m) => ({ default: m.Terms })))
const Refund = lazy(() => import('./pages/Legal').then((m) => ({ default: m.Refund })))
const Cookies = lazy(() => import('./pages/Legal').then((m) => ({ default: m.Cookies })))
import NotFound from './pages/NotFound'
import { rememberReferral } from './lib/referral'
import { useRouteMeta } from './seo/useRouteMeta'
import { usePageReveal } from './components/usePageReveal'

gsap.registerPlugin(ScrollTrigger)

export default function App() {
  const navigate = useNavigate()
  const { pathname, search } = useLocation()
  useRouteMeta(pathname)
  usePageReveal(pathname)

  // Keep a ?ref= code from any page so it is prefilled on the join step.
  useEffect(() => {
    const ref = new URLSearchParams(search).get('ref')
    if (ref) rememberReferral(ref)
  }, [search])

  useEffect(() => {
    const lenis = new Lenis({ lerp: 0.09 })
    lenis.on('scroll', ScrollTrigger.update)
    const tick = (t: number) => lenis.raf(t * 1000)
    gsap.ticker.add(tick)
    gsap.ticker.lagSmoothing(0)
    return () => {
      gsap.ticker.remove(tick)
      lenis.destroy()
    }
  }, [])

  useEffect(() => {
    window.scrollTo(0, 0)
    const id = setTimeout(() => ScrollTrigger.refresh(), 100)
    return () => clearTimeout(id)
  }, [pathname])

  // "Reserve my seat" opens the Crash Course pricing page.
  const reserve = () => navigate('/crash-course')
  const isDemoRoute = pathname === '/demo' || pathname === '/demo/'

  return (
    <>
      {!isDemoRoute && <LineField />}
      {!isDemoRoute && <Nav onReserve={reserve} />}
      <main>
        <Suspense fallback={null}>
        <Routes>
          <Route path="/" element={<Landing onReserve={reserve} />} />
          <Route path="/reserve" element={<Pricing selectOnly />} />
          <Route path="/pricing" element={<Pricing />} />
          <Route path="/crash-course" element={<CrashCourse />} />
          {[9, 10, 11, 12].map((n) => (
            <Route key={n} path={`/crash-course/class-${n}`} element={<CrashCourse key={n} forClass={n} />} />
          ))}
          <Route path="/how-it-works" element={<HowItWorks />} />
          <Route path="/cbse-board-exam" element={<BoardExamHub />} />
          <Route path="/cbse-board-exam/revision-plan" element={<RevisionPlan />} />
          <Route path="/cbse-board-exam/marking-scheme" element={<MarkingScheme />} />
          <Route path="/join" element={<Join />} />
          <Route path="/about" element={<About />} />
          <Route path="/demo" element={<LiveDemo />} />
          <Route path="/careers" element={<Careers />} />
          <Route path="/privacy" element={<Privacy />} />
          <Route path="/terms" element={<Terms />} />
          <Route path="/refund" element={<Refund />} />
          <Route path="/cookies" element={<Cookies />} />
          <Route path="*" element={<NotFound />} />
        </Routes>
        </Suspense>
      </main>
      {!isDemoRoute && <Footer onReserve={reserve} />}
    </>
  )
}
