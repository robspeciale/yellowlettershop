import { viewerHeader } from '@/lib/orders/history-page'
import { personalTags, type TagSession } from '@/lib/tags/client'
import { tagId } from '@/lib/tags/contract'
import {
  confirmsEdit, fileEdit, fileReceipt, libraryPage, type FileEdit,
} from './library-contract'

export type FileSession = TagSession & { signal: AbortSignal }

// A slow account lookup must not resume a file edit after timeout. Guard
// both sides of every network step, even a transport ignoring cancellation.
export async function fileOperation<T>(session: FileSession, work: (signal: AbortSignal) => Promise<T>) {
  session.signal.throwIfAborted()
  const controller = new AbortController()
  const signal = controller.signal
  const cancel = () => controller.abort()
  session.signal.addEventListener('abort', cancel, { once: true })
  const stopped = new Promise<never>((_, reject) => {
    signal.addEventListener('abort', () => reject(signal.reason), { once: true })
  })
  const timer = setTimeout(cancel, 15000)
  try {
    const value = await Promise.race([work(signal), stopped])
    signal.throwIfAborted()
    return value
  } finally {
    clearTimeout(timer)
    session.signal.removeEventListener('abort', cancel)
    cancel()
  }
}

export async function fileResponse(
  session: FileSession, signal: AbortSignal, path: string, init: RequestInit = {},
  checks?: { before?: () => void; rejected?: (response: Response) => void },
) {
  const owner = session.owner
  signal.throwIfAborted()
  session.signal.throwIfAborted()
  const token = await session.token(signal)
  signal.throwIfAborted()
  session.signal.throwIfAborted()
  if (!token || session.owner !== owner || !tagId.safeParse(owner).success) throw Error('Account changed')
  checks?.before?.()
  const response = await fetch('/api/assets' + path, {
    ...init, cache: 'no-store', referrerPolicy: 'no-referrer', signal, mode: 'same-origin', redirect: 'error',
    headers: { ...init.headers, [viewerHeader]: session.owner, Authorization: 'Bearer ' + token },
  })
  signal.throwIfAborted()
  session.signal.throwIfAborted()
  if (owner !== session.owner) throw Error('Account changed')
  if (response.status === 401 || response.status === 403) session.end()
  if (response.headers.get(viewerHeader) !== 'matched') throw Error('Check your library')
  if (response.status !== 200) {
    checks?.rejected?.(response)
    throw Error('Check your library')
  }
  return response
}

export async function fileRequest(session: FileSession, signal: AbortSignal, path: string, init: RequestInit = {}) {
  const response = await fileResponse(session, signal, path, init)
  const body: unknown = await response.json()
  signal.throwIfAborted()
  await session.token(signal)
  signal.throwIfAborted()
  return body
}

export function readFiles(session: FileSession) {
  return fileOperation(session, async signal => {
    const { files } = libraryPage.parse(await fileRequest(session, signal, ''))
    if (files.some(file => file.user_id !== session.owner)) throw Error('Wrong file owner')
    return files
  })
}

export function readLabels(session: FileSession) {
  return fileOperation(session, signal => personalTags(session, signal))
}

export function writeFile(session: FileSession, edit: FileEdit) {
  return fileOperation(session, async signal => {
    const input = fileEdit.parse(edit)
    if (input.expected.user_id !== session.owner) throw Error('Wrong file owner')
    const data = await fileRequest(session, signal, '', {
      method: 'PATCH', body: JSON.stringify(input), headers: { 'Content-Type': 'application/json' },
    })
    const { file } = fileReceipt.parse(data)
    if (!confirmsEdit(file, input)) throw Error('Unexpected file receipt')
    return file
  })
}
