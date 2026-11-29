/* oxlint-disable react/only-export-components -- build-time SSR entry, never hot-reloaded */
import { StrictMode } from 'react'
import { StaticRouter } from 'react-router'
import App from './App'
import { ErrorBoundary } from './pages/NotFound'

export { prerenderToNodeStream } from 'react-dom/static'
export { ROUTES } from './seo/routes'

/** Build-time only (scripts/prerender.mjs): the app tree for one route. */
export const element = (url: string) => (
  <StrictMode>
    <StaticRouter location={url}>
      <ErrorBoundary>
        <App />
      </ErrorBoundary>
    </StaticRouter>
  </StrictMode>
)
