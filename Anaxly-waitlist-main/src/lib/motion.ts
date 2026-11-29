/**
 * Decorative looping motion (orbit, line field drift, button shimmer, pulse) waits until the
 * visitor interacts or the page has been idle for a few seconds. Constant motion during load
 * keeps the viewport changing, which inflates Speed Index and costs main-thread time on phones.
 */
const READY_CLASS = 'motion-ready'
const IDLE_DELAY_MS = 4000

let ready = typeof document !== 'undefined' && document.documentElement.classList.contains(READY_CLASS)
const waiters: (() => void)[] = []

function markReady() {
  if (ready) return
  ready = true
  document.documentElement.classList.add(READY_CLASS)
  waiters.splice(0).forEach((fn) => fn())
}

export function startMotionGate() {
  if (typeof window === 'undefined' || ready) return
  const events = ['pointerdown', 'keydown', 'touchstart', 'wheel', 'scroll'] as const
  const onFirst = () => {
    events.forEach((e) => window.removeEventListener(e, onFirst))
    markReady()
  }
  events.forEach((e) => window.addEventListener(e, onFirst, { passive: true, once: true }))
  const arm = () => setTimeout(markReady, IDLE_DELAY_MS)
  if (document.readyState === 'complete') arm()
  else window.addEventListener('load', arm, { once: true })
}

/** Runs fn once decorative motion is allowed; returns a cancel function. */
export function whenMotionReady(fn: () => void): () => void {
  if (ready) {
    fn()
    return () => {}
  }
  let cancelled = false
  waiters.push(() => {
    if (!cancelled) fn()
  })
  return () => {
    cancelled = true
  }
}
