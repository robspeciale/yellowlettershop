import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { useRef } from 'react'
import { act, renderHook } from '@testing-library/react/pure'
import { createDesignerDocument } from '@/components/designer/designer-templates'
import { useDesignerHistory } from '@/hooks/use-designer-history'
import { useDesignerSave } from '@/hooks/use-designer-save'
import { useDesignerAutosave } from '@/hooks/use-designer-autosave'
import { loadDesignBackup } from '@/app/design/customize/recovery'
import type { OrderState } from '@/types/orders'

export async function exerciseEditorSaves() {
  const id = randomUUID(), owner = randomUUID(), draftId: string = randomUUID()
  const first = { ...createDesignerDocument('yellow-letter'), designId: id, updatedAt: '2026-12-12T00:00:00.000Z' }
  const actor = new AbortController()
  const order = { current: { id: draftId, updatedAt: '2026-12-12T09:00:00.000Z', state: { step: 1 } as OrderState } }
  const returned: string[] = [], problems: Array<string | null> = []
  const calls: { path: string; method?: string; body: Record<string, unknown>; respond: (r: Response) => void }[] = []
  const session = {
    owner, signal: actor.signal,
    request: (path: string, options: RequestInit = {}) => new Promise<Response>(respond => {
      calls.push({ path, method: options.method, body: JSON.parse(String(options.body ?? '{}')), respond })
    }),
  }
  const timers = new Map<number, () => void>()
  let nextId = 9000
  const start = window.setTimeout, stop = window.clearTimeout
  window.setTimeout = ((fn: () => void, delay: number) => {
    if (delay !== 3000) return start(fn, delay)
    timers.set(++nextId, fn)
    return nextId
  }) as typeof window.setTimeout
  window.clearTimeout = ((token?: number) => {
    if (token && timers.delete(token)) return
    stop(token)
  }) as typeof window.clearTimeout
  const view = renderHook(() => {
    const ref = useRef<() => Promise<unknown>>(async () => {})
    const autosave = useDesignerAutosave({ enabled: true, onSave: async () => { await ref.current() } })
    const doc = useDesignerHistory(autosave.setDirty)
    const save = useDesignerSave({
      session, order, doc, autosave, loaded: true,
      onProblem: message => problems.push(message), onReturn: draft => returned.push(draft),
    })
    ref.current = save.saveDesign
    return { doc, autosave, ...save }
  })
  const get = () => view.result.current
  const backup = () => loadDesignBackup(owner, draftId)
  const latest = () => calls.at(-1)!
  const reply = () => Response.json({
    designId: latest().body.creationId ?? latest().body.designId,
    revision: (latest().body.designState as typeof first).updatedAt,
  })
  const send = async (response = reply()) => {
    await act(async () => { latest().respond(response) })
  }
  const tick = () => {
    assert.equal(timers.size, 1)
    const [token, fn] = [...timers][0]
    timers.delete(token)
    act(() => { fn() })
  }
  try {
    act(() => get().doc.hydrate(first))
    act(() => get().doc.commitDocument({ ...first, templateName: 'First edit' }))
    const earliest = nextId
    act(() => get().doc.commitDocument({ ...first, templateName: 'Later edit' }))
    assert.equal(timers.has(earliest), false)
    tick()
    assert.equal(latest().method, 'PUT')
    assert.equal(latest().body.previousUpdate, first.updatedAt)
    assert.equal(backup()?.document.templateName, 'Later edit')
    await act(async () => { assert.equal(await get().saveDesign(), undefined) })
    assert.equal(calls.length, 1, 'a second click must not start another request')
    const originalRevision = (latest().body.designState as typeof first).updatedAt

    act(() => get().doc.commitDocument({ ...first, templateName: 'Different copy' }, true))
    const copyId = get().doc.target.id
    assert.notEqual(copyId, id)
    await send()
    assert.equal(get().doc.documentState.designId, undefined)
    assert.equal(get().autosave.status, 'dirty')
    tick()
    assert.equal(latest().method, 'POST')
    assert.equal(latest().body.creationId, copyId)
    await send(new Response(null, { status: 503 }))
    assert.equal(get().autosave.status, 'error')
    assert.equal(backup()?.target?.id, copyId)
    assert.match(problems.at(-1) ?? '', /browser has a copy/i)
    act(() => { void get().saveDesign() })
    assert.equal(latest().body.creationId, copyId)
    await send()
    assert.equal(get().autosave.status, 'saved')
    assert.equal(backup()?.document.designId, copyId)
    assert.equal(backup()?.draftRevision, order.current.updatedAt)
    assert.equal(loadDesignBackup(randomUUID(), draftId), null)
    act(() => get().doc.handleUndo())
    assert.equal(get().doc.target.previousUpdate, originalRevision)

    act(() => { void get().continueToOrder() })
    assert.equal(latest().body.designId, id)
    assert.equal(latest().body.previousUpdate, originalRevision)
    await send(new Response(null, { status: 409 }))
    assert.ok(get().hasConflict)
    const count = calls.length
    await act(async () => { await get().continueToOrder() })
    assert.equal(calls.length, count)
    act(() => get().startSeparateCopy())
    assert.equal(get().hasConflict, false)
    const separateId = get().doc.target.id
    assert.ok(![id, copyId].includes(separateId))
    act(() => get().doc.handleUndo())
    assert.ok(get().hasConflict, 'undo cannot clear the conflict on the previous copy')
    act(() => get().doc.handleRedo())
    assert.equal(get().hasConflict, false)
    act(() => { void get().continueToOrder() })
    assert.equal(latest().body.creationId, separateId)
    await send(Response.json({ designId: id, revision: new Date().toISOString() }))
    assert.equal(get().autosave.status, 'error')
    assert.ok(calls.every(call => call.path === '/api/design/save'))
    act(() => { void get().continueToOrder() })
    assert.equal(latest().body.creationId, separateId)
    const revision = (latest().body.designState as typeof first).updatedAt
    await send()
    assert.equal(latest().path, '/api/orders/drafts')
    assert.equal(latest().body.orderId, draftId)
    assert.equal(latest().body.expectedUpdate, order.current.updatedAt)
    assert.equal(latest().body.designRevision, revision)
    await send(Response.json({ orderId: randomUUID(), updatedAt: new Date().toISOString() }))
    assert.equal(latest().path, '/api/orders/drafts/' + draftId)
    await send(new Response(null, { status: 503 }))
    assert.equal(returned.length, 0)
    assert.equal(get().returning, false)
    assert.equal(get().unlinked?.pending?.draftId, draftId)
    assert.equal(backup()?.pending?.draftId, draftId)
    const afterLoss = calls.length
    act(() => { void get().continueToOrder() })
    assert.equal(latest().path, '/api/orders/drafts/' + draftId)
    await send(Response.json({ orderState: { step: 1 }, updatedAt: order.current.updatedAt }))
    assert.equal(latest().path, '/api/orders/drafts')
    assert.equal(latest().body.designRevision, revision)
    await send(Response.json({ orderId: draftId, designId: separateId, designRevision: revision, updatedAt: order.current.updatedAt }))
    await send(new Response(null, { status: 503 }))
    assert.equal(get().returning, false)
    assert.equal(returned.length, 0)
    act(() => { void get().continueToOrder() })
    await send(Response.json({ orderState: { design: { designId: separateId, designJson: get().doc.documentState } },
      updatedAt: '2026-12-14T00:00:00.000Z' }))
    assert.ok(calls.slice(afterLoss).every(call => call.path !== '/api/design/save'))
    assert.equal(backup()?.linked, draftId)
    assert.equal(backup()?.pending, undefined)
    assert.deepEqual(returned, [draftId])
    assert.equal(get().returning, true)

    // A fresh editor loses access before its saved reply arrives.
    const second = renderHook(() => {
      const autosave = useDesignerAutosave({ enabled: false, onSave: () => {} })
      const doc = useDesignerHistory(autosave.setDirty)
      const save = useDesignerSave({
        session, order, doc, autosave, loaded: true, onProblem: message => problems.push(message),
        onReturn: draft => returned.push(draft),
      })
      return { doc, save }
    })
    act(() => second.result.current.doc.hydrate(first))
    act(() => { void second.result.current.save.continueToOrder() })
    const beforeSignOut = backup(), sent = calls.length
    actor.abort()
    await send()
    await act(async () => { await second.result.current.save.continueToOrder() })
    assert.equal(calls.length, sent)
    assert.deepEqual(backup(), beforeSignOut)
    assert.deepEqual(returned, [draftId])
    assert.equal(second.result.current.doc.target.previousUpdate, first.updatedAt)
    second.unmount()
  } finally {
    view.unmount()
    window.setTimeout = start
    window.clearTimeout = stop
  }
}
