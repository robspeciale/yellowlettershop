import { z } from 'zod'
import { digest } from '@/lib/orders/checkout-draft'
import { previewLifetimeMs, previewPath } from '@/lib/orders/preview-retention'
import { ArtworkReview } from './artwork-bytes'
import { needsPublication, needsRecipient } from './preview-marker'
import { imageLimits } from './artwork-limits'
import { artworkId, artworkReference, checksum } from './artwork-reference'
import type { ProofArtwork } from './proof-artwork'

const sender = z.object({ id: artworkId, binding: checksum }).strict()
const manifest = z.object({
  version: z.literal(1),
  owner: artworkId,
  kind: z.enum(['designer', 'checkout']),
  id: artworkId,
  pdfHash: checksum,
  issued: z.number().int().safe().positive(),
  sender: sender.optional(),
  originals: z.array(artworkReference).min(1).max(imageLimits.placements),
}).strict()
const publication = z.object({
  status: z.enum(['pending', 'confirmed']),
  fingerprint: checksum,
  manifest,
}).strict()

export type Publication = z.infer<typeof publication>
type Input = Pick<Publication['manifest'], 'kind' | 'owner' | 'id' | 'sender'> & { pdf: Uint8Array }

// Server-only and independent from the preview bucket. Reserve is create-only.
// Confirm must compare the pending fingerprint and transition exactly once.
// Only an authoritative absence returns null. A lost response is not absence.
export interface PublicationIndex {
  get(path: string): Promise<unknown>
  reserve(path: string, record: Publication): Promise<boolean>
  confirm(path: string, fingerprint: string): Promise<boolean>
}

function location(files: ProofArtwork, input: Input) {
  const path = input.owner + (input.kind === 'checkout' ? '/proofs/' : '/') + input.id + '.pdf'
  if (input.owner !== files.owner || !previewPath.test(path) ||
    (input.kind === 'checkout' && input.sender)) throw new ArtworkReview()
  return path
}

function fresh(issued: number, now: () => number) {
  const age = now() - issued
  if (!Number.isSafeInteger(age) || age < 0 || age >= previewLifetimeMs) throw new ArtworkReview()
}

function fingerprint(data: Publication['manifest']) {
  // Parse in schema order so a JSON store can reorder fields but cannot
  // drop a reference, change the sender or extend the lifetime.
  return digest(JSON.stringify(manifest.parse(data)))
}

function validate(raw: unknown, status: Publication['status'], marker: string, input: Input, now: () => number) {
  const row = publication.parse(raw)
  const data = row.manifest
  if (row.status !== status || row.fingerprint !== marker || fingerprint(data) !== marker ||
      input.kind !== data.kind || input.id !== data.id || input.owner !== data.owner ||
      input.sender?.id !== data.sender?.id || input.sender?.binding !== data.sender?.binding ||
      digest(input.pdf) !== data.pdfHash || new Set(data.originals.map(ref => ref.id)).size !== data.originals.length) {
    throw new ArtworkReview()
  }
  fresh(data.issued, now)
  return data
}

// Reserve BEFORE the upload. An interrupted upload or later failure must
// remain unavailable even if the file exists and the owner knows its ID.
export async function preparePublication(files: ProofArtwork, input: Input, issued: number, now = Date.now) {
  const originals = files.references()
  if (needsPublication(input.pdf) !== Boolean(originals.length)) throw new ArtworkReview()
  if (!originals.length) return { marker: undefined, confirm: async () => files.verify() }
  try {
    const index = files.publications
    if (!index) throw new ArtworkReview()
    const path = location(files, input)
    const { pdf, ...identity } = input
    const data = manifest.parse({ version: 1, ...identity, pdfHash: digest(pdf), issued, originals })
    const marker = fingerprint(data)
    fresh(issued, now)
    const record: Publication = { manifest: data, fingerprint: marker, status: 'pending' }
    if (await index.reserve(path, record) !== true) throw new ArtworkReview()
    validate(await index.get(path), 'pending', marker, input, now)
    await files.verify()
    fresh(issued, now)
    return { marker, confirm: async () => {
      try {
        await files.verify()
        fresh(issued, now)
        if (await index.confirm(path, marker) !== true) throw new ArtworkReview()
        validate(await index.get(path), 'confirmed', marker, input, now)
        await files.verify()
        fresh(issued, now)
      } catch {
        throw new ArtworkReview()
      }
    } }
  } catch {
    throw new ArtworkReview()
  }
}

export async function reopenPublication(
  files: ProofArtwork, input: Input, marker: string | undefined, now = Date.now,
  stillMatches?: () => Promise<boolean>,
) {
  try {
    if (!needsPublication(input.pdf)) return marker === undefined
    const index = files.publications
    if (!index || marker === undefined) return false
    const path = location(files, input)
    const raw = await index.get(path)
    const data = validate(raw, 'confirmed', marker, input, now)
    await files.recheck(data.originals)
    validate(await index.get(path), 'confirmed', marker, input, now)
    await files.verify()
    if (stillMatches && !await stillMatches()) return false
    if (stillMatches && needsRecipient(input.pdf)) {
      // Checking the current mailing can take longer than reading the PDF.
      // An original or its publication can be withdrawn during that lookup.
      await files.verify()
      validate(await index.get(path), 'confirmed', marker, input, now)
    }
    fresh(data.issued, now)
    return true
  } catch {
    return false
  }
}
