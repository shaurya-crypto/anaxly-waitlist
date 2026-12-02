// Supabase Edge Function: mints a single-use ephemeral Gemini Live token for the 5-minute /demo classroom.
// Never exposes GEMINI_API_KEY to the browser.
import { GoogleGenAI } from 'npm:@google/genai@1.30.0'
import { CORS_HEADERS, handleCors, json } from '../_shared/cors.ts'

const VALID_TOPICS = new Set(['photosynthesis', 'coordinate_geometry'])
const VALID_LANGUAGES = new Set(['Hinglish', 'English', 'Hindi'])

const LANGUAGE_DEFAULTS: Record<string, { voiceName: string; languageCode: string }> = {
  Hinglish: { voiceName: 'Aoede', languageCode: 'hi-IN' },
  English: { voiceName: 'Aoede', languageCode: 'en-IN' },
  Hindi: { voiceName: 'Aoede', languageCode: 'hi-IN' },
}

Deno.serve(async (req) => {
  const corsRes = handleCors(req)
  if (corsRes) return corsRes
  if (req.method !== 'POST') {
    return new Response(JSON.stringify({ ok: false, error: 'method_not_allowed' }), {
      status: 405,
      headers: { ...CORS_HEADERS, 'Content-Type': 'application/json' },
    })
  }

  const apiKey = Deno.env.get('GEMINI_API_KEY')
  if (!apiKey) {
    return json(
      {
        ok: false,
        error: 'missing_gemini_key',
        message: 'Live demo token service is not configured yet (missing GEMINI_API_KEY secret).',
      },
      500,
    )
  }

  const body = await req.json().catch(() => ({}))
  const topic = typeof body?.topic === 'string' && VALID_TOPICS.has(body.topic)
    ? body.topic
    : 'photosynthesis'
  const language = typeof body?.language === 'string' && VALID_LANGUAGES.has(body.language)
    ? body.language
    : 'Hinglish'

  try {
    const ai = new GoogleGenAI({
      apiKey,
      httpOptions: { apiVersion: 'v1alpha' },
    })

    // 10-minute max window covers a full 5-minute demo + setup buffer; single-use only.
    const expireTime = new Date(Date.now() + 10 * 60 * 1000).toISOString()
    const newSessionExpireTime = new Date(Date.now() + 2 * 60 * 1000).toISOString()

    const token = await ai.authTokens.create({
      config: {
        uses: 1,
        expireTime,
        newSessionExpireTime,
      },
    })

    if (!token?.name) {
      return json(
        { ok: false, error: 'token_failed', message: 'Failed to create ephemeral Gemini Live token.' },
        502,
      )
    }

    const langCfg = LANGUAGE_DEFAULTS[language] || LANGUAGE_DEFAULTS.Hinglish
    const model = Deno.env.get('GEMINI_LIVE_MODEL') || 'gemini-3.8-live'

    return json({
      ok: true,
      token: token.name,
      model,
      topic,
      language,
      voiceName: langCfg.voiceName,
      languageCode: langCfg.languageCode,
      expiresInSeconds: 300,
    })
  } catch (err) {
    console.error('demo-session error:', err)
    return json(
      {
        ok: false,
        error: 'session_error',
        message: err instanceof Error ? err.message : 'Unable to start live demo session.',
      },
      502,
    )
  }
})
