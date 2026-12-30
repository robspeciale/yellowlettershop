import { createHash } from 'node:crypto'
import { isDeepStrictEqual } from 'node:util'
import { z } from 'zod'
import { artworkId, originalFile, type OriginalFile } from './artwork-reference'

export type Original = { owner: string; file: OriginalFile }
export type StoredOriginal = Original & { bytes: Uint8Array }
export type Acceptance = Original & { created: string }

// Only a dedicated, independently controlled store can implement this
// contract. Both create calls must be atomic, durable and create-only.
// Null means verified absence. A timeout or unreadable record must throw.
export interface ArtworkStore {
  inspect(): Promise<unknown>
  original(path: string): Promise<StoredOriginal | null>
  create(path: string, record: StoredOriginal): Promise<'created' | 'exists'>
  receipt(path: string): Promise<Acceptance | null>
  accept(path: string, record: Acceptance): Promise<'created' | 'exists'>
}

const privateOnly = z.object({
  bucket: z.literal('private-artwork'), public: z.literal(false),
  serverOnly: z.literal(true), createOnly: z.literal(true),
}).strict()

export async function checkStore(store: ArtworkStore) {
  privateOnly.parse(await store.inspect())
}

export function objectPath(owner: string, id: string) {
  return 'v1/' + artworkId.parse(owner) + '/' + artworkId.parse(id)
}

export function fileDigest(bytes: Uint8Array) {
  return createHash('sha256').update(bytes).digest('hex')
}

export class ArtworkConflict extends Error {
  constructor() { super('Review the original file and its receipt.') }
}

export function checkOriginal(record: StoredOriginal | null, owner: string, file: OriginalFile) {
  if (!record || record.owner !== owner || !isDeepStrictEqual(record.file, file) ||
      !(record.bytes instanceof Uint8Array) || record.bytes.length !== file.size ||
      fileDigest(record.bytes) !== file.sha256) throw new ArtworkConflict()
  return Uint8Array.from(record.bytes)
}

export function checkReceipt(found: Acceptance | null, expected: Acceptance) {
  if (!found || !isDeepStrictEqual(found, expected)) throw new ArtworkConflict()
}

export function sameOriginal(a: OriginalFile, b: OriginalFile) {
  if (!isDeepStrictEqual(originalFile.parse(a), originalFile.parse(b))) throw new ArtworkConflict()
}
