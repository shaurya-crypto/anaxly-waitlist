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
