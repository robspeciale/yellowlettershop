import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { act, renderHook } from '@testing-library/react/pure'
import { createDesignerDocument } from '@/components/designer/designer-templates'
import { loadDesignBackup, recoverDesign, storeDesignBackup, type Recovery } from '@/app/design/customize/recovery'
import { linkDesign, pendingLink } from '@/app/design/customize/draft-link'
import { useDesignerHistory } from '@/hooks/use-designer-history'
import { useDesignerSave } from '@/hooks/use-designer-save'
import { useDesignerAutosave } from '@/hooks/use-designer-autosave'
import type { OrderState } from '@/types/orders'

async function competingTabs() {
  const id = randomUUID(), owner = randomUUID(), draftId = randomUUID()
  const first = { ...createDesignerDocument('yellow-letter'), designId: id, updatedAt: '2026-12-01T00:00:00.000Z' }
  const order = { current: { id: draftId, updatedAt: '2026-12-02T00:00:00.000Z', state: { step: 1 } as OrderState } }
  function tab(title: string) {
    let respond: (answer: Response) => void, sent: typeof first
    const session = {
      owner, signal: new AbortController().signal,
      request: (path: string, options: RequestInit = {}) => new Promise<Response>(reply => {
        assert.equal(path, '/api/design/save')
        sent = JSON.parse(String(options.body)).designState
        respond = reply
      }),
    }
    const page = renderHook(() => {
      const autosave = useDesignerAutosave({ enabled: false, onSave: () => {} })
      const doc = useDesignerHistory(autosave.setDirty)
      const save = useDesignerSave({
        session, order, doc, autosave, loaded: true, onProblem: () => {}, onReturn: () => assert.fail(),
      })
      return { doc, save, autosave }
    })
    const current = () => page.result.current
    act(() => current().doc.hydrate(first))
    act(() => current().doc.commitDocument({ ...first, templateName: title }))
    return {
      current, unmount: page.unmount,
      send() { act(() => { void current().save.saveDesign() }) },
      success() { return act(async () => respond(Response.json({ designId: id, revision: sent.updatedAt }))) },
      fail() { return act(async () => respond(new Response(null, { status: 409 }))) },
    }
  }
  const a = tab('First tab'), b = tab('Unsynced edits')
  try {
    a.send()
    b.send()
    await b.fail()
    const unsynced = loadDesignBackup(owner, draftId)
    assert.equal(unsynced?.document.templateName, 'Unsynced edits')
    assert.equal(b.current().autosave.status, 'error')
    await a.success()
    assert.equal(a.current().autosave.status, 'saved')
    assert.deepEqual(loadDesignBackup(owner, draftId), unsynced)
    const art = a.current().doc.documentState
    const decision = recoverDesign({ designId: id, isCustomDesign: true, designJson: art, variablesUsed: [] },
      unsynced, '2026-12-29T00:00:00.000Z', draftId)
    assert.ok(decision?.conflict)
    assert.equal(decision?.document.templateName, 'Unsynced edits')
    assert.equal(decision?.conflict?.draft?.templateName, 'First tab')
  } finally {
    a.unmount()
    b.unmount()
  }
}

async function interruptedLink(landed: boolean, existing: boolean) {
  const id = randomUUID(), owner = randomUUID()
  const draft = existing ? {
    id: randomUUID(), updatedAt: '2026-12-01T00:00:00.000Z', state: { step: 1 } as OrderState,
  } : null
  const revision = '2026-12-08T12:00:00.000Z'
  const document = { ...createDesignerDocument('yellow-letter'), designId: id, updatedAt: revision }
  const initial: Recovery = { document, target: { id, previousUpdate: revision }, attempt: randomUUID() }
  const copy = pendingLink(initial, draft)
  const number = copy.pending!.draftId
  const savedAt = '2026-12-02T05:00:00.000Z'
  assert.ok(storeDesignBackup(owner, draft?.id, copy))
  let tries = 0, inserts = 0, gets = 0, lost = true
  const actor = new AbortController()
  const session = {
    owner, signal: actor.signal,
    async request(path: string, options: RequestInit = {}) {
      if (options.method === 'POST') {
        tries++
        assert.equal(path, '/api/orders/drafts')
        const body = JSON.parse(String(options.body))
        assert.equal(body.designId, id)
        assert.equal(body.designRevision, revision)
        assert.equal(body.creationId, draft ? undefined : number)
        assert.equal(body.orderId, draft?.id)
        assert.equal(body.expectedUpdate, draft?.updatedAt)
        if (tries === 1) {
          if (landed) inserts++
          throw Error('Confirmation dropped')
        }
        inserts++
        return Response.json({ orderId: number, updatedAt: savedAt, designId: id, designRevision: revision })
      }
      gets++
      assert.equal(path, '/api/orders/drafts/' + number)
      if (lost) return new Response(null, { status: 503 })
      if (!inserts) return draft ? Response.json({ orderState: draft.state, updatedAt: draft.updatedAt }) :
        new Response(null, { status: 404 })
      const data = { ...document, designId: undefined }
      return Response.json({
        updatedAt: savedAt,
        orderState: { designAndContent: { design: { designId: id, designJson: data } } },
      })
    },
  }

  await assert.rejects(linkDesign(session, draft, copy, false))
  assert.equal(tries, 1)
  assert.equal(inserts, Number(landed))
  assert.equal(gets, 1)
  const stored = loadDesignBackup(owner, draft?.id)
  assert.ok(stored?.pending)
  assert.equal(storeDesignBackup(owner, draft?.id, initial), false, 'a different save cannot discard the pending link')
  const reloaded = recoverDesign(undefined, stored, draft?.updatedAt, draft?.id)!
  assert.equal(reloaded.pending?.draftId, number)
  await assert.rejects(linkDesign({ ...session, owner: randomUUID() }, draft, reloaded, true))
  assert.equal(gets, 1)
  if (draft && landed) {
    const matched = recoverDesign({ designId: id, designJson: document, isCustomDesign: true, variablesUsed: [] }, stored, savedAt, number)
    assert.equal(matched?.pending?.draftId, number, 'the exact draft still needs a read before clearing the pending link')
  }
  lost = false
  assert.equal(await linkDesign(session, draft, reloaded, true), number)
  assert.equal(gets, 2)
  assert.equal(tries, landed ? 1 : 2)
  assert.equal(inserts, 1)
  const confirmed = loadDesignBackup(owner, draft?.id)
  assert.equal(confirmed?.linked, number)
  assert.equal(confirmed?.pending, undefined)
  await assert.rejects(linkDesign(session, draft, reloaded, true), /changed the recovery copy/)
  actor.abort()
  await assert.rejects(linkDesign(session, draft, reloaded, true))
  assert.equal(gets, 2)
  assert.equal(inserts, 1)
}

export async function exerciseRecoveryRaces() {
  await competingTabs()
  for (const landed of [true, false]) {
    for (const existing of [true, false]) await interruptedLink(landed, existing)
  }
}
