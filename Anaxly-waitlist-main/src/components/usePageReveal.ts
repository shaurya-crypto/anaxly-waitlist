import { useEffect } from 'react'

/**
 * Site-wide polish for inner pages (Magic UI "Blur Fade" + Vengeance UI glow card):
 * cards and section headings blur-fade in on scroll, and .lift-card tracks the cursor for its glow.
 * Classes are only added by JS, so server-rendered HTML stays fully visible without it.
 */
export function usePageReveal(pathname: string) {
  useEffect(() => {
    if (pathname === '/' || window.matchMedia('(prefers-reduced-motion: reduce)').matches) return
    const els = Array.from(document.querySelectorAll<HTMLElement>('.pricing-port .lift-card, .pricing-port h2, .pricing-port table'))
      .filter((el) => el.getBoundingClientRect().top > window.innerHeight * 0.9)
    els.forEach((el) => el.classList.add('rv'))
    const io = new IntersectionObserver((entries) => {
      entries.forEach((e) => {
        if (!e.isIntersecting) return
        e.target.classList.add('rv-in')
        io.unobserve(e.target)
      })
    }, { rootMargin: '0px 0px -8% 0px' })
    els.forEach((el) => io.observe(el))

    const move = (e: PointerEvent) => {
      const card = (e.target as HTMLElement).closest?.<HTMLElement>('.lift-card')
      if (!card) return
      const r = card.getBoundingClientRect()
      card.style.setProperty('--mx', `${e.clientX - r.left}px`)
      card.style.setProperty('--my', `${e.clientY - r.top}px`)
    }
    document.addEventListener('pointermove', move, { passive: true })
    return () => {
      io.disconnect()
      document.removeEventListener('pointermove', move)
      els.forEach((el) => el.classList.remove('rv', 'rv-in'))
    }
  }, [pathname])
}
