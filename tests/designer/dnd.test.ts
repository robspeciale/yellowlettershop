import { describe, it } from 'mocha'
import { strict as assert } from 'assert'
import {
  DND_MIME,
  releaseDrag,
  setDragPayload,
  readDragPayload,
  dropPointToCanvas,
} from '../../components/designer/dnd'

function fakeDataTransfer() {
  const store: Record<string, string> = {}
  return {
    effectAllowed: '',
    setData(type: string, val: string) {
      store[type] = val
    },
    getData(type: string) {
      return store[type] ?? ''
    },
  }
}

describe('dnd payload codec', () => {
  it('round-trips a module payload', () => {
    const dt = fakeDataTransfer()
    setDragPayload(dt as unknown as DataTransfer, { kind: 'module', moduleId: 'heading' })
    assert.equal(dt.effectAllowed, 'copy')
    assert.deepEqual(readDragPayload(dt as unknown as DataTransfer), {
      kind: 'module',
      moduleId: 'heading',
    })
  })

  it('round-trips an asset payload', () => {
    const dt = fakeDataTransfer()
    const asset = { id: 'a1', name: 'Logo', url: 'u', sourceUrl: 's' }
    setDragPayload(dt as unknown as DataTransfer, { kind: 'asset', asset })
    const out = readDragPayload(dt as unknown as DataTransfer)
    assert.equal(out?.kind, 'asset')
    if (out?.kind === 'asset') assert.deepEqual(out.asset, asset)
  })

  it('sends only an opaque one-use handle and keeps the exact asset object in this tab', () => {
    const dt = fakeDataTransfer() as unknown as DataTransfer
    const asset = { kind: 'private' as const, id: 'private-owner', name: 'Fictional House #1.jpeg' }
    setDragPayload(dt, { kind: 'asset', asset })
    const encoded = dt.getData(DND_MIME)
    assert.doesNotMatch(encoded, /private-owner|Fictional|jpeg|sourceUrl/)
    assert.deepEqual(Object.keys(JSON.parse(encoded)).sort(), ['key', 'kind'])
    const selection = readDragPayload(dt)
    assert.ok(selection?.kind === 'asset')
    assert.equal(selection.asset, asset)
    assert.equal(readDragPayload(dt), null)
    setDragPayload(dt, { kind: 'asset', asset })
    releaseDrag()
    assert.equal(readDragPayload(dt), null)
  })

  it('rejects changed, foreign and serialized artwork and unknown module names', () => {
    const dt = fakeDataTransfer() as unknown as DataTransfer
    const asset = { id: 'a1', name: 'Logo', url: 'blob:local', sourceUrl: 'data:unused' }
    const payload = { kind: 'asset' as const, asset }
    setDragPayload(dt, payload)
    const first = dt.getData(DND_MIME)
    assert.doesNotMatch(first, /blob|data:|Logo/)
    for (const bad of [payload, { ...JSON.parse(first), asset }, { kind: 'asset', key: 'wrong' },
      { kind: 'module', moduleId: 'bogus' }, { kind: 'module' }, null]) {
      setDragPayload(dt, payload)
      dt.setData(DND_MIME, JSON.stringify(bad))
      assert.equal(readDragPayload(dt), null)
    }
    dt.setData(DND_MIME, '')
    dt.setData('application/x-yls-module', 'bogus')
    assert.equal(readDragPayload(dt), null)
  })

  it('returns null for empty/garbage data', () => {
    const dt = fakeDataTransfer()
    assert.equal(readDragPayload(dt as unknown as DataTransfer), null)
    dt.setData(DND_MIME, '{not json')
    assert.equal(readDragPayload(dt as unknown as DataTransfer), null)
  })

  it('accepts the legacy application/x-yls-module mime', () => {
    const dt = fakeDataTransfer()
    dt.setData('application/x-yls-module', 'shape')
    assert.deepEqual(readDragPayload(dt as unknown as DataTransfer), {
      kind: 'module',
      moduleId: 'shape',
    })
  })
})

describe('dropPointToCanvas', () => {
  const rect = { left: 100, top: 50 } as DOMRect

  it('maps client coords to canvas space at scale 1, no pan', () => {
    assert.deepEqual(
      dropPointToCanvas({ clientX: 300, clientY: 250 }, rect, { x: 0, y: 0 }, 1),
      { x: 200, y: 200 },
    )
  })

  it('accounts for zoom scale and pan', () => {
    assert.deepEqual(
      dropPointToCanvas({ clientX: 300, clientY: 250 }, rect, { x: 20, y: 10 }, 2),
      { x: (300 - 100 - 20) / 2, y: (250 - 50 - 10) / 2 },
    )
  })
})
