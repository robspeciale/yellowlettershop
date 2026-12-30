import { readDraft } from '@/lib/orders/submission'
import type { OrderState } from '@/types/orders'
import { confirmedDraft, loadDesignBackup, matchesDesign, sameBackup, storeDesignBackup, type ObservedBackup, type Recovery } from './recovery'

type EditorDraft = { id: string; updatedAt: string; state: OrderState }
type DraftSession = {
  request: (path: string, options?: RequestInit, beforeSend?: () => void) => Promise<Response>
  signal: AbortSignal
  owner: string
  verifyOwner?: () => Promise<void>
}

export function pendingLink(saved: Recovery, existing: EditorDraft | null): Recovery {
  return {
    ...saved, draftRevision: existing?.updatedAt,
    pending: { draftId: existing?.id ?? crypto.randomUUID(), expectedUpdate: existing?.updatedAt },
  }
}

// A dropped response is ambiguous. Resolve the exact draft and artwork
// before allowing a retry. A retry reuses the original ID and revision.
export async function linkDesign(
  session: DraftSession, existing: EditorDraft | null, copy: Recovery, retry: boolean,
  stillEditing: () => boolean = () => true, observed?: ObservedBackup,
) {
  const { document, target, pending, attempt } = copy
  if (!pending || !attempt || !target?.previousUpdate || document.designId !== target.id ||
      target.previousUpdate !== document.updatedAt || pending.expectedUpdate !== existing?.updatedAt ||
      (existing && existing.id !== pending.draftId)) throw Error('Check the saved draft and artwork.')
  const { draftId } = pending
  const { owner, signal, request } = session
  function current() {
    signal.throwIfAborted()
    const latest = loadDesignBackup(owner, existing?.id)
    if (!latest?.pending || latest.attempt !== attempt || latest.pending.draftId !== draftId ||
        latest.pending.expectedUpdate !== existing?.updatedAt || latest.target?.id !== document.designId ||
        latest.target?.previousUpdate !== document.updatedAt ||
        (observed && !sameBackup(latest, observed))) throw Error('Another editor changed the recovery copy.')
  }
  function ready() {
    current()
    if (!stillEditing()) throw Error('Reopen the original draft.')
  }
  function complete(updatedAt: string) {
    current()
    const confirmed = { document, target, draftRevision: updatedAt, linked: draftId, attempt }
    if (!storeDesignBackup(owner, existing?.id, confirmed, attempt, observed)) throw Error('Check the saved draft again.')
    return draftId
  }
  async function lookup() {
    ready()
    let missing = false
    const result = await readDraft(draftId, async (url, options) => {
      const response = await request(url, options)
      missing = response.status === 404
      return response
    }).catch(error => {
      if (!existing && missing) return null
      throw error
    })
    await session.verifyOwner?.()
    current()
    if (!result) return
    if ('submittedOrderId' in result) throw Error('Review the submitted order.')
    if (existing && result.updatedAt === existing.updatedAt) return
    const state = result.orderState
    const art = state.designAndContent?.design ?? state.design
    if (!matchesDesign(art, document)) throw Error('The draft artwork changed.')
    confirmedDraft({ orderId: draftId, updatedAt: result.updatedAt }, existing)
    return complete(result.updatedAt)
  }

  current()
  if (retry && await lookup()) return draftId
  ready()
  const now = new Date()
  try {
    const response = await request('/api/orders/drafts', {
      method: 'POST', headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        ...(existing ? { orderId: draftId, expectedUpdate: existing.updatedAt } : { creationId: draftId }),
        designId: target.id, designRevision: target.previousUpdate,
        orderState: existing?.state ?? {
          step: 1, totalSteps: 6, entryPoint: 'design_tool_save', isDraft: true,
          listData: { useMailingData: true }, validationErrors: {}, createdAt: now, updatedAt: now,
        },
      }),
    }, ready)
    if (!response.ok) throw Error('Draft not confirmed.')
    const receipt = await response.json()
    await session.verifyOwner?.()
    if (confirmedDraft(receipt, existing) !== draftId || receipt.designId !== target.id ||
        receipt.designRevision !== target.previousUpdate) throw Error('Check the original draft.')
    return complete(receipt.updatedAt)
  } catch {
    const found = await lookup()
    if (found) return found
    throw Error('Draft link unconfirmed.')
  }
}
