import { pilotValidationPolicy } from './pilot-validation'

type Settings = Readonly<Record<string, string | undefined>>

/** Only an explicit local development session with Stripe test keys may skip validation. */
export function validationMode(env: Settings = process.env): 'live' | 'skipped_dev' | null {
  // Cache-only still requires a previously verified result. Never accept skipped data as live.
  if (env.ACCUZIP_CACHE_ONLY === 'true' || env.ACCUZIP_API_KEY?.trim()) return 'live'
  if (env.ACCUZIP_SKIP_VALIDATION !== 'true' ||
      !['development', 'test'].includes(env.NODE_ENV ?? '') ||
      !env.STRIPE_SECRET_KEY?.startsWith('sk_test_') ||
      !env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY?.startsWith('pk_test_')) return null
  try {
    const url = new URL(env.NEXT_PUBLIC_SUPABASE_URL ?? '')
    return ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname) ? 'skipped_dev' : null
  } catch {
    return null
  }
}

export function batchConfigured(count: number, env: Settings = process.env) {
  return Number.isSafeInteger(count) && count >= 2 && env.ACCUZIP_CACHE_ONLY !== 'true' &&
    Boolean(env.ACCUZIP_API_KEY?.trim())
}

// P0.4. Credentials alone cannot authorize spending or sending a mailing list.
// Keep this independent of deployment settings until Rob approves paid checks.
export function providerAvailable(count: number, env: Settings = process.env): boolean {
  return pilotValidationPolicy.pilotOpen && pilotValidationPolicy.paidValidation &&
    count <= pilotValidationPolicy.maxFresh && batchConfigured(count, env)
}
