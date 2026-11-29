import { StrictMode } from 'react'
import { createRoot, hydrateRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import App from './App'
import { startMotionGate } from './lib/motion'
import { ErrorBoundary } from './pages/NotFound'
import '@fontsource-variable/inter/wght.css'
import '@fontsource-variable/inter/wght-italic.css'
import './index.css'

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

// Public routes are prerendered at build time (scripts/prerender.mjs): hydrate them so the
// server HTML stays on screen. Funnel pages and the 404 ship an empty #root: render normally.
startMotionGate()

if (container.firstElementChild) hydrateRoot(container, app)
else createRoot(container).render(app)
