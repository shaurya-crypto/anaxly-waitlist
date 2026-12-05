// Supabase Edge Function: educational image search, video search, SSRF-safe media proxy, and fallback SVG generator.
// Replicates the main app /api/diagram/{search-image,search-video,proxy,generate} routes without exposing keys.

import { json, withCors } from '../_shared/cors.ts'
import { clientIp, withinRateLimit } from '../_shared/rateLimit.ts'

// Per-IP hourly caps per action, plus a global cap on the Gemini-backed action.
const ACTION_LIMITS: Record<string, number> = {
  'search-image': 120,
  'search-video': 60,
  proxy: 300,
  'generate-svg': 20,
}
const GENERATE_SVG_GLOBAL_PER_HOUR = 500

const PROXY_MAX_BYTES = 8 * 1024 * 1024
const PROXY_MAX_REDIRECTS = 3

const UNSAFE_PATTERNS = [
  'porn', 'nsfw', 'nude', 'naked', 'xxx', 'hentai', 'erotic', 'lingerie', 'bikini',
  'gore', 'bloodshed', 'murder', 'suicide', 'self-harm', 'drug', 'cocaine', 'heroin',
  'gambling', 'casino', 'weapon', 'terrorism', 'extremism', 'meme', 'tiktok',
]

const STOCK_WATERMARK_DOMAINS = [
  'shutterstock.com', 'gettyimages.com', 'istockphoto.com', 'alamy.com',
  'depositphotos.com', '123rf.com', 'dreamstime.com', 'vecteezy.com', 'freepik.com',
  'pixnio.com', 'pixabay.com', 'unsplash.com', 'pexels.com', 'pxhere.com',
]

const BLOCKED_POLITICAL_WORDS = [
  'ballot', 'election', 'proposition', 'senator', 'congress', 'vote', 'democrat',
  'republican', 'campaign', 'politician', 'president', 'governor',
]

const STOPWORDS = new Set([
  'the', 'is', 'a', 'an', 'of', 'in', 'to', 'for', 'and', 'or', 'on', 'with',
  'showing', 'diagram', 'image', 'picture', 'illustration', 'labeled', 'clean',
  'cbse', 'ncert', 'class', 'chapter', 'concept', 'how', 'what', 'why',
])

function isSafeText(text: string): boolean {
  const lower = text.toLowerCase()
  return !UNSAFE_PATTERNS.some((w) => lower.includes(w)) && !BLOCKED_POLITICAL_WORDS.some((w) => lower.includes(w))
}

function isSafeImageUrl(url: string, title = '', desc = ''): boolean {
  if (!url || !/^https?:\/\//i.test(url)) return false
  const lowerUrl = url.toLowerCase()
  if (STOCK_WATERMARK_DOMAINS.some((d) => lowerUrl.includes(d))) return false
  if (lowerUrl.endsWith('.svg') && lowerUrl.includes('shutterstock')) return false
  return isSafeText(`${url} ${title} ${desc}`)
}

function extractConciseKeywords(raw: string, subject?: string): string {
  const cleaned = raw
    .replace(/[^a-zA-Z0-9\s\-]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length > 2 && !STOPWORDS.has(w.toLowerCase()))
    .slice(0, 5)
    .join(' ')
  if (!cleaned) return subject ? `${subject} diagram` : raw.slice(0, 60)
  return subject && !cleaned.toLowerCase().includes(subject.toLowerCase())
    ? `${cleaned} ${subject}`.trim()
    : cleaned
}

function scoreImageCandidate(url: string, title: string, queryWords: string[], source: string): number {
  let score = 0
  const hay = `${url} ${title}`.toLowerCase()
  let matches = 0
  for (const w of queryWords) {
    if (hay.includes(w)) matches++
  }
  if (queryWords.length >= 2 && matches < 1) score -= 50
  score += Math.round((matches / Math.max(queryWords.length, 1)) * 80)
  if (source === 'wikipedia') score += 45
  if (source === 'wikimedia') score += 35
  if (/\b(diagram|labeled|structure|chloroplast|photosynthesis|coordinate|graph|cartesian|quadrant|schematic)\b/i.test(hay)) {
    score += 30
  }
  if (STOCK_WATERMARK_DOMAINS.some((d) => url.toLowerCase().includes(d))) score -= 120
  if (/\.(png|jpg|jpeg|webp)(\?|$)/i.test(url)) score += 15
  if (/logo|icon|avatar|badge|favicon/i.test(url)) score -= 60
  return score
}

async function searchBingImages(query: string): Promise<Array<{ url: string; title: string; source: string }>> {
  try {
    const suffix = /\b(map|diagram|chart|graph|photo|structure)\b/i.test(query) ? '' : ' labeled diagram'
    const searchUrl = `https://www.bing.com/images/search?q=${encodeURIComponent(query + suffix)}&adlt=strict&first=1`
    const res = await fetch(searchUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        Accept: 'text/html,application/xhtml+xml',
      },
      signal: AbortSignal.timeout(8000),
    })
    if (!res.ok) return []
    const html = await res.text()
    const results: Array<{ url: string; title: string; source: string }> = []
    const murlRegex = /murl&quot;:&quot;(https?:\/\/[^&]+?)&quot;/g
    let match: RegExpExecArray | null
    while ((match = murlRegex.exec(html)) !== null && results.length < 12) {
      const url = match[1].replace(/\\u002f/g, '/')
      const windowSlice = html.slice(Math.max(0, match.index - 600), Math.min(html.length, match.index + 600))
      const tMatch = windowSlice.match(/t&quot;:&quot;([^&]*?)&quot;/)
      const itemTitle = (tMatch?.[1] || '').replace(/\\u002f/g, '/')
      if (isSafeImageUrl(url, itemTitle)) {
        results.push({ url, title: itemTitle, source: 'bing' })
      }
    }
    return results
  } catch {
    return []
  }
}

async function searchWikipediaImages(query: string): Promise<Array<{ url: string; title: string; source: string }>> {
  try {
    const url = `https://en.wikipedia.org/w/api.php?action=query&generator=search&gsrsearch=${encodeURIComponent(query)}&gsrlimit=5&prop=pageimages&piprop=thumbnail|original&pithumbsize=1000&format=json&origin=*`
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'AnaxlyBot/1.0 (https://www.anaxly.in; mailto:support@anaxly.in)',
        'Api-User-Agent': 'AnaxlyBot/1.0 (https://www.anaxly.in; mailto:support@anaxly.in)',
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(7000),
    })
    if (!res.ok) return []
    const data = await res.json()
    const pages = Object.values(data?.query?.pages || {}) as Array<Record<string, unknown>>
    const results: Array<{ url: string; title: string; source: string }> = []
    for (const p of pages) {
      const thumb = (p.thumbnail as { source?: string } | undefined)?.source
      const orig = (p.original as { source?: string } | undefined)?.source
      const imgUrl = thumb || orig
      const title = String(p.title || query)
      if (imgUrl && isSafeImageUrl(imgUrl, title) && !imgUrl.toLowerCase().endsWith('.tif')) {
        results.push({ url: imgUrl, title, source: 'wikipedia' })
      }
    }
    return results
  } catch {
    return []
  }
}

async function searchWikimediaImages(query: string): Promise<Array<{ url: string; title: string; source: string }>> {
  try {
    const url = `https://commons.wikimedia.org/w/api.php?action=query&generator=search&gsrnamespace=6&gsrsearch=${encodeURIComponent(query)}&gsrlimit=6&prop=imageinfo&iiprop=url|mime&iiurlwidth=1000&format=json&origin=*`
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'AnaxlyBot/1.0 (https://www.anaxly.in; mailto:support@anaxly.in)',
        'Api-User-Agent': 'AnaxlyBot/1.0 (https://www.anaxly.in; mailto:support@anaxly.in)',
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(7000),
    })
    if (!res.ok) return []
    const data = await res.json()
    const pages = Object.values(data?.query?.pages || {}) as Array<{ title?: string; imageinfo?: Array<{ url?: string; thumburl?: string; mime?: string }> }>
    const results: Array<{ url: string; title: string; source: string }> = []
    for (const p of pages) {
      const info = p.imageinfo?.[0]
      const imgUrl = info?.thumburl || info?.url
      const title = p.title || query
      if (imgUrl && isSafeImageUrl(imgUrl, title) && !/\.pdf$/i.test(imgUrl)) {
        results.push({ url: imgUrl, title, source: 'wikimedia' })
      }
    }
    return results
  } catch {
    return []
  }
}

async function searchOpenverseImages(query: string): Promise<Array<{ url: string; title: string; source: string }>> {
  try {
    const url = `https://api.openverse.org/v1/images/?q=${encodeURIComponent(query)}&page_size=6&mature=false`
    const res = await fetch(url, {
      headers: {
        'User-Agent': 'AnaxlyLiveDemo/1.0',
        Accept: 'application/json',
      },
      signal: AbortSignal.timeout(7000),
    })
    if (!res.ok) return []
    const data = await res.json()
    const items = (data?.results || []) as Array<{ url?: string; thumbnail?: string; title?: string; filetype?: string }>
    const results: Array<{ url: string; title: string; source: string }> = []
    for (const item of items) {
      const imgUrl = (item.filetype === 'svg' && item.thumbnail) ? item.thumbnail : (item.url || item.thumbnail)
      const title = item.title || query
      if (imgUrl && isSafeImageUrl(imgUrl, title)) {
        results.push({ url: imgUrl, title, source: 'wikimedia' })
      }
    }
    return results
  } catch {
    return []
  }
}

const CURATED_DEMO_IMAGES: Array<{ keywords: RegExp; url: string; title: string }> = [
  {
    keywords: /\b(photosynthesis|chloroplast|chlorophyll|calvin|thylakoid|grana|stroma|leaf|plant|autotroph|stomata)\b/i,
    url: 'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcRsO_lFOYenEelvCOJSxszoSn2al0Wr6TyOgwG6i2xD4A&s=10',
    title: 'Photosynthesis Overview & Light/Dark Reaction Diagram',
  },
  {
    keywords: /\b(photosynthesis|chloroplast|chlorophyll|calvin|thylakoid|grana|stroma|leaf|plant|autotroph|stomata)\b/i,
    url: 'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcRI56UFemPejR5ofog21A_2-fZN90fOaMArJdqirPUKzA&s=10',
    title: 'Chloroplast Structure & Photosynthesis Mechanism Diagram',
  },
  {
    keywords: /\b(coordinate|cartesian|quadrant|abscissa|ordinate|distance formula|section formula|midpoint|graph|plane)\b/i,
    url: 'https://encrypted-tbn0.gstatic.com/images?q=tbn:ANd9GcRi9lQMgLL3c31wsFUYNfCqxn69O7H5Csn4l_9snxQdkg&s=10',
    title: 'Cartesian Coordinate Plane & Quadrants Diagram',
  },
]

async function handleSearchImage(rawQuery: string, subject?: string) {
  const curated = CURATED_DEMO_IMAGES.filter((item) => item.keywords.test(`${rawQuery} ${subject || ''}`))
  if (curated.length > 0) {
    return {
      imageUrl: curated[0].url,
      title: curated[0].title,
      description: rawQuery,
      source: 'curated',
      images: curated.map((c) => ({
        url: c.url,
        title: c.title,
        description: rawQuery,
        source: 'curated',
      })),
      candidates: curated.map((c) => c.url),
    }
  }

  const concise = extractConciseKeywords(rawQuery, subject)
  const queryWords = concise.toLowerCase().split(/\s+/).filter((w) => w.length > 2)

  const [bing, wiki, commons, openverse] = await Promise.all([
    searchBingImages(concise),
    searchWikipediaImages(concise),
    searchWikimediaImages(concise),
    searchOpenverseImages(`${concise} diagram`),
  ])

  let pool = [...bing, ...wiki, ...commons, ...openverse]
  if (pool.filter((c) => queryWords.some((w) => `${c.url} ${c.title}`.toLowerCase().includes(w))).length === 0 && queryWords.length > 1) {
    const [wikiFallback, commonsFallback, ovFallback] = await Promise.all([
      searchWikipediaImages(queryWords[0]),
      searchWikimediaImages(queryWords[0]),
      searchOpenverseImages(`${queryWords[0]} diagram`),
    ])
    pool = [...pool, ...wikiFallback, ...commonsFallback, ...ovFallback]
  }

  const seen = new Set<string>()
  const minMatches = queryWords.length >= 2 ? 2 : 1
  const matchCount = (c: { url: string; title: string }) => {
    const hay = `${c.url} ${c.title}`.toLowerCase()
    return queryWords.filter((w) => hay.includes(w)).length
  }
  const strictPool = pool.filter((c) => matchCount(c) >= minMatches)
  const effectivePool = strictPool.length > 0 ? strictPool : pool
  const merged = effectivePool
    .filter((c) => {
      if (seen.has(c.url)) return false
      seen.add(c.url)
      if (queryWords.length > 0 && matchCount(c) === 0) {
        return false
      }
      return true
    })
    .map((c) => ({ ...c, score: scoreImageCandidate(c.url, c.title, queryWords, c.source) }))
    .sort((a, b) => b.score - a.score)

  const best = merged[0]
  return {
    imageUrl: best?.url || '',
    title: best?.title || rawQuery,
    description: rawQuery,
    source: best?.source || 'none',
    images: merged.slice(0, 6).map((c) => ({
      url: c.url,
      title: c.title,
      description: rawQuery,
      source: c.source,
    })),
    candidates: merged.slice(0, 6).map((c) => c.url),
  }
}

function parseDurationSeconds(text: string): number {
  const parts = text.trim().split(':').map((n) => Number(n))
  if (parts.some((n) => Number.isNaN(n))) return 0
  if (parts.length === 2) return parts[0] * 60 + parts[1]
  if (parts.length === 3) return parts[0] * 3600 + parts[1] * 60 + parts[2]
  return 0
}

async function handleSearchVideo(rawQuery: string, subject?: string) {
  const concise = extractConciseKeywords(rawQuery, subject)
  const searchQuery = `animated short video showing animation to understand ${concise}`
  try {
    const res = await fetch(
      `https://www.youtube.com/results?search_query=${encodeURIComponent(searchQuery)}`,
      {
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          'Accept-Language': 'en-US,en;q=0.9',
        },
        signal: AbortSignal.timeout(9000),
      },
    )
    if (!res.ok) return { error: 'YouTube search failed', candidates: [] }
    const html = await res.text()
    const match = html.match(/var ytInitialData = (\{[\s\S]*?\});<\/script>/)
    if (!match) return { error: 'No video results found', candidates: [] }
    const data = JSON.parse(match[1])
    const contents =
      data?.contents?.twoColumnSearchResultsRenderer?.primaryContents?.sectionListRenderer?.contents?.[0]
        ?.itemSectionRenderer?.contents || []

    const candidates: Array<{
      videoId: string
      title: string
      duration: string
      channel: string
      thumbnail: string
      score: number
    }> = []

    for (const item of contents) {
      const v = item?.videoRenderer
      if (!v?.videoId) continue
      const title = v.title?.runs?.map((r: { text?: string }) => r.text || '').join('') || ''
      const duration = v.lengthText?.simpleText || ''
      const channel = v.ownerText?.runs?.[0]?.text || ''
      const sec = parseDurationSeconds(duration)
      if (!title || !isSafeText(title) || sec > 780) continue

      let score = 0
      const lower = title.toLowerCase()
      if (/animat|3d|simulation|visual|how it works/.test(lower)) score += 45
      if (/ncert|cbse|class 10|class 9|khan|don't memorise|physics wallah|ted-ed|amoeba sisters/.test(`${lower} ${channel.toLowerCase()}`)) {
        score += 30
      }
      if (sec >= 45 && sec <= 420) score += 25
      for (const w of concise.toLowerCase().split(/\s+/)) {
        if (w.length > 2 && lower.includes(w)) score += 15
      }

      candidates.push({
        videoId: v.videoId,
        title,
        duration,
        channel,
        thumbnail: `https://i.ytimg.com/vi/${v.videoId}/hqdefault.jpg`,
        score,
      })
    }

    candidates.sort((a, b) => b.score - a.score)
    const best = candidates[0]
    if (!best) return { error: 'No suitable animated educational video found', candidates: [] }

    const primaryVideoUrl = `https://www.youtube.com/embed/${best.videoId}?rel=0&modestbranding=1`
    return {
      videoUrl: primaryVideoUrl,
      watchUrl: `https://www.youtube.com/watch?v=${best.videoId}`,
      videoId: best.videoId,
      mimeType: 'video/youtube',
      title: best.title,
      channel: best.channel,
      duration: best.duration,
      thumbnail: best.thumbnail,
      source: 'youtube',
      videos: candidates.slice(0, 4).map((c) => ({
        url: `https://www.youtube.com/embed/${c.videoId}?rel=0&modestbranding=1`,
        videoUrl: `https://www.youtube.com/embed/${c.videoId}?rel=0&modestbranding=1`,
        videoId: c.videoId,
        title: c.title,
        description: `${c.channel ? c.channel + ' • ' : ''}${c.duration || ''}`.trim(),
        duration: c.duration,
        channel: c.channel,
        thumbnail: c.thumbnail,
        mimeType: 'video/youtube',
      })),
      candidates: candidates.slice(0, 4).map((c) => ({
        videoUrl: `https://www.youtube.com/embed/${c.videoId}?rel=0&modestbranding=1`,
        videoId: c.videoId,
        title: c.title,
        duration: c.duration,
        channel: c.channel,
        thumbnail: c.thumbnail,
        mimeType: 'video/youtube',
      })),
    }
  } catch (err) {
    console.error('demo-media search-video error:', err)
    return { error: 'Failed to search video', candidates: [] }
  }
}

function ipv4ToInt(ip: string): number | null {
  const parts = ip.split('.')
  if (parts.length !== 4) return null
  let n = 0
  for (const p of parts) {
    if (!/^\d{1,3}$/.test(p)) return null
    const v = Number(p)
    if (v > 255) return null
    n = n * 256 + v
  }
  return n
}

function isPrivateIpv4(ip: string): boolean {
  const n = ipv4ToInt(ip)
  if (n === null) return true
  const inRange = (base: string, bits: number) => {
    const b = ipv4ToInt(base)!
    const size = 2 ** (32 - bits)
    return n >= b && n < b + size
  }
  return (
    inRange('0.0.0.0', 8) || inRange('10.0.0.0', 8) || inRange('100.64.0.0', 10) ||
    inRange('127.0.0.0', 8) || inRange('169.254.0.0', 16) || inRange('172.16.0.0', 12) ||
    inRange('192.0.0.0', 24) || inRange('192.0.2.0', 24) || inRange('192.168.0.0', 16) ||
    inRange('198.18.0.0', 15) || inRange('198.51.100.0', 24) || inRange('203.0.113.0', 24) ||
    inRange('224.0.0.0', 4) || inRange('240.0.0.0', 4)
  )
}

function isPrivateIpv6(ip: string): boolean {
  const h = ip.toLowerCase().replace(/^\[|\]$/g, '')
  if (h === '::' || h === '::1') return true
  const mapped = h.match(/^::ffff:(\d+\.\d+\.\d+\.\d+)$/)
  if (mapped) return isPrivateIpv4(mapped[1])
  if (h.startsWith('::ffff:')) return true // hex-form mapped IPv4: refuse rather than decode
  return /^(fc|fd|fe8|fe9|fea|feb|ff|64:ff9b:|2001:db8:|100::)/.test(h)
}

/** Rejects hostnames that are, or resolve to, loopback / private / link-local / reserved addresses. */
async function isBlockedDestination(hostname: string): Promise<boolean> {
  const h = hostname.toLowerCase().replace(/\.$/, '')
  if (!h || h === 'localhost' || h.endsWith('.localhost') || h.endsWith('.local') || h.endsWith('.internal')) return true

  if (h.startsWith('[') || h.includes(':')) return isPrivateIpv6(h)
  // Dotted-quad IPv4 (URL parsing already normalises decimal/hex/octal forms to this).
  if (/^\d+\.\d+\.\d+\.\d+$/.test(h)) return isPrivateIpv4(h)

  try {
    const [v4, v6] = await Promise.all([
      Deno.resolveDns(h, 'A').catch(() => [] as string[]),
      Deno.resolveDns(h, 'AAAA').catch(() => [] as string[]),
    ])
    if (v4.length === 0 && v6.length === 0) return true
    return v4.some(isPrivateIpv4) || v6.some(isPrivateIpv6)
  } catch {
    return true
  }
}

async function handleProxy(targetUrl: string, asDataUrl: boolean): Promise<Response> {
  let current: URL
  try {
    current = new URL(targetUrl)
  } catch {
    return json({ error: 'Invalid URL' }, 400)
  }

  try {
    let upstream: Response | null = null
    // Follow redirects manually so every hop is re-validated.
    for (let hop = 0; hop <= PROXY_MAX_REDIRECTS; hop++) {
      if ((current.protocol !== 'http:' && current.protocol !== 'https:') || current.username || current.password
        || await isBlockedDestination(current.hostname)) {
        return json({ error: 'URL not allowed' }, 403)
      }
      const res = await fetch(current.toString(), {
        redirect: 'manual',
        headers: {
          'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
          Accept: 'image/avif,image/webp,image/apng,image/svg+xml,image/*;q=0.8',
          Referer: `${current.origin}/`,
        },
        signal: AbortSignal.timeout(10000),
      })
      if (res.status >= 300 && res.status < 400) {
        const loc = res.headers.get('location')
        await res.body?.cancel()
        if (!loc) return json({ error: 'Bad redirect' }, 502)
        current = new URL(loc, current)
        continue
      }
      upstream = res
      break
    }
    if (!upstream) return json({ error: 'Too many redirects' }, 502)

    if (!upstream.ok) {
      await upstream.body?.cancel()
      return json({ error: `Upstream returned ${upstream.status}` }, 502)
    }

    // Only images may pass through. SVG is allowed but served under a CSP sandbox (see below).
    const contentType = (upstream.headers.get('content-type') || '').split(';')[0].trim().toLowerCase()
    if (!/^image\/(png|jpe?g|gif|webp|avif|bmp|svg\+xml)$/.test(contentType)) {
      await upstream.body?.cancel()
      return json({ error: 'Unsupported media type' }, 415)
    }

    const declared = Number(upstream.headers.get('content-length') || 0)
    if (declared > PROXY_MAX_BYTES) {
      await upstream.body?.cancel()
      return json({ error: 'Media too large' }, 413)
    }
    const chunks: Uint8Array[] = []
    let total = 0
    const reader = upstream.body!.getReader()
    while (true) {
      const { done, value } = await reader.read()
      if (done) break
      total += value.byteLength
      if (total > PROXY_MAX_BYTES) {
        await reader.cancel()
        return json({ error: 'Media too large' }, 413)
      }
      chunks.push(value)
    }
    const bytesAll = new Uint8Array(total)
    let offset = 0
    for (const c of chunks) {
      bytesAll.set(c, offset)
      offset += c.byteLength
    }
    const buf = bytesAll.buffer

    if (asDataUrl) {
      const bytes = new Uint8Array(buf)
      let bin = ''
      const chunk = 0x8000
      for (let i = 0; i < bytes.length; i += chunk) {
        bin += String.fromCharCode(...bytes.subarray(i, i + chunk))
      }
      const b64 = btoa(bin)
      const encoded = `data:${contentType.split(';')[0]};base64,${b64}`
      return json({ success: true, dataURL: encoded, dataUrl: encoded, mimeType: contentType })
    }

    return new Response(buf, {
      status: 200,
      headers: {
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=3600',
        // Neutralise script in proxied SVGs if the URL is opened directly.
        'Content-Security-Policy': "default-src 'none'; style-src 'unsafe-inline'; sandbox",
        'X-Content-Type-Options': 'nosniff',
      },
    })
  } catch (err) {
    console.error('demo-media proxy error:', err)
    return json({ error: 'Proxy fetch failed' }, 502)
  }
}

async function handleGenerateSvg(prompt: string, title?: string) {
  const apiKey = Deno.env.get('GEMINI_API_KEY')
  if (!apiKey) return { error: 'Missing GEMINI_API_KEY', svg: '' }

  try {
    const res = await fetch(
      `https://generativelanguage.googleapis.com/v1beta/models/gemini-2.5-flash:generateContent?key=${encodeURIComponent(apiKey)}`,
      {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          contents: [
            {
              role: 'user',
              parts: [
                {
                  text: `Create a clean educational chalkboard diagram SVG (strictly <svg viewBox="0 0 800 500" xmlns="http://www.w3.org/2000/svg">...</svg>, transparent/dark background compatible, crisp chalk white #ffffff, sky #7dd3fc, gold #fde047, emerald #86efac strokes, clear sans-serif labels, NO markdown fences) for: ${title || prompt}. Details: ${prompt}`,
                },
              ],
            },
          ],
          generationConfig: { temperature: 0.2 },
        }),
        signal: AbortSignal.timeout(14000),
      },
    )
    if (!res.ok) return { error: 'SVG generation failed', svg: '' }
    const data = await res.json()
    const raw = data?.candidates?.[0]?.content?.parts?.[0]?.text || ''
    const svgMatch = raw.match(/<svg[\s\S]*<\/svg>/i)
    return { svg: svgMatch ? sanitizeSvg(svgMatch[0]) : '' }
  } catch {
    return { error: 'SVG generation timeout', svg: '' }
  }
}

/**
 * Strips active content from model-generated SVG: script/foreignObject/iframe/embed elements,
 * on* event attributes, and javascript:/data: URLs in href-like attributes.
 */
function sanitizeSvg(svg: string): string {
  let out = svg
  out = out.replace(/<\s*(script|foreignObject|iframe|embed|object|audio|video|handler|listener)\b[\s\S]*?<\s*\/\s*\1\s*>/gi, '')
  out = out.replace(/<\s*(script|foreignObject|iframe|embed|object|audio|video|handler|listener)\b[^>]*\/?>/gi, '')
  out = out.replace(/\s+on[a-z]+\s*=\s*("[^"]*"|'[^']*'|[^\s>]+)/gi, '')
  out = out.replace(
    /\s+((?:xlink:)?href|src|action|formaction|from|to|values)\s*=\s*("\s*(?:javascript|data|vbscript):[^"]*"|'\s*(?:javascript|data|vbscript):[^']*'|(?:javascript|data|vbscript):[^\s>]+)/gi,
    '',
  )
  out = out.replace(/<!ENTITY[\s\S]*?>/gi, '')
  return out
}

Deno.serve(withCors(async (req) => {
  const url = new URL(req.url)
  let body: Record<string, unknown> = {}
  if (req.method === 'POST') {
    body = await req.json().catch(() => ({}))
  } else if (req.method !== 'GET') {
    return json({ error: 'method_not_allowed' }, 405)
  }

  const action = String(body.action || url.searchParams.get('action') || '')

  const perIpLimit = ACTION_LIMITS[action]
  if (perIpLimit !== undefined) {
    const checks = [withinRateLimit(`demo-media:${action}:ip:${clientIp(req)}`, perIpLimit, 3600)]
    if (action === 'generate-svg') checks.push(withinRateLimit('demo-media:generate-svg:global', GENERATE_SVG_GLOBAL_PER_HOUR, 3600))
    if ((await Promise.all(checks)).some((ok) => !ok)) {
      return json({ error: 'rate_limited' }, 429)
    }
  }

  if (action === 'search-image') {
    const query = String(body.query || body.q || url.searchParams.get('query') || url.searchParams.get('q') || '').trim()
    const subject = typeof body.subject === 'string' ? body.subject : url.searchParams.get('subject') || undefined
    if (!query) return json({ error: 'query required' }, 400)
    return json(await handleSearchImage(query, subject))
  }

  if (action === 'search-video') {
    const query = String(body.query || url.searchParams.get('query') || '').trim()
    const subject = typeof body.subject === 'string' ? body.subject : url.searchParams.get('subject') || undefined
    if (!query) return json({ error: 'query required' }, 400)
    return json(await handleSearchVideo(query, subject))
  }

  if (action === 'proxy') {
    const targetUrl = String(body.url || url.searchParams.get('url') || '').trim()
    const dataUrl = body.dataUrl === true || url.searchParams.get('dataUrl') === 'true'
    if (!targetUrl) return json({ error: 'url required' }, 400)
    return handleProxy(targetUrl, dataUrl)
  }

  if (action === 'generate-svg') {
    const prompt = String(body.prompt || '').trim().slice(0, 1000)
    const title = typeof body.title === 'string' ? body.title.slice(0, 200) : undefined
    if (!prompt) return json({ error: 'prompt required' }, 400)
    return json(await handleGenerateSvg(prompt, title))
  }

  return json({ error: 'unknown_action' }, 400)
}, 'GET, POST, OPTIONS'))
