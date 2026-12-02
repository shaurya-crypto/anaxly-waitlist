const DEFAULT_ORIGINS = [
  'https://www.anaxly.in',
  'https://anaxly.in',
  'http://localhost:5173',
  'http://localhost:4173',
]

function allowedOrigins(): string[] {
  const extra = (Deno.env.get('ALLOWED_ORIGINS') || '')
    .split(',')
    .map((o) => o.trim().replace(/\/+$/, ''))
    .filter(Boolean)
  return [...DEFAULT_ORIGINS, ...extra]
}

/** CORS headers that echo the request origin only when it is one of ours. */
export function corsHeadersFor(req: Request, methods = 'POST, OPTIONS'): Record<string, string> {
  const origin = req.headers.get('origin') || ''
  const allowed = allowedOrigins()
  return {
    'Access-Control-Allow-Origin': allowed.includes(origin) ? origin : allowed[0],
    'Access-Control-Allow-Headers': 'authorization, x-client-info, apikey, content-type',
    'Access-Control-Allow-Methods': methods,
    Vary: 'Origin',
  }
}

export function json(data: unknown, status = 200): Response {
  return new Response(JSON.stringify(data), {
    status,
    headers: { 'Content-Type': 'application/json' },
  })
}

/** Wraps a handler: answers preflight and adds per-request CORS headers to every response. */
export function withCors(
  handler: (req: Request) => Promise<Response> | Response,
  methods = 'POST, OPTIONS',
): (req: Request) => Promise<Response> {
  return async (req: Request) => {
    const cors = corsHeadersFor(req, methods)
    if (req.method === 'OPTIONS') return new Response('ok', { headers: cors })
    const res = await handler(req)
    const headers = new Headers(res.headers)
    for (const [k, v] of Object.entries(cors)) headers.set(k, v)
    return new Response(res.body, { status: res.status, statusText: res.statusText, headers })
  }
}
