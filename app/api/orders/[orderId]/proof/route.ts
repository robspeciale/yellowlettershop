import { NextRequest, NextResponse } from 'next/server'
import { proofBytes } from '@/lib/orders/proof-file'
import { z } from 'zod'
import { withAuth } from '@/lib/auth/middleware'
import { generateProofForOrder } from '@/lib/orders/generate-proof'
import { customerProof, proofRevision } from '@/lib/orders/customer-proof'
import { PROOF_BUCKET } from '@/lib/orders/proof-storage'
import { createClient } from '@/utils/supabase/service'

const privateHeaders = { 'Cache-Control': 'private, no-store', 'Cross-Origin-Resource-Policy': 'same-origin' }
const missing = () => NextResponse.json({ error: 'Proof not found' }, { status: 404, headers: privateHeaders })
const unavailable = () => NextResponse.json({ error: 'Proof unavailable' }, { status: 503, headers: privateHeaders })

/** The link identifies a revision. Only the current session can authorize the read. */
export const GET = withAuth(async (req: NextRequest, { userId }) => {
  const id = z.string().uuid().safeParse(req.nextUrl.pathname.split('/').at(-2))
  const query = req.nextUrl.searchParams
  const revision = proofRevision.optional().safeParse(query.get('revision') ?? undefined)
  if (!id.success || !revision.success || Array.from(query.keys()).some(k => k !== 'revision') ||
      query.getAll('revision').length > 1) return missing()
  try {
    const db = createClient()
    const { data, error } = await db.from('orders')
      .select('id,created_by,proof_urls,metadata')
      .eq('id', id.data).eq('created_by', userId).maybeSingle()
    if (error) return unavailable()
    if (!data || data.id !== id.data || data.created_by !== userId) return missing()
    const proof = customerProof(userId, data.id, data.proof_urls, data.metadata?.proof_sha256)
    if (!proof || proof.revision !== revision.data) return missing()

    const file = await db.storage.from(PROOF_BUCKET).download(proof.path)
    const bytes = !file.error && await proofBytes(file.data, proof.revision)
    if (!bytes) return unavailable()
    return new NextResponse(bytes, { headers: {
      ...privateHeaders,
      'Content-Type': 'application/pdf',
      'Content-Disposition': 'inline; filename="order-proof.pdf"',
      'X-Content-Type-Options': 'nosniff',
      'Referrer-Policy': 'no-referrer',
    } })
  } catch {
    return unavailable()
  }
})

export const POST = withAuth(async (req: NextRequest, { userId }) => {
  const viewer=req.headers.get('X-YLS-Viewer')
  if (viewer!=null && viewer!==userId) {
    return NextResponse.json({error:'Account changed. Sign in again.'},{status:409,headers:privateHeaders})
  }
  const id = z.string().uuid().safeParse(req.nextUrl.pathname.split('/').at(-2))
  if (!id.success) return NextResponse.json({ error: 'Invalid order.' }, { status: 400 })
  const proof = await generateProofForOrder(id.data, userId)
  return proof.ok ? NextResponse.json({ ready: true },{headers:privateHeaders})
    : NextResponse.json({ error: 'Proof unavailable. Check the order before continuing.' }, { status:409,headers:privateHeaders })
})
