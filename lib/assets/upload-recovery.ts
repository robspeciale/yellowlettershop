import { z } from 'zod'
import { artworkId, checksum, originalFile, type OriginalFile } from './artwork-reference'
import { imageLimits, supportedArtwork } from './artwork-limits'
import { fileName } from './library-contract'
import type { FileSession } from './library-client'

export type UploadOrigin = {
  storage: Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>
  locks: { request<T>(name: string, options: LockOptions, work: (lock: Lock | null) => Promise<T>): Promise<T> }
}

const pending = z.object({ version: z.literal(1), id: artworkId, match: checksum }).strict()

export class UploadHold extends Error {
  constructor(readonly reason: 'other' | 'pending' | 'invalid' | 'storage') {
    super('Review this upload before trying again.')
  }
}

export async function fingerprint(bytes: ArrayBuffer) {
  const result = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(result), value => value.toString(16).padStart(2, '0')).join('')
}

const hash = (parts: unknown[]) => fingerprint(new TextEncoder().encode(JSON.stringify(parts)).buffer)

async function inspect(file: File, name: string) {
  const size = file.size, mime = file.type
  if (!Number.isSafeInteger(size) || size < 8 || size > imageLimits.bytes || !supportedArtwork(mime) ||
      fileName.safeParse(name).data !== name) throw new UploadHold('invalid')
  const bytes = await file.arrayBuffer()
  const start = new Uint8Array(bytes, 0, Math.min(8, bytes.byteLength))
  const magic = mime === 'image/png' ? [137, 80, 78, 71, 13, 10, 26, 10] : [255, 216, 255]
  if (bytes.byteLength !== size || magic.some((v, i) => start[i] !== v)) throw new UploadHold('invalid')
  const sha256 = await fingerprint(bytes)
  const input = { name, mime, size, sha256, id: crypto.randomUUID() }
  if (!originalFile.safeParse(input).success) throw new UploadHold('invalid')
  return { input, bytes }
}

// The browser keeps no file, filename, raw owner ID, secret or permit.
// A pending operation survives a lost response. Only an explicit selection
// of the same file can retry. A successful retry must use the original ID.
export async function withUpload<T>(
  session: FileSession, signal: AbortSignal, origin: UploadOrigin, file: File, name: string,
  write: (input: OriginalFile, bytes: ArrayBuffer, recovered: boolean) => Promise<T>,
  resumeOnly?: (signal: AbortSignal) => Promise<boolean>,
) {
  const { owner } = session
  const current = () => {
    signal.throwIfAborted()
    session.signal.throwIfAborted()
    if (session.owner !== owner) throw new UploadHold('storage')
  }
  current()
  artworkId.parse(owner)
  if (!origin?.storage || !origin?.locks) throw new UploadHold('storage')

  // Reserve the browser's single upload slot before reading bytes or waiting
  // for authentication. A second tab can otherwise outlive the first ticket
  // and create a new ID after the first save has finished.
  return origin.locks.request('yls.personal-image.v1', { mode: 'exclusive', ifAvailable: true }, async lock => {
    if (!lock) throw new UploadHold('other')
    current()
    let interrupt!: () => void
    const canceled = new Promise<never>((_, reject) => {
      interrupt = () => reject(signal.reason)
      signal.addEventListener('abort', interrupt, { once: true })
    })
    try {
      return await Promise.race([transfer(), canceled])
    } finally {
      signal.removeEventListener('abort', interrupt)
    }
  })

  // Some browsers may finish a file read or a network call after an abort.
  // Every mutation after an await must still belong to this upload.
  async function transfer() {
    const { input, bytes } = await inspect(file, name)
    const key = 'yls.upload.v1.' + await hash([owner, name])
    current()
    if (!await session.token(signal)) throw new UploadHold('storage')
    current()
    // A second tab may have finished saving since a picker was opened.
    // Check the current directory while this browser's upload lock is held.
    const existing = await resumeOnly?.(signal)
    current()
    const storage = origin.storage
    let previous: string | null, value: string
    try {
      previous = storage.getItem(key)
      if (existing && previous === null) throw new UploadHold('pending')
      if (previous !== null) {
        if (previous.length > 240) throw new UploadHold('storage')
        input.id = pending.parse(JSON.parse(previous)).id
      }
      const match = await hash([key, input.id, input.mime, input.size, input.sha256])
      value = JSON.stringify({ version: 1, id: input.id, match })
      current()
      if (previous !== null && previous !== value) throw new UploadHold('pending')
      if (storage.getItem(key) !== previous) throw new UploadHold('storage')
      if (previous === null) storage.setItem(key, value)
      if (storage.getItem(key) !== value) throw new UploadHold('storage')
    } catch (error) {
      if (error instanceof UploadHold) throw error
      throw new UploadHold('storage')
    }
    current()
    function forget() {
      current()
      try {
        if (storage.getItem(key) !== value) throw new UploadHold('storage')
        storage.removeItem(key)
        if (storage.getItem(key) !== null) throw new UploadHold('storage')
      } catch {
        throw new UploadHold('storage')
      }
    }
    let result: T
    try {
      result = await write(input, bytes, previous !== null)
    } catch (error) {
      // Never erase an older unresolved operation, even on a definite rejection
      // of the current attempt. A plain 400 is not a no-write confirmation.
      if (previous === null && error instanceof UploadHold && error.reason === 'invalid') forget()
      throw error
    }
    forget()
    return result
  }
}
