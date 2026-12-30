import type { NextRequest } from 'next/server'
import { readLibrary } from '@/lib/assets/library-access'

export function GET(request: NextRequest) {
  return readLibrary(request, true)
}
