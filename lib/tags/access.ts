import { type NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getAuthenticatedUser } from '@/lib/auth/middleware'
import { callerTables } from '@/lib/mailing-lists/paused-routes'
import { historyHeaders, noCache, viewerHeader } from '@/lib/orders/history-page'
import { createTag, editTag, tagId } from './contract'
import { countMedia } from './directory'
import { loadTags, mediaNames } from './service'
import { addTag, updateTag } from './write'

const response = (body: object, status = 200, headers: HeadersInit = noCache) =>
  NextResponse.json(body, { status, headers })
const invalid = () => response({ error: 'Invalid tag request.' }, 400)
const conflict = () => response({ error: 'Reload your tags and check the saved information before another change.' }, 409)
const unavailable = () => response({ error: 'Tags are unavailable. Please try again.' }, 503)
const listQuery = z.object({ userId: tagId.optional(), teamId: z.literal('').optional() }).strict()
const countQuery = z.object({
  limit: z.string().regex(/^[1-9]\d{0,3}$/).transform(Number).pipe(z.number().max(1000)).optional(),
}).strict()

async function viewer(request: NextRequest) {
  const account = await getAuthenticatedUser(request)
  if (!account || !tagId.safeParse(account.id).success) return response({ error: 'Sign in to see your tags.' }, 401)
  const headers = historyHeaders(request, account.id)
  if (!headers) return conflict()
  return { owner: account.id, headers }
}

export async function readTags(request: NextRequest, kind: 'list' | 'counts' | 'directory') {
  try {
    const session = await viewer(request)
    if (session instanceof NextResponse) return session
    const { owner, headers } = session
    const params = request.nextUrl.searchParams
    const names = [...params.keys()]
    if (new Set(names).size !== names.length) return invalid()
    let limit = 100
    if (kind === 'list') {
      const input = listQuery.safeParse(Object.fromEntries(params))
      if (!input.success) return invalid()
      if (input.data.userId && input.data.userId !== owner) return conflict()
    } else if (kind === 'counts') {
      const input = countQuery.safeParse(Object.fromEntries(params))
      if (!input.success) return invalid()
      limit = input.data.limit ?? limit
    } else if (names.length) return invalid()
    const db = await callerTables(request)
    const tags = await loadTags(db, owner)
    if (kind === 'list') return response({ tags }, 200, headers)
    const counted = countMedia(tags, tags.length ? await mediaNames(db, owner) : new Map())
    return kind === 'counts'
      ? response({ success: true, stats: counted.slice(0, limit), total: counted.length }, 200, headers)
      : response({ tags: counted }, 200, headers)
  } catch {
    return unavailable()
  }
}

export async function writeTag(request: NextRequest, id?: string) {
  try {
    const session = await viewer(request)
    if (session instanceof NextResponse) return session
    if (!request.headers.has(viewerHeader)) return conflict()
    if (request.method !== (id === undefined ? 'POST' : 'PATCH') || request.nextUrl.search ||
        (id !== undefined && !tagId.safeParse(id).success)) return invalid()
    const body: unknown = await request.json().catch(() => null)
    if (!(id ? editTag : createTag).safeParse(body).success) return invalid()
    const db = await callerTables(request)
    const tag = id ? await updateTag(db, session.owner, id, body) : await addTag(db, session.owner, body)
    return tag ? response({ tag }, id ? 200 : 201, session.headers) : conflict()
  } catch {
    return conflict()
  }
}

export async function pausedTagAction(request: NextRequest) {
  const session = await viewer(request)
  if (session instanceof NextResponse) return session
  return response({ error: 'This tag action is paused. No files or mailing lists changed.' }, 409, session.headers)
}
