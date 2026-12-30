import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import type { AuthenticatedRequest } from '@/lib/auth/middleware'
import { privateOrderRequest } from '@/lib/orders/private-request'
import { draftIdle } from '@/lib/orders/draft-access'
import { createClient } from '@/utils/supabase/service'
import { hasDesignLayout } from '@/components/designer/design-document'
import { draftPayload, savedArtwork, updateWizard } from '@/lib/orders/wizard-state'
import type { OrderState } from '@/types/orders'

// Match the canonical ID returned by PostgreSQL before accepting a write.
const draftId = z.string().uuid().refine(id => id === id.toLowerCase())
const SaveDraftSchema = z.object({
  orderId: draftId.optional(),
  creationId: draftId.optional(),
  orderState: z.object({ step: z.number().int().min(1).max(6) }).passthrough(),
  designId: z.string().uuid().optional(),
  designRevision: z.string().datetime({ offset: true }).optional(),
  expectedUpdate: z.string().max(40).datetime({ offset: true }).refine(x => Number.isFinite(Date.parse(x))).optional()
}).strict()

export const POST = privateOrderRequest(async (req: NextRequest, { userId }: AuthenticatedRequest) => {
  try {
    const parsed = SaveDraftSchema.safeParse(await req.json().catch(() => null))
    if (!parsed.success) return NextResponse.json({ error: 'Invalid draft' }, { status: 400 })
    const { orderId, orderState, designId, expectedUpdate, creationId, designRevision } = parsed.data
    const target = orderId ?? creationId
    if ((creationId && orderId) || (!orderId && expectedUpdate) || (!designId && designRevision) ||
        (orderState.orderId !== undefined && (!target || orderState.orderId !== target))) {
      return NextResponse.json({ error: 'Invalid draft link' }, { status: 400 })
    }
    const confirmed = designId ? { designId, designRevision } : {}
    const supabase = createClient()
    let state = draftPayload(orderState as unknown as OrderState)

    if (designId) {
      const { data, error } = await supabase.from('saved_designs').select('design_data')
        .eq('user_id', userId).eq('id', designId).maybeSingle()
      if (error) throw error
      if (!hasDesignLayout(data?.design_data)) {
        return NextResponse.json({ error: 'Saved design unavailable' }, { status: 404 })
      }
      if (!parsed.data.designRevision || parsed.data.designRevision !== data.design_data.updatedAt ||
          (data.design_data.designId !== undefined && data.design_data.designId !== designId)) {
        return NextResponse.json({ error: 'Review the latest saved design before continuing.' }, { status: 409 })
      }
      state = draftPayload(updateWizard(state, { design: savedArtwork(designId, data.design_data) }))
    }

    if (target && !await draftIdle(supabase, userId, target)) {
      return NextResponse.json({ error: 'Check the original checkout before editing this draft.' }, { status: 409 })
    }
    req.signal.throwIfAborted()
    const now = new Date()
    const expiresAt = new Date(now.getTime() + 30 * 24 * 60 * 60 * 1000).toISOString()

    if (orderId) {
      if (!expectedUpdate) return NextResponse.json({ error: 'Reload this draft before saving.' }, { status: 409 })
      // Keep the exact PostgreSQL timestamp in the filter. A second save in
      // the same millisecond must still invalidate that revision.
      const revision = new Date(Math.max(now.getTime(), Date.parse(expectedUpdate) + 1)).toISOString()
      const query = supabase.from('order_drafts')
        .update({ order_state: state, expires_at: expiresAt, updated_at: revision })
        .eq('id', orderId).eq('user_id', userId).eq('status', 'active').gt('expires_at', now.toISOString())
        .eq('updated_at', expectedUpdate)
      const { data, error } = await query.select('id,updated_at').maybeSingle()
      // An attempt can reserve this revision after the idle check.
      if (error?.code === '23503') {
        return NextResponse.json({ error: 'Check the original checkout before editing this draft.' }, { status: 409 })
      }
      if (error) throw error
      if (!data || data.id !== orderId || !(Date.parse(data.updated_at) > Date.parse(expectedUpdate)) ||
          !await draftIdle(supabase, userId, orderId)) {
        return NextResponse.json({ error: 'Draft unavailable or already changed' }, { status: 409 })
      }
      return NextResponse.json({ orderId, updatedAt: data.updated_at, ...confirmed })
    }

    const { data, error } = await supabase
      .from('order_drafts')
      .insert({ ...(creationId ? { id: creationId } : {}), user_id: userId, order_state: state, expires_at: expiresAt })
      .select('id,updated_at')
      .single()

    if (creationId && error?.code === '23505') {
      // Resolve using an authenticated read of this exact draft, never a new insert.
      return NextResponse.json({ error: 'Confirm the original draft.' }, { status: 409 })
    }
    if (error || !data || (creationId && data.id !== creationId) || !Number.isFinite(Date.parse(data.updated_at))) {
      throw Error('Unconfirmed draft')
    }
    return NextResponse.json({ orderId: data.id, updatedAt: data.updated_at, ...confirmed })
  } catch {
    return NextResponse.json({ error: 'Failed to save draft' }, { status: 500 })
  }
})
