/**
 * Shared safety, watermark, and pedagogical relevance filters for online educational image search.
 */

const STOP_WORDS = new Set([
  'the', 'and', 'for', 'with', 'under', 'from', 'into', 'class', 'ncert', 'cbse',
  'diagram', 'figure', 'image', 'picture', 'photo', 'drawing', 'illustration', 'activity',
  'module', 'chapter', 'part', 'step', 'experiment', 'lab', 'section',
])

export const HARMFUL_IMAGE_PATTERNS = [
  /\b(?:porn|pornography|sex|sexual|nsfw|erotic|nude|nudity|escort|dating|bikini|lingerie)\b/i,
  /\b(?:gore|murder|corpse|execution|suicide|decapitat|mutilat|bloodshed)\b/i,
  /\b(?:casino|gambling|betting|poker|slots|crypto|bitcoin|forex)\b/i,
  /\b(?:shutterstock|gettyimages|alamy|dreamstime|123rf|istockphoto|stock-photo|depositphotos|freepik|vectorstock|canva|cleanpng|vecteezy|pngtree)\b/i,
  /\b(?:pinterest\.com|pinimg\.com)\b/i,
  /(?:math-only-math\.com|onlinemath4all\.com|aplustopper\.com|tiwariacademy\.com|slideserve\.com|slideshare|slideplayer|slidetodoc|brainly|chegg|coursehero|studocu)/i,
]

export function isSafeEducationalImage(title: string, url: string): boolean {
  const combined = `${title} ${url}`.toLowerCase()
  for (const pattern of HARMFUL_IMAGE_PATTERNS) {
    if (pattern.test(combined)) {
      return false
    }
  }
  return true
}

export function isImageRelevantToQuery(query: string, title: string, url: string): boolean {
  if (!query || !query.trim()) return true

  const queryTokens = query
    .toLowerCase()
    .replace(/[^a-z0-9\s]/g, ' ')
    .split(/\s+/)
    .filter((w) => w.length >= 3 && !STOP_WORDS.has(w))

  if (queryTokens.length === 0) return true

  const target = `${title} ${url}`.toLowerCase()
  const matchedTokens = queryTokens.filter((token) => target.includes(token))

  const minRequiredMatches = queryTokens.length >= 4 ? 2 : queryTokens.length >= 2 ? 2 : 1
  if (matchedTokens.length < minRequiredMatches) {
    return false
  }

  const isBiologyQuery = /cell|tissue|organelle|plant|animal|onion|cheek|microscope|epiderm|stomata|xylem|phloem/i.test(query)
  if (isBiologyQuery && /hybridization|ch4|alkane|benzene|car|automobile|actor|movie|song|fashion|dress|crypto/i.test(target)) {
    return false
  }

  const isPhysicsOpticsQuery = /mirror|lens|refraction|reflection|prism|light|ray|focal/i.test(query)
  if (isPhysicsOpticsQuery && /cell|tissue|blood|bacteria|organelle/i.test(target)) {
    return false
  }

  if (/\b(?:proposition\s*\d+|ballot|election|referendum|county results|voter|campaign|caucus|primary)\b/i.test(target)) {
    if (!/election|ballot|vote|referendum|politics/i.test(query)) {
      return false
    }
  }

  return true
}
