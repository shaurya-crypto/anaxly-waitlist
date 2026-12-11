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

// Fade out the boot loader from index.html once the app is painted and fonts are ready
// (shown at least 600 ms so it never flashes, at most ~4 s so it never blocks).
const loader = document.getElementById('app-loader')
if (loader) {
  const started = performance.now()
  let hidden = false
  const hide = () => {
    if (hidden) return
    hidden = true
    const wait = Math.max(0, 600 - (performance.now() - started))
    window.setTimeout(() => {
      loader.classList.add('done')
      window.setTimeout(() => loader.remove(), 600)
    }, wait)
  }
  requestAnimationFrame(() => {
    Promise.race([document.fonts.ready, new Promise((r) => window.setTimeout(r, 2500))]).then(hide)
  })
  window.setTimeout(hide, 4000)
}
