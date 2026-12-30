import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { JSDOM } from 'jsdom'
import type { FPDDesignData } from '@/types/orders'
import { createDesignerDocument, designerStorageKey } from '@/components/designer/designer-templates'
import { loadDesignBackup, prepareDesignSave, recoverDesign, savedRevision, storeDesignBackup } from '@/app/design/customize/recovery'

const id = randomUUID(), owner = randomUUID(), draft = randomUUID()
const original = {
  ...createDesignerDocument('yellow-letter'), designId: id, updatedAt: '2026-12-15T08:00:00.000Z',
}
const selection: FPDDesignData = {
  designId: id, designJson: original, variablesUsed: [], isCustomDesign: true,
}
const version = '2026-12-18T10:00:00.000Z'
const changed = '2026-12-20T10:00:00.000Z'

async function exercise() {
  const win = new JSDOM('<body></body>', { url: 'http://127.0.0.1:3010/', pretendToBeVisual: true }).window
  for (const key of ['window', 'document', 'localStorage', 'HTMLElement', 'Element', 'Node', 'MutationObserver'] as const) {
    Object.defineProperty(globalThis, key, { configurable: true, value: win[key] })
  }
  let requests = 0
  globalThis.fetch = async () => { requests++; throw Error('Offline rehearsal') }
  const { renderHook, act, cleanup } = await import('@testing-library/react/pure')
  const { useDesignerDocument } = await import('@/hooks/use-designer-document')
  const noop = () => {}
  try {
    const localKey = designerStorageKey(owner, draft)
    const load = () => loadDesignBackup(owner, draft)
    assert.equal(load(), null)
    assert.equal(recoverDesign(undefined, null), null)
    for (const bad of ['{', '{}', 'null', '""', '{"document":{}}']) {
      win.localStorage.setItem(localKey, bad)
      assert.throws(() => recoverDesign(undefined, load()))
      assert.equal(win.localStorage.getItem(localKey), bad)
    }
    win.localStorage.removeItem(localKey)
    const active = { document: { ...original, updatedAt: changed }, draftRevision: version,
      target: { id, previousUpdate: original.updatedAt } }
    assert.ok(storeDesignBackup(owner, draft, active))
    assert.equal(loadDesignBackup(randomUUID(), draft), null)
    assert.equal(loadDesignBackup(owner, randomUUID()), null)
    assert.equal(recoverDesign(selection, load(), version)?.document.updatedAt, changed)
    // A later draft timestamp may just mean someone changed the list.
    assert.equal(recoverDesign(selection, load(), '2026-12-21T00:00:00.000Z')?.document.updatedAt, changed)
    const different = { ...selection, designJson: { ...original, updatedAt: version } }
    assert.ok(recoverDesign(different, load(), '2026-12-19T00:00:00.000Z')?.conflict)
    const identical = { ...selection, designJson: active.document }
    assert.equal(recoverDesign(identical, load(), '2026-12-19T00:00:00.000Z')?.conflict, undefined)
    assert.throws(() => recoverDesign({ ...selection, designId: randomUUID() }, null, version))
    for (const bad of [{ pages: undefined }, { pages:{ front: [] } }, { formatId: ' ' }, { orientation: 'reversed' }]) {
      assert.throws(() => recoverDesign({ ...selection, designJson: { ...original, ...bad } }, null, version))
    }
    const legacy = { ...original }
    delete legacy.formatId
    assert.equal(recoverDesign({ ...selection, designJson: legacy }, null, version)?.document.formatId, 'letter_8_5x11')
    const { exerciseEditorSaves } = await import('./design-cases')
    await exerciseEditorSaves()
    const { exerciseRecoveryRaces } = await import('./backup-race')
    await exerciseRecoveryRaces()
    const before = win.localStorage.getItem(localKey)
    Object.defineProperty(win.Storage.prototype, 'setItem', { value() { throw Error('No room') } })
    assert.equal(storeDesignBackup(owner, draft, active), false)
    assert.equal(win.localStorage.getItem(localKey), before)
    const view = renderHook(() => useDesignerDocument({
      activePage: 'front', selectedElement: null, imageReplaceTarget: null,
      markDirty: noop, setSelectedElement: noop, setActivePanel: noop, setActiveTool: noop,
      setMode: noop, setImageReplaceTarget: noop, setActivePage: noop,
    }))
    const get = () => view.result.current
    const postcard = createDesignerDocument('postcard-offer', { formatId: 'postcard_4x6', orientation: 'landscape' })
    act(() => get().hydrate({ ...postcard, designId: id }))
    const prior = get()
    const update = prepareDesignSave(prior.documentState, prior.target)
    assert.equal(update.method, 'PUT')
    assert.equal(update.request.designState.designId, id)
    act(() => prior.handleTemplateChange('yellow-letter'))
    const copy = get()
    assert.equal(copy.formatId, 'postcard_4x6')
    assert.equal(copy.documentState.orientation, 'landscape')
    assert.equal(copy.documentState.designId, undefined)
    assert.notEqual(copy.target.id, id)
    assert.equal(copy.canvasSize.width, 600)
    act(() => prior.confirmSave(update.designState.updatedAt))
    assert.equal(get().documentState, copy.documentState, 'a late answer must leave the new copy untouched')
    const creation = prepareDesignSave(copy.documentState, copy.target)
    assert.equal(creation.method, 'POST')
    assert.equal('creationId' in creation.request && creation.request.creationId, copy.target.id)
    const retry = prepareDesignSave(copy.documentState, copy.target)
    assert.equal('creationId' in retry.request && retry.request.creationId, copy.target.id)
    assert.throws(() => savedRevision({ designId:id, revision:changed }, copy.target))
    assert.throws(() => savedRevision({ designId:copy.target.id, revision:'invalid' }, copy.target))
    assert.throws(() => prepareDesignSave(original, copy.target))
    const saved = savedRevision({ designId:copy.target.id, revision:creation.designState.updatedAt }, copy.target)
    act(() => get().updateElement('letter-body', { content: 'Newer fictional text' }))
    act(() => copy.confirmSave(saved))
    const current = get().documentState
    assert.equal(current.designId, copy.target.id)
    assert.ok(JSON.stringify(current.pages).includes('Newer fictional text'))
    act(() => get().handleUndo())
    assert.equal(get().documentState.designId, copy.target.id)
    assert.equal(prepareDesignSave(get().documentState, get().target).method, 'PUT')
    act(() => get().handleUndo())
    assert.equal(get().documentState.designId, id)
    assert.equal(get().target.previousUpdate, update.designState.updatedAt)
    assert.deepEqual(get().documentState.pages, postcard.pages)
    act(() => get().handleRedo())
    act(() => get().handleRedo())
    assert.deepEqual(get().documentState, current)
    assert.equal(get().target.previousUpdate, saved)
    act(() => get().toggleOrientation())
    assert.deepEqual(get().canvasSize, { width: 400, height: 600 })
    assert.equal(get().formatId, 'postcard_4x6')
    assert.notDeepEqual(get().documentState.pages.front, current.pages.front)
    act(() => get().handleUndo())
    assert.deepEqual(get().documentState.pages, current.pages)
    assert.equal(requests, 0)
    console.log('Verified copy identity and recovery')
  } finally {
    cleanup()
    win.close()
  }
}

void exercise().catch(error => { console.error(String(error).slice(0, 320)); process.exitCode = 1 })
