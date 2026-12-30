import type { NextRequest } from 'next/server'
import { readLibrary } from '@/lib/assets/library-access'

export { changeFile as PATCH, pausedTransfer as POST, pausedTransfer as DELETE } from '@/lib/assets/library-access'

export function GET(request: NextRequest) {
  return readLibrary(request)
}
