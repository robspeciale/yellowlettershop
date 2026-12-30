import { createHmac, timingSafeEqual } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import { prepareImage, ArtworkReview } from './artwork-bytes'
import { imageLimits } from './artwork-limits'
import { sameFile, type LibraryFile } from './library-contract'
import { artworkRow, indexArtwork, type ArtworkRow } from './artwork-index'
import { artworkLifetime, artworkReference, originalFile, readPermit, uploadReceipt, type ArtworkReference } from './artwork-reference'
import {
  ArtworkConflict, checkOriginal, checkReceipt, checkStore, fileDigest, objectPath, sameOriginal,
  type Acceptance, type ArtworkStore,
} from './artwork-store'

export type ArtworkAccess = {
  owner: string
  db: SupabaseClient
  store: ArtworkStore
  current: () => Promise<void>
}
export type ArtworkClock = { now: () => number; secret: Uint8Array }

function proof(owner: string, row: ArtworkRow): Acceptance {
  return { owner, file: row.file, created: row.entry.created_at }
}

async function authorize(access: ArtworkAccess) {
  await checkStore(access.store)
  await access.current()
}

// Only this local decode step can certify that no write was attempted.
export class RejectedImage extends ArtworkReview {}

export async function saveOriginal(access: ArtworkAccess, input: unknown, incoming: Uint8Array) {
  const parsed = originalFile.safeParse(input)
  if (!parsed.success || !(incoming instanceof Uint8Array) || incoming.byteLength > imageLimits.bytes ||
      incoming.byteLength !== parsed.data.size || fileDigest(incoming) !== parsed.data.sha256) throw new ArtworkReview()
  const file = parsed.data
  const bytes = Uint8Array.from(incoming)
  const { store, db, owner } = access
  const path = objectPath(owner, file.id)
  try {
    await prepareImage({ bytes, mime: file.mime })
  } catch (error) {
    if (error instanceof ArtworkReview) throw new RejectedImage()
    throw error
  }
  await authorize(access)
  let row = await artworkRow(db, owner, file.id)
  const receipt = await store.receipt(path)
  // An identical request may have completed between those two reads. A
  // confirmed but still absent index is a restore hold, never a new insert.
  if (receipt !== null && !row) row = await artworkRow(db, owner, file.id)
  if (row) sameOriginal(row.file, file)
  if (receipt !== null) {
    if (!row) throw new ArtworkConflict()
    checkReceipt(receipt, proof(owner, row))
  }
  await authorize(access)
  let object = await store.original(path)
  if (object === null) {
    if (row || receipt !== null) throw new ArtworkConflict()
    await authorize(access)
    await store.create(path, { owner, file, bytes })
    await authorize(access)
    object = await store.original(path)
  }
  checkOriginal(object, owner, file)
  if (!row) {
    await authorize(access)
    // Do not rebuild a missing index after a receipt was recorded.
    const concurrent = await store.receipt(path)
    await authorize(access)
    if (concurrent === null) await indexArtwork(db, owner, file)
    row = await artworkRow(db, owner, file.id)
    if (!row) throw new ArtworkConflict()
    sameOriginal(row.file, file)
    if (concurrent !== null) checkReceipt(concurrent, proof(owner, row))
  }
  const match = proof(owner, row)
  if (receipt === null) {
    await authorize(access)
    await store.accept(path, match)
  }
  checkReceipt(await store.receipt(path), match)
  await authorize(access)
  checkOriginal(await store.original(path), owner, file)
  const final = await artworkRow(db, owner, file.id)
  if (!final) throw new ArtworkConflict()
  checkReceipt(match, proof(owner, final))
  await authorize(access)
  return uploadReceipt.parse({ file: final.entry, artwork: { id: file.id, sha256: file.sha256 } })
}

// A design may refer only to the exact saved bytes. Never resolve a URL or
// let the client choose a bucket, path, owner, storage policy or credentials.
async function accepted(access: ArtworkAccess, id: string) {
  const { store, db, owner } = access
  const path = objectPath(owner, id)
  await authorize(access)
  const row = await artworkRow(db, owner, id)
  if (!row) throw new ArtworkConflict()
  const receipt = await store.receipt(path)
  checkReceipt(receipt, proof(owner, row))
  // The receipt and the editable directory are independent. Recheck the
  // exact private revision after a slow lookup before granting any access.
  await authorize(access)
  const latest = await artworkRow(db, owner, id)
  if (!latest || !sameFile(row.entry, latest.entry)) throw new ArtworkConflict()
  checkReceipt(receipt, proof(owner, latest))
  return latest
}

async function readOriginal(access: ArtworkAccess, row: ArtworkRow, validatePermit?: () => void) {
  const { owner, store } = access
  const path = objectPath(owner, row.file.id)
  await authorize(access)
  validatePermit?.()
  const bytes = checkOriginal(await store.original(path), owner, row.file)
  const latest = await accepted(access, row.file.id)
  if (!sameFile(latest.entry, row.entry)) throw new ArtworkConflict()
  sameOriginal(latest.file, row.file)
  await access.current()
  return { bytes, mime: row.file.mime }
}

export async function resolveArtwork(access: ArtworkAccess, reference: ArtworkReference) {
  const { id, sha256 } = artworkReference.parse(reference)
  const row = await accepted(access, id)
  if (row.file.sha256 !== sha256) throw new ArtworkConflict()
  return readOriginal(access, row)
}

// This short-lived permit supplements a fresh sign-in check on every read.
// It goes in a request header only. Never give the browser a storage link.
export { artworkLifetime }

function signature(clock: ArtworkClock, row: ArtworkRow, issued: number) {
  if (!(clock.secret instanceof Uint8Array) || clock.secret.byteLength < 32) throw new ArtworkConflict()
  return createHmac('sha256', clock.secret)
    .update(JSON.stringify(['personal-artwork-v1', issued, row.entry, row.file])).digest()
}

function checkTime(clock: ArtworkClock, issued: number) {
  const now = clock.now()
  if (!Number.isSafeInteger(now) || !Number.isSafeInteger(issued) || issued < 1 ||
      now < issued || now >= issued + artworkLifetime) throw new ArtworkConflict()
}

export async function permitOriginal(access: ArtworkAccess, expected: LibraryFile, clock: ArtworkClock) {
  if (expected.user_id !== access.owner) throw new ArtworkConflict()
  const row = await accepted(access, expected.id)
  if (!sameFile(row.entry, expected)) throw new ArtworkConflict()
  await access.current()
  const issued = clock.now()
  checkTime(clock, issued)
  return readPermit.parse({
    artwork: { id: row.file.id, sha256: row.file.sha256 }, expiresAt: issued + artworkLifetime,
    token: String(issued) + '.' + signature(clock, row, issued).toString('hex'),
  })
}

export async function openOriginal(access: ArtworkAccess, id: string, token: string, clock: ArtworkClock) {
  if (!readPermit.shape.token.safeParse(token).success) throw new ArtworkConflict()
  const [timestamp, mac] = token.split('.')
  const issued = Number(timestamp)
  checkTime(clock, issued)
  const row = await accepted(access, id)
  if (!timingSafeEqual(signature(clock, row, issued), Buffer.from(mac, 'hex'))) throw new ArtworkConflict()
  const result = await readOriginal(access, row, () => checkTime(clock, issued))
  checkTime(clock, issued)
  return result
}
