// Supabase Edge Function: educational image search, video search, SSRF-safe media proxy, and fallback SVG generator.
// Replicates the main app /api/diagram/{search-image,search-video,proxy,generate} routes without exposing keys.

const CORS_HEADERS: Record<string, string> = {
  'Access-Control-Allow-Origin': '*',
  'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
  'Access-Control-Allow-Methods': 'GET, POST, OPTIONS',
}

function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
  })
}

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
    const searchUrl = `https://www.bing.com/images/search?q=${encodeURIComponent(query + ' labeled diagram')}&adlt=strict&first=1`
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
  const merged = pool
    .filter((c) => {
      if (seen.has(c.url)) return false
      seen.add(c.url)
      if (queryWords.length > 0 && !queryWords.some((w) => `${c.url} ${c.title}`.toLowerCase().includes(w))) {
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

function isBlockedHost(hostname: string): boolean {
  const h = hostname.toLowerCase()
  if (
    h === 'localhost' || h === '127.0.0.1' || h === '::1' || h === '0.0.0.0' ||
    h.endsWith('.local') || h.endsWith('.internal') || h === 'metadata.google.internal'
  ) {
    return true
  }
  if (/^10\./.test(h) || /^192\.168\./.test(h) || /^169\.254\./.test(h)) return true
  if (/^172\.(1[6-9]|2\d|3[01])\./.test(h)) return true
  return false
}

async function handleProxy(targetUrl: string, asDataUrl: boolean): Promise<Response> {
  let parsed: URL
  try {
    parsed = new URL(targetUrl)
  } catch {
    return json({ error: 'Invalid URL' }, 400)
  }
  if ((parsed.protocol !== 'http:' && parsed.protocol !== 'https:') || isBlockedHost(parsed.hostname)) {
    return json({ error: 'URL not allowed' }, 403)
  }

  try {
    const upstream = await fetch(targetUrl, {
      headers: {
        'User-Agent': 'Mozilla/5.0 (Windows NT 10.0; Win64; x64) AppleWebKit/537.36 (KHTML, like Gecko) Chrome/131.0.0.0 Safari/537.36',
        Accept: 'image/avif,image/webp,image/apng,image/svg+xml,image/*,*/*;q=0.8',
        Referer: `${parsed.origin}/`,
      },
      signal: AbortSignal.timeout(10000),
    })

    if (!upstream.ok) {
      return json({ error: `Upstream returned ${upstream.status}` }, 502)
    }

    const contentType = upstream.headers.get('content-type') || 'image/png'
    const buf = await upstream.arrayBuffer()
    if (buf.byteLength > 8 * 1024 * 1024) {
      return json({ error: 'Media too large' }, 413)
    }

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
        ...CORS_HEADERS,
        'Content-Type': contentType,
        'Cache-Control': 'public, max-age=3600',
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
    return { svg: svgMatch ? svgMatch[0] : '' }
  } catch {
    return { error: 'SVG generation timeout', svg: '' }
  }
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') {
    return new Response('ok', { headers: CORS_HEADERS })
  }

  const url = new URL(req.url)
  let body: Record<string, unknown> = {}
  if (req.method === 'POST') {
    body = await req.json().catch(() => ({}))
  }

  const action = String(body.action || url.searchParams.get('action') || '')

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
    const prompt = String(body.prompt || '').trim()
    const title = typeof body.title === 'string' ? body.title : undefined
    if (!prompt) return json({ error: 'prompt required' }, 400)
    return json(await handleGenerateSvg(prompt, title))
  }

  return json({ error: 'unknown_action' }, 400)
})
