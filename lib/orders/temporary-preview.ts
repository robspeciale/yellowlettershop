import 'server-only'
import { type NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { getAuthenticatedUser, withAuth } from '@/lib/auth/middleware'
import { createClient } from '@/utils/supabase/service'
import { currentCheckoutDownload, designSender } from './checkout-review'
import { proofArtwork } from '@/lib/assets/artwork-access'
import { reopenPublication } from '@/lib/assets/preview-publication'
import { previewMetadata } from './preview-metadata'
import { currentSample } from './sample-proof'
import { previewLifetimeMs, previewPath } from '@/lib/orders/preview-retention'
import { PROOF_BUCKET } from '@/lib/orders/proof-storage'

const headers = {
  'Cache-Control': 'private, no-store',
  'Cross-Origin-Resource-Policy': 'same-origin',
  'Referrer-Policy': 'no-referrer',
  'X-Content-Type-Options': 'nosniff',
}
const missing = () => NextResponse.json({ error: 'Preview not found' }, { status: 404, headers })
const unavailable = () => NextResponse.json({ error: 'Preview unavailable' }, { status: 503, headers })
// A preview ID can only identify a file inside the current user's folder.
// Do not accept a storage path, owner, or expiry supplied by the browser.
export function readTemporaryPreview(kind: 'designer' | 'checkout') {
  const read = withAuth(async (req, { userId }) => {
    const query = req.nextUrl.searchParams
    const id = z.string().uuid().safeParse(query.get('id'))
    if (!id.success || Array.from(query.keys()).length !== 1) return missing()
    const path = userId + (kind === 'designer' ? '/' : '/proofs/') + id.data + '.pdf'
    if (!previewPath.test(path)) return missing()
    try {
      const db = createClient()
      const bucket = db.storage.from(PROOF_BUCKET)
      const info = await bucket.info(path)
      if (info.error) {
        return 'statusCode' in info.error && String(info.error.statusCode) === '404' ? missing() : unavailable()
      }
      const file = previewMetadata.safeParse(info.data)
      if (!file.success || file.data.name !== path) return missing()
      // Storage creation time is fixed. Reading or reopening the link never renews it.
      const created = Date.parse(file.data.createdAt)
      const active = () => {
        const age = Date.now() - created
        return age >= 0 && age < previewLifetimeMs
      }
      if (!active()) return missing()
      const pdf = await bucket.download(path)
      if (pdf.error || pdf.data?.type.split(';')[0] !== 'application/pdf') return unavailable()
      const bytes = await pdf.data.arrayBuffer()
      if (Buffer.from(bytes).toString('ascii', 0, 5) !== '%PDF-') return unavailable()
      const { ylsDraft, ylsBinding } = file.data.metadata
      const currentSelection = async () => {
        if (ylsDraft) {
          if (kind !== 'designer') return false
          const selection = await designSender(db, userId, ylsDraft)
          return !!selection && selection.binding(new Uint8Array(bytes)) === ylsBinding
        }
        return kind !== 'checkout' || currentCheckoutDownload(db, userId, id.data, new Uint8Array(bytes))
      }
      if (!await currentSelection()) return missing()
      const { ylsSample: sample, ylsPublication: marker } = file.data.metadata
      const recipientMatches = () => currentSample(req, db,
        { owner: userId, id: id.data, bytes: new Uint8Array(bytes), sender: ylsBinding }, sample)
      if (kind !== 'designer' && sample) return missing()
      const issued = await reopenPublication(proofArtwork(req, userId), {
        owner: userId, kind, id: id.data, pdf: new Uint8Array(bytes),
        sender: ylsDraft && ylsBinding ? { id: ylsDraft, binding: ylsBinding } : undefined,
      }, marker, Date.now, async () => {
        if (!await recipientMatches() || !await currentSelection()) return false
        const viewer = await getAuthenticatedUser(req)
        return viewer?.id === userId
      })
      if (!issued || req.signal.aborted || !active()) return missing()
      // A PDF without a private original skips the publication callback.
      if (!marker && (!await recipientMatches() || (sample && ylsDraft && !await currentSelection()))) return missing()
      if (req.signal.aborted || !active()) return missing()
      return new NextResponse(bytes, { headers: {
        ...headers,
        'Content-Type': 'application/pdf',
        'Content-Disposition': 'inline; filename="' + (kind === 'designer' ? 'design' : 'order') + '-proof.pdf"',
      } })
    } catch {
      return unavailable()
    }
  })

  return async (request: NextRequest, context: unknown) => {
    const response = await read(request, context)
    for (const [name, value] of Object.entries(headers)) response.headers.set(name, value)
    return response
  }
}
