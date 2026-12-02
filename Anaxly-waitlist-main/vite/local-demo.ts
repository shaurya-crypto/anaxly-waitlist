import fs from 'node:fs'
import path from 'node:path'
import type { Plugin } from 'vite'

function findLocalGeminiKey(): string | null {
  if (process.env.GEMINI_API_KEY?.trim()) return process.env.GEMINI_API_KEY.trim()
  const candidates = [
    path.resolve(import.meta.dirname, '..', '.env.local'),
    path.resolve(import.meta.dirname, '..', '.env'),
    path.resolve(import.meta.dirname, '..', '..', '..', '.env.local'),
    path.resolve(import.meta.dirname, '..', '..', '..', '.env.production'),
    path.resolve(import.meta.dirname, '..', '..', '..', '.env'),
  ]
  for (const filePath of candidates) {
    try {
      if (!fs.existsSync(filePath)) continue
      const content = fs.readFileSync(filePath, 'utf8')
      const match = content.match(/^GEMINI_API_KEY=(.+)$/m)
      if (match?.[1]) {
        const val = match[1].trim().replace(/^["']|["']$/g, '')
        if (val) return val
      }
    } catch {
      // Ignore unreadable candidate file
    }
  }
  return null
}

/**
 * Dev-only server middleware (`apply: 'serve'`) that mints single-use ephemeral
 * Gemini Live tokens if Supabase Edge Function `demo-session` lacks `GEMINI_API_KEY`.
 * Never included in production builds and never returns the raw API key to the browser.
 */
export default function localDemoPlugin(): Plugin {
  return {
    name: 'local-demo-session',
    apply: 'serve',
    configureServer(server) {
      server.middlewares.use('/__local-demo/session', async (req, res) => {
        if (req.method !== 'POST') {
          res.statusCode = 405
          res.end(JSON.stringify({ ok: false, error: 'method_not_allowed' }))
          return
        }

        let rawBody = ''
        for await (const chunk of req) rawBody += String(chunk)
        let parsed: { topic?: string; language?: string } = {}
        try {
          parsed = JSON.parse(rawBody || '{}')
        } catch {
          parsed = {}
        }

        const apiKey = findLocalGeminiKey()
        if (!apiKey) {
          res.statusCode = 500
          res.setHeader('Content-Type', 'application/json')
          res.end(
            JSON.stringify({
              ok: false,
              error: 'missing_gemini_key',
              message: 'Add GEMINI_API_KEY in Supabase Edge Function secrets (or local .env) to start the live demo.',
            }),
          )
          return
        }

        try {
          const { GoogleGenAI } = await import('@google/genai')
          const ai = new GoogleGenAI({
            apiKey,
            httpOptions: { apiVersion: 'v1alpha' },
          })
          const expireTime = new Date(Date.now() + 10 * 60 * 1000).toISOString()
          const newSessionExpireTime = new Date(Date.now() + 10 * 60 * 1000).toISOString()
          const token = await ai.authTokens.create({
            config: {
              uses: 5,
              expireTime,
              newSessionExpireTime,
            },
          })

          if (!token?.name) {
            res.statusCode = 502
            res.setHeader('Content-Type', 'application/json')
            res.end(JSON.stringify({ ok: false, error: 'token_failed', message: 'Failed to create local ephemeral token.' }))
            return
          }

          const language = parsed.language === 'English' || parsed.language === 'Hindi' ? parsed.language : 'Hinglish'
          const topic = parsed.topic === 'coordinate_geometry' ? 'coordinate_geometry' : 'photosynthesis'
          res.statusCode = 200
          res.setHeader('Content-Type', 'application/json')
          res.end(
            JSON.stringify({
              ok: true,
              token: token.name,
              model: 'gemini-3.8-live',
              topic,
              language,
              voiceName: 'Aoede',
              languageCode: language === 'English' ? 'en-IN' : 'hi-IN',
              expiresInSeconds: 300,
            }),
          )
        } catch (err) {
          res.statusCode = 502
          res.setHeader('Content-Type', 'application/json')
          res.end(
            JSON.stringify({
              ok: false,
              error: 'session_error',
              message: err instanceof Error ? err.message : 'Unable to start local live demo session.',
            }),
          )
        }
      })
    },
  }
}
