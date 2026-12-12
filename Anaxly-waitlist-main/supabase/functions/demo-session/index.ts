// Supabase Edge Function: mints a single-use ephemeral Gemini Live token for the 5-minute /demo classroom.
// Never exposes GEMINI_API_KEY to the browser. Tokens are rate limited per IP and locked to the demo model.
import { GoogleGenAI } from 'npm:@google/genai@1.30.0'
import { json, withCors } from '../_shared/cors.ts'
import { clientIp, withinRateLimit } from '../_shared/rateLimit.ts'

const VALID_TOPICS = new Set(['maths_ch13_session_2', 'maths_ch13_session_1', 'exploration_session_1', 'photosynthesis', 'coordinate_geometry'])
const VALID_LANGUAGES = new Set(['Hinglish', 'English', 'Hindi'])

const LANGUAGE_DEFAULTS: Record<string, { voiceName: string; languageCode: string }> = {
  Hinglish: { voiceName: 'Leda', languageCode: 'hi-IN' },
  English: { voiceName: 'Leda', languageCode: 'en-IN' },
  Hindi: { voiceName: 'Leda', languageCode: 'hi-IN' },
}

// Per-IP and global caps on demo token minting (1 demo per IP per hour).
const IP_LIMIT_PER_HOUR = 1
const GLOBAL_LIMIT_PER_HOUR = 600

Deno.serve(withCors(async (req) => {
  if (req.method !== 'POST') return json({ ok: false, error: 'method_not_allowed' }, 405)

  const apiKey = Deno.env.get('GEMINI_API_KEY')
  if (!apiKey) {
    console.error('demo-session: GEMINI_API_KEY is not set')
    return json({ ok: false, error: 'not_configured', message: 'Live demo is unavailable right now.' }, 503)
  }

  const ip = clientIp(req)
  const [ipOk, globalOk] = await Promise.all([
    withinRateLimit(`demo-session:ip:${ip}`, IP_LIMIT_PER_HOUR, 3600),
    withinRateLimit('demo-session:global', GLOBAL_LIMIT_PER_HOUR, 3600),
  ])
  if (!ipOk || !globalOk) {
    return json({ ok: false, error: 'rate_limited', message: 'You have already used your free 5-minute live demo. Your next free demo unlocks after 1 hour.' }, 429)
  }

  const body = await req.json().catch(() => ({}))
  const topic = typeof body?.topic === 'string' && VALID_TOPICS.has(body.topic) ? body.topic : 'maths_ch13_session_2'
  const language = typeof body?.language === 'string' && VALID_LANGUAGES.has(body.language) ? body.language : 'Hinglish'
  const langCfg = LANGUAGE_DEFAULTS[language] || LANGUAGE_DEFAULTS.Hinglish
  const model = Deno.env.get('GEMINI_LIVE_MODEL') || 'gemini-3.8-live'

  try {
    const ai = new GoogleGenAI({ apiKey, httpOptions: { apiVersion: 'v1alpha' } })

    // 10-minute window covers a full 5-minute demo + reconnect buffer.
    const expireTime = new Date(Date.now() + 10 * 60 * 1000).toISOString()
    const newSessionExpireTime = expireTime

    const token = await ai.authTokens.create({
      config: {
        uses: 5,
        expireTime,
        newSessionExpireTime,
        // Lock the token to the demo model so it cannot be reused for arbitrary Live sessions.
        liveConnectConstraints: { model },
        httpOptions: { apiVersion: 'v1alpha' },
      },
    })

    if (!token?.name) {
      return json({ ok: false, error: 'token_failed', message: 'Unable to start live demo session.' }, 502)
    }

    return json({
      ok: true,
      token: token.name,
      model,
      topic,
      language,
      voiceName: langCfg.voiceName,
      languageCode: langCfg.languageCode,
      expiresInSeconds: 420,
    })
  } catch (err) {
    console.error('demo-session error:', err)
    return json({ ok: false, error: 'session_error', message: 'Unable to start live demo session.' }, 502)
  }
}))
