import { createClient, type SupabaseClient } from 'npm:@supabase/supabase-js@2'

/** Best-effort client IP from the headers Supabase's edge gateway forwards. */
export function clientIp(req: Request): string {
  const cf = req.headers.get('cf-connecting-ip')
  if (cf) return cf.trim()
  const xff = req.headers.get('x-forwarded-for')
  if (xff) return xff.split(',')[0].trim()
  return req.headers.get('x-real-ip')?.trim() || 'unknown'
}

let cached: SupabaseClient | null = null
function serviceClient(): SupabaseClient | null {
  if (cached) return cached
  const url = Deno.env.get('SUPABASE_URL')
  const key = Deno.env.get('SUPABASE_SERVICE_ROLE_KEY')
  if (!url || !key) return null
  cached = createClient(url, key)
  return cached
}

/**
 * Returns true when the request is within the limit. Fails closed (false) if the limiter cannot be reached,
 * so a broken limiter never becomes an unlimited path to paid APIs.
 */
export async function withinRateLimit(bucket: string, limit: number, windowSeconds: number, db?: SupabaseClient): Promise<boolean> {
  const client = db ?? serviceClient()
  if (!client) return false
  const { data, error } = await client.rpc('edge_rate_limit_hit', {
    p_bucket: bucket,
    p_limit: limit,
    p_window_seconds: windowSeconds,
  })
  if (error) {
    console.error('rate limit check failed:', error.message)
    return false
  }
  return data === true
}
