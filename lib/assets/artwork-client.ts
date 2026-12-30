import { fileOperation, fileResponse, type FileSession } from './library-client'
import { type LibraryFile, libraryFile, fileName } from './library-contract'
import { imageLimits, supportedArtwork } from './artwork-limits'
import {
  artworkHeaders as fields, artworkId, artworkLifetime, originalSet, readPermit, uploadReceipt,
  type ArtworkReference, type ReadPermit,
} from './artwork-reference'
import { fingerprint, type UploadOrigin, UploadHold, withUpload } from './upload-recovery'

export type OriginalImage = { artwork: ArtworkReference; blob: Blob; issued: number; expiresAt: number }

function check(permit: Pick<OriginalImage, 'issued' | 'expiresAt'>, now: number) {
  if (!Number.isSafeInteger(now) || now < permit.issued || now >= permit.expiresAt ||
      permit.expiresAt !== permit.issued + artworkLifetime) throw Error('Check the file again')
}

function deadline(permit: ReadPermit) {
  return { issued: Number(permit.token.split('.')[0]), expiresAt: permit.expiresAt }
}

function expectPrivate(response: Response) {
  if (response.redirected || response.headers.get('cache-control') !== 'private, no-store') {
    throw Error('File response unavailable')
  }
}

async function json(response: Response): Promise<unknown> {
  expectPrivate(response)
  if (response.headers.get('content-type')?.split(';')[0] !== 'application/json') throw Error('Unconfirmed response')
  return response.json()
}

async function exactBytes(response: Response, expected: LibraryFile, signal: AbortSignal) {
  expectPrivate(response)
  if (response.headers.get('content-type') !== expected.mime_type ||
      response.headers.get('content-length') !== String(expected.file_size) ||
      response.headers.get('x-content-type-options') !== 'nosniff' ||
      response.headers.get('cross-origin-resource-policy') !== 'same-origin' ||
      !response.body || response.headers.has('content-range')) throw Error('Original unavailable')
  const reader = response.body.getReader()
  const bytes = new Uint8Array(expected.file_size)
  let offset = 0
  const interrupt = () => { void reader.cancel().catch(() => undefined) }
  signal.addEventListener('abort', interrupt, { once: true })
  try {
    for (;;) {
      signal.throwIfAborted()
      const next = await reader.read()
      if (next.done) break
      const size = next.value.byteLength
      if (size > bytes.length - offset) {
        interrupt()
        throw Error('Unexpected file length')
      }
      bytes.set(next.value, offset)
      offset += size
    }
    signal.throwIfAborted()
    if (offset !== bytes.length) throw Error('Incomplete file')
    return bytes.buffer
  } finally {
    signal.removeEventListener('abort', interrupt)
    reader.releaseLock()
  }
}

async function original(session: FileSession, signal: AbortSignal, file: LibraryFile,
  expected: ArtworkReference | undefined, now: () => number): Promise<OriginalImage> {
  const row = libraryFile.parse(file)
  const id = artworkId.parse(row.id)
  const path = '/private/' + id
  if (row.user_id !== session.owner || row.file_type !== 'image' || !supportedArtwork(row.mime_type) ||
      row.file_size < 1 || row.file_size > imageLimits.bytes || fileName.safeParse(row.filename).data !== row.filename ||
      (expected && expected.id !== id)) throw Error('Check this file')
  const grant = await fileResponse(session, signal, path, {
    method: 'POST', body: JSON.stringify({ expected: row }), headers: { 'Content-Type': 'application/json' },
  })
  const permit = readPermit.parse(await json(grant))
  if (permit.artwork.id !== id || (expected && expected.sha256 !== permit.artwork.sha256)) {
    throw Error('Check the original image')
  }
  const time = deadline(permit)
  const current = () => check(time, now())
  current()
  const response = await fileResponse(session, signal, path, {
    headers: { [fields.token]: permit.token },
  }, { before: current })
  current()
  const bytes = await exactBytes(response, row, signal)
  if (await fingerprint(bytes) !== permit.artwork.sha256) throw Error('Wrong file')
  signal.throwIfAborted()
  if (!await session.token(signal) || session.owner !== row.user_id) throw Error('Account changed')
  signal.throwIfAborted()
  current()
  return { artwork: permit.artwork, blob: new Blob([bytes], { type: row.mime_type }), ...time }
}

// No automatic retries. The caller must explicitly choose the original
// again to resume an operation whose response or read-back was lost.
export function transferClient(origin: UploadOrigin, now = Date.now) {
  return {
    async save(session: FileSession, file: File, name = file.name, resumeOnly?: (signal: AbortSignal) => Promise<boolean>) {
      return fileOperation(session, signal => withUpload(session, signal, origin, file, name,
        async (input, bytes, recovered) => {
          const response = await fileResponse(session, signal, '/private', {
            method: 'POST', body: bytes,
            headers: {
              'Content-Type': input.mime, [fields.id]: input.id,
              [fields.name]: encodeURIComponent(input.name), [fields.hash]: input.sha256,
            },
          }, {
            rejected(reply) {
              expectPrivate(reply)
              if (reply.status === 400 && reply.headers.get(fields.rejected) === input.id) {
                throw new UploadHold(recovered ? 'storage' : 'invalid')
              }
            },
          })
          const receipt = uploadReceipt.parse(await json(response))
          const { file: result, artwork } = receipt
          // An interrupted operation might since have been renamed or tagged.
          if (artwork.id !== input.id || artwork.sha256 !== input.sha256 || result.user_id !== session.owner ||
              result.file_size !== input.size || result.mime_type !== input.mime) throw Error('Verify this upload')
          const image = await original(session, signal, result, artwork, now)
          check(image, now())
          return { ...receipt, recovered, issued: image.issued, expiresAt: image.expiresAt }
        }, resumeOnly))
    },
    read(session: FileSession, file: LibraryFile, expected?: ArtworkReference) {
      return fileOperation(session, signal => original(session, signal, file, expected, now))
    },
    verify(session: FileSession, originals: ArtworkReference[]) {
      return fileOperation(session, async signal => {
        const expected = originalSet.parse({ checkId: crypto.randomUUID(), originals })
        const response = await fileResponse(session, signal, '/private/verify', {
          method: 'POST', body: JSON.stringify(expected), headers: { 'Content-Type': 'application/json' },
        })
        const confirmed = originalSet.parse(await json(response))
        signal.throwIfAborted()
        if (JSON.stringify(expected) !== JSON.stringify(confirmed) || !await session.token(signal)) {
          throw Error('Check the saved images')
        }
        signal.throwIfAborted()
      })
    },
    check(image: Pick<OriginalImage, 'issued' | 'expiresAt'>) {
      const current = now()
      check(image, current)
      return image.expiresAt - current
    },
  }
}

export type ArtworkTransfers = ReturnType<typeof transferClient>
