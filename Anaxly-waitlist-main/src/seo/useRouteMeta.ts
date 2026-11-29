import { useEffect } from 'react'
import { canonicalFor, findRoute } from './routes'

function setTag(selector: string, create: () => HTMLElement, attr: string, value: string | null) {
  let el = document.head.querySelector<HTMLElement>(selector)
  if (value === null) {
    el?.remove()
    return
  }
  if (!el) {
    el = create()
    document.head.appendChild(el)
  }
  el.setAttribute(attr, value)
}

/** Keeps title, description, canonical and robots in sync on client-side navigation. */
export function useRouteMeta(pathname: string) {
  useEffect(() => {
    const r = findRoute(pathname)
    document.title = r.title
    setTag('meta[name="description"]', () => Object.assign(document.createElement('meta'), { name: 'description' }), 'content', r.description)
    setTag('link[rel="canonical"]', () => Object.assign(document.createElement('link'), { rel: 'canonical' }), 'href', r.noindex ? null : canonicalFor(r))
    setTag('meta[name="robots"]', () => Object.assign(document.createElement('meta'), { name: 'robots' }), 'content', r.noindex ? 'noindex, follow' : null)
  }, [pathname])
}
