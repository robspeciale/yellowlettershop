import { NextResponse } from 'next/server'
import { privateValidation } from '@/lib/orders/validation-auth'

// The wizard reads only the current rejected addresses through results.
// Do not look up a recipient or disclose whether this old export ever existed.
export const GET = privateValidation(async () =>
  NextResponse.json({
    error: 'Full address reports are unavailable. Open Address Validation in your draft to review rejected addresses.',
  }, { status: 410 }))
