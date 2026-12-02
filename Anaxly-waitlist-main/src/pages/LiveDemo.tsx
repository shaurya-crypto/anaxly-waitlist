import { type ComponentType, useEffect, useState } from 'react'
import { Link } from 'react-router-dom'
import { Sparkles, Volume2, Activity, Image as ImageIcon, GitBranch, Table as TableIcon, Play } from 'lucide-react'

export default function LiveDemo() {
  const [ClassroomComponent, setClassroomComponent] = useState<ComponentType | null>(null)

  useEffect(() => {
    let cancelled = false
    import('../classroom/LiveDemoClassroom').then((mod) => {
      if (!cancelled) {
        setClassroomComponent(() => mod.default)
      }
    })
    return () => {
      cancelled = true
    }
  }, [])

  if (ClassroomComponent) {
    return <ClassroomComponent />
  }

  return (
    <div className="demo-port min-h-screen bg-[#FAF8F4] text-[#0F172A] pt-28 pb-16 px-4 sm:px-6 flex flex-col items-center justify-center font-sans antialiased">
      <div className="max-w-3xl w-full rounded-3xl border border-[#E5E3DB] bg-white p-8 sm:p-10 shadow-sm text-center space-y-6">
        <div className="inline-flex items-center gap-2 px-3 py-1 rounded-full bg-emerald-50 border border-emerald-200 text-emerald-800 text-xs font-bold uppercase tracking-wider">
          <Sparkles className="w-3.5 h-3.5" />
          <span>5-Minute Live AI Classroom Demo</span>
        </div>
        <h1 className="text-3xl sm:text-4xl font-extrabold tracking-tight text-[#0F172A]">
          Experience 1-on-1 Live AI Tutoring on the Chalkboard
        </h1>
        <p className="text-base text-slate-600 max-w-xl mx-auto leading-relaxed">
          Loading interactive whiteboard, live voice engine, dynamic graphing, flowcharts, and educational media tools…
        </p>
        <div className="grid grid-cols-2 sm:grid-cols-3 gap-3 text-left text-xs text-slate-700 pt-2">
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center gap-2">
            <Volume2 className="w-4 h-4 text-emerald-600 shrink-0" />
            <span>Socratic Live Voice</span>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center gap-2">
            <Activity className="w-4 h-4 text-blue-600 shrink-0" />
            <span>Dynamic Coordinate Graphs</span>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center gap-2">
            <GitBranch className="w-4 h-4 text-amber-600 shrink-0" />
            <span>Full Process Flowcharts</span>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center gap-2">
            <TableIcon className="w-4 h-4 text-purple-600 shrink-0" />
            <span>Comparison Tables</span>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center gap-2">
            <ImageIcon className="w-4 h-4 text-emerald-700 shrink-0" />
            <span>Authentic Diagrams</span>
          </div>
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center gap-2">
            <Play className="w-4 h-4 text-rose-600 shrink-0" />
            <span>Animated Concept Videos</span>
          </div>
        </div>
        <div className="pt-2">
          <Link to="/crash-course" className="text-sm font-semibold text-emerald-700 hover:underline">
            Explore 60-Day Crash Course →
          </Link>
        </div>
      </div>
    </div>
  )
}
