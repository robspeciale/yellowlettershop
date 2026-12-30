import 'server-only'
import type { SupabaseClient } from '@supabase/supabase-js'

/**
 * Proof PDFs contain recipient PII (names/addresses merged onto the mail piece),
 * so they live in a PRIVATE bucket. Customer orders and temporary previews use
 * authenticated PDF routes. Only vendor handoffs use short-lived signed URLs.
 * Provisioning is a migration concern (20260613060000) — request handlers
 * never create the bucket, so a misconfigured deploy fails loudly instead of
 * silently re-creating storage as public.
 */
export const PROOF_BUCKET = 'design-previews'

const DEFAULT_TTL_SECONDS = 60 * 30 // 30 minutes

/**
 * Resolve a stored proof reference into a viewable URL.
 * - New rows store a storage PATH → mint a short-lived signed URL.
 * - Legacy bucket URLs are converted to paths before signing.
 */
export async function signProofUrl(
  supabase: SupabaseClient,
  stored: string | null,
  ttlSeconds: number = DEFAULT_TTL_SECONDS
): Promise<string | null> {
  if (!stored) return null
  const path = stored.replace(/^https?:\/\/[^/]+\/storage\/v1\/object\/(public|sign)\/design-previews\//i, '').split('?')[0]
  if (!/^[\w/-]+\.(pdf|csv)$/i.test(path) || path.startsWith('/')) return null
  const { data, error } = await supabase.storage
    .from(PROOF_BUCKET)
    .createSignedUrl(path, ttlSeconds)
  if (error || !data?.signedUrl) return null
  return data.signedUrl
}
