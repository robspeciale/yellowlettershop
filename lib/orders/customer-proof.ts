import { z } from 'zod'
import { firstProofUrl } from './order-summary'

const id = z.string().uuid()
export const proofRevision = z.string().regex(/^[a-f0-9]{64}$/)

export function customerProofUrl(orderId: string, revision?: string) {
  return `/api/orders/${orderId}/proof` + (revision ? `?revision=${revision}` : '')
}

/** Reconstruct the only permitted object key. Never fetch a stored URL or a client-supplied path. */
export function customerProof(owner: string, orderId: string, stored: unknown, digest: unknown) {
  if (!id.safeParse(owner).success || !id.safeParse(orderId).success) return null
  const reference = firstProofUrl(stored)
  if (!reference) return null
  // Old references can be public or signed storage URLs. Discard the host and token.
  const saved = reference.replace(/^https?:\/\/[^/]+\/storage\/v1\/object\/(public|sign)\/design-previews\//i, '').split('?')[0]
  const revision = proofRevision.nullish().safeParse(digest)
  if (!revision.success) return null
  const hash = revision.data ?? undefined
  const path = `${owner}/proofs/order-${orderId}${hash ? '-' + hash : ''}.pdf`
  if (saved !== path) return null
  return { path, revision: hash, url: customerProofUrl(orderId, hash) }
}
