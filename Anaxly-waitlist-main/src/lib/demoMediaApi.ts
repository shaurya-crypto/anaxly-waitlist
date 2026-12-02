import { SUPABASE_URL, SUPABASE_ANON_KEY } from './supabase'

function endpoint(): string {
  const base = SUPABASE_URL.replace(/\/+$/, '')
  return `${base}/functions/v1/demo-media`
}

function authHeaders(): Record<string, string> {
  if (!SUPABASE_ANON_KEY) return {}
  return {
    apikey: SUPABASE_ANON_KEY,
    Authorization: `Bearer ${SUPABASE_ANON_KEY}`,
  }
}

export function getDemoMediaProxyUrl(targetUrl: string, asDataUrl = false): string {
  const params = new URLSearchParams({ action: 'proxy', url: targetUrl })
  if (asDataUrl) params.set('dataUrl', 'true')
  return `${endpoint()}?${params.toString()}`
}

export async function postDemoMedia<T = Record<string, unknown>>(
  action: 'search-image' | 'search-video' | 'proxy' | 'generate-svg',
  payload: Record<string, unknown>,
  signal?: AbortSignal,
): Promise<T> {
  const res = await fetch(endpoint(), {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders(),
    },
    body: JSON.stringify({ action, ...payload }),
    signal,
  })
  return res.json() as Promise<T>
}

export async function requestDemoSession(topic: 'photosynthesis' | 'coordinate_geometry', language: 'Hinglish' | 'English' | 'Hindi') {
  const base = SUPABASE_URL.replace(/\/+$/, '')
  const res = await fetch(`${base}/functions/v1/demo-session`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...authHeaders(),
    },
    body: JSON.stringify({ topic, language }),
  })
  const data = await res.json()
  if (!res.ok || !data?.ok) {
    throw new Error(data?.message || 'Unable to start demo session.')
  }
  return data as {
    ok: true
    token: string
    model: string
    topic: string
    language: string
    voiceName: string
    languageCode: string
    expiresInSeconds: number
  }
}
