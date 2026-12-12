import { lazy, Suspense } from 'react'

const Classroom = lazy(() => import('../classroom/LiveDemoClassroom'))

export default function LiveDemo() {
  return <Suspense fallback={<div className="demo-port min-h-screen pt-32 px-6 text-center" role="status">Preparing your classroom…</div>}><Classroom /></Suspense>
}
