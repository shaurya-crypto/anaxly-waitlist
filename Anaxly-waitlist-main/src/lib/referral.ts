const REF_KEY = 'anaxly_ref'

/** Remembers a ?ref= code from any landing URL so it survives the pricing step. */
export function rememberReferral(code: string | null) {
  if (!code) {
    try { sessionStorage.removeItem(REF_KEY) } catch { /* storage unavailable */ }
    return
  }
  try { sessionStorage.setItem(REF_KEY, code.trim().toUpperCase()) } catch { /* storage unavailable */ }
}

export function storedReferral(): string {
  if (typeof window !== 'undefined') {
    const urlRef = new URLSearchParams(window.location.search).get('ref')?.trim().toUpperCase()
    if (urlRef) {
      rememberReferral(urlRef)
      return urlRef
    }
  }
  try { return sessionStorage.getItem(REF_KEY) ?? '' } catch { return '' }
}
