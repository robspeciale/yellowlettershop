import { viewerHeader } from '@/lib/orders/history-page'
import {
  createTag, editTag, labelKey, sameFields, tagDirectory, tagId, tagList, tagReceipt,
  type PersonalTag,
} from './contract'

export interface TagSession {
  owner: string
  token: (signal: AbortSignal) => Promise<string>
  end: () => void
}

async function checked(session: TagSession, path: string, signal: AbortSignal, init: RequestInit = {}) {
  signal.throwIfAborted()
  const token = await session.token(signal)
  signal.throwIfAborted()
  if (!token || !tagId.safeParse(session.owner).success) throw Error('Check your account')
  const response = await fetch('/api/tags' + path, {
    ...init, cache: 'no-store', signal, mode: 'same-origin', redirect: 'error',
    headers: { [viewerHeader]: session.owner, Authorization: 'Bearer ' + token,
      ...(init.body && { 'Content-Type': 'application/json' }) },
  })
  signal.throwIfAborted()
  if (response.status === 401 || response.status === 403) session.end()
  if (response.status !== (init.method === 'POST' ? 201 : 200) ||
      response.headers.get(viewerHeader) !== 'matched') throw Error('Tag not verified')
  const data: unknown = await response.json()
  signal.throwIfAborted()
  await session.token(signal)
  signal.throwIfAborted()
  return data
}

function forViewer<T extends PersonalTag>(session: TagSession, tags: T[]) {
  if (!tags.every(tag => tag.user_id === session.owner)) throw Error('Reload your tags')
  return tags
}

export async function readDirectory(session: TagSession, signal: AbortSignal) {
  const { tags } = tagDirectory.parse(await checked(session, '/enhanced-stats', signal))
  return forViewer(session, tags)
}

export async function personalTags(session: TagSession, signal: AbortSignal) {
  const { tags } = tagList.parse(await checked(session, '?userId=' + session.owner, signal))
  return forViewer(session, tags)
}

export async function saveTag(session: TagSession, signal: AbortSignal, raw: unknown, id?: string) {
  if (id !== undefined) tagId.parse(id)
  const change = id ? editTag.parse(raw) : createTag.parse(raw)
  const expected = 'expected' in change ? { ...change.expected, ...change } : change
  const { tag } = tagReceipt.parse(await checked(session, id ? '/' + id : '', signal, {
    method: id ? 'PATCH' : 'POST', body: JSON.stringify(change),
  }))
  if (tag.user_id !== session.owner || (id && tag.id !== id) || !sameFields(tag, expected)) {
    throw Error('Tag not confirmed')
  }
  return tag
}

export function confirmTag(tags: PersonalTag[], expected: PersonalTag) {
  const matches = tags.filter(item => labelKey(item.name) === labelKey(expected.name))
  return matches.length === 1 && matches[0].id === expected.id && matches[0].user_id === expected.user_id &&
    sameFields(matches[0], expected)
}
