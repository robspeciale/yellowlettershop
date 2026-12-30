import { type NextRequest, NextResponse } from 'next/server'
import { getAuthenticatedUser } from '@/lib/auth/middleware'
import { callerTables } from '@/lib/mailing-lists/paused-routes'
import { historyHeaders, noCache, viewerHeader } from '@/lib/orders/history-page'
import { tagId } from '@/lib/tags/contract'
import { fileEdit } from './library-contract'
import { loadLibrary } from './library'
import { editFile } from './library-edit'

const response = (body: object, status = 200, headers: HeadersInit = noCache) =>
  NextResponse.json(body, { status, headers })
const invalid = () => response({ error: 'Invalid file request.' }, 400)
const conflict = () => response({ error: 'Reload the library and check your files before another change.' }, 409)

export async function libraryViewer(request: NextRequest) {
  const viewer = await getAuthenticatedUser(request)
  if (!viewer || !tagId.safeParse(viewer.id).success) return response({ error: 'Please sign in.' }, 401)
  const headers = historyHeaders(request, viewer.id)
  if (!headers || !request.headers.has(viewerHeader)) return conflict()
  return { owner: viewer.id, headers }
}

export async function readLibrary(request: NextRequest, stats = false) {
  try {
    const viewer = await libraryViewer(request)
    if (viewer instanceof NextResponse) return viewer
    if (request.method !== 'GET' || request.nextUrl.search) return invalid()
    const files = await loadLibrary(await callerTables(request), viewer.owner)
    if (!stats) return response({ files, count: files.length }, 200, viewer.headers)
    const bytes = files.reduce((sum, file) => sum + file.file_size, 0)
    return response({ count: files.length, bytes: Number.isSafeInteger(bytes) ? bytes : null }, 200, viewer.headers)
  } catch {
    return response({ error: 'Your file list could not be verified.' }, 503)
  }
}

export async function changeFile(request: NextRequest) {
  try {
    const viewer = await libraryViewer(request)
    if (viewer instanceof NextResponse) return viewer
    if (request.method !== 'PATCH' || request.nextUrl.search) return invalid()
    const input = fileEdit.safeParse(await request.json().catch(() => null))
    if (!input.success) return invalid()
    if (input.data.expected.user_id !== viewer.owner) return conflict()
    const file = await editFile(await callerTables(request), viewer.owner, input.data)
    return response({ file }, 200, viewer.headers)
  } catch {
    return conflict()
  }
}

// Until a dedicated private store and each reader have been verified, do not
// parse files, resolve public paths or issue bearer links on these routes.
export async function pausedTransfer() {
  return response({ error: 'This file action is paused. No transfer was started.' }, 503)
}
