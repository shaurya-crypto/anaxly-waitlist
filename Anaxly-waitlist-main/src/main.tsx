import { StrictMode } from 'react'
import { createRoot, hydrateRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App'
import { startMotionGate } from './lib/motion'
import { ErrorBoundary } from './pages/NotFound'
import '@fontsource-variable/inter/wght.css'
import '@fontsource-variable/inter/wght-italic.css'
import './index.css'

const PRERENDERED_PATHS = new Set([
  '/',
  '/crash-course',
  '/crash-course/class-9',
  '/crash-course/class-10',
  '/crash-course/class-11',
  '/crash-course/class-12',
  '/how-it-works',
  '/cbse-board-exam',
  '/cbse-board-exam/revision-plan',
  '/cbse-board-exam/marking-scheme',
  '/pricing',
  '/demo',
  '/about',
  '/careers',
  '/privacy',
  '/terms',
  '/refund',
  '/cookies',
])

const container = document.getElementById('root')!
const app = (
  <StrictMode>
    <BrowserRouter>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </BrowserRouter>
  </StrictMode>
)

startMotionGate()

const cleanPath = window.location.pathname.replace(/\/+$/, '') || '/'
const canHydrate = Boolean(container.firstElementChild) && PRERENDERED_PATHS.has(cleanPath)

if (canHydrate) {
  hydrateRoot(container, app)
} else {
  if (container.firstElementChild) container.innerHTML = ''
  createRoot(container).render(app)
}

// Boot screen from index.html. First visit in a session: play the intro video, then fade.
// Otherwise (or reduced motion): short wordmark loader, shown 600 ms to ~4 s.
const loader = document.getElementById('app-loader')
if (loader) {
  const started = performance.now()
  let hidden = false
  const hide = (minMs: number) => {
    if (hidden) return
    hidden = true
    const wait = Math.max(0, minMs - (performance.now() - started))
    window.setTimeout(() => {
      loader.classList.add('done')
      window.setTimeout(() => loader.remove(), 600)
    }, wait)
  }
  const intro = document.documentElement.classList.contains('intro')
    ? loader.querySelector<HTMLVideoElement>('.ld-intro')
    : null

  if (intro) {
    try { sessionStorage.setItem('anaxly-intro-seen', '1') } catch { /* private mode */ }
    const finish = () => hide(0)
    // The clip ends on black frames: fade out just before them.
    intro.addEventListener('timeupdate', () => {
      if (intro.duration && intro.currentTime >= intro.duration - 0.45) finish()
    })
    intro.addEventListener('ended', finish)
    intro.addEventListener('error', finish)
    loader.querySelector('.ld-skip')?.addEventListener('click', finish)
    intro.play().catch(finish)
    window.setTimeout(finish, 8000)
  } else {
    requestAnimationFrame(() => {
      Promise.race([document.fonts.ready, new Promise((r) => window.setTimeout(r, 2500))]).then(() => hide(600))
    })
    window.setTimeout(() => hide(0), 4000)
  }
}
