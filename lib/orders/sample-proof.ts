import 'server-only'
import type { NextRequest } from 'next/server'
import { getAuthenticatedUser } from '@/lib/auth/middleware'
import { needsRecipient } from '@/lib/assets/preview-marker'
import { digest } from './checkout-draft'
import { draftJSON } from './draft-json'
import { sampleReference, type SampleReference } from './sample-reference'
import { resolveSample } from './sample-recipient'

type File = {
  owner: string
  id: string
  bytes: Uint8Array
  sender?: string
}

// Include only opaque IDs, position, revision and fingerprints. In particular
// the original manual row ID, customer name and address never enter metadata.
export function sampleMetadata(file: File, selected: SampleReference) {
  const raw = Buffer.from(draftJSON(sampleReference.parse(selected))).toString('base64url')
  const binding = digest(JSON.stringify([file.owner, file.id, file.sender ?? null, raw, digest(file.bytes)]))
  return raw + '.' + binding
}

export async function currentSample(
  req: NextRequest, db: Parameters<typeof resolveSample>[0]['db'], file: File, value: string | undefined,
) {
  if (!needsRecipient(file.bytes)) return value === undefined
  if (!value || req.signal.aborted) return false
  const [raw] = value.split('.')
  let data: unknown
  try {
    data = JSON.parse(Buffer.from(raw, 'base64url').toString('utf8'))
  } catch {
    return false
  }
  const reference = sampleReference.safeParse(data)
  if (!reference.success || sampleMetadata(file, reference.data) !== value) return false
  const current = await resolveSample({ db, req, owner: file.owner }, reference.data)
  if (!current || req.signal.aborted) return false
  return (await getAuthenticatedUser(req))?.id === file.owner && !req.signal.aborted
}
