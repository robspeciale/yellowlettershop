import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { describe, it } from 'mocha'
import { placeOriginal, PlacementHold } from '@/components/designer/image-placement'
import { createModuleElement } from '@/components/designer/module-definitions'
import { runPreflight } from '@/components/designer/preflight/preflight-rules'
import { specRectsPx } from '@/components/designer/mail-spec'
import { sourceReference } from '@/lib/assets/design-source'
import { element, sample, pixel } from './image-samples'

const ref = { id: randomUUID(), sha256: 'a'.repeat(64) }
const insert = { kind: 'insert' as const }
const replace = { kind: 'replace' as const, target: 'image-1' }
const background = { kind: 'background' as const }

describe('Private original placement', () => {
  it('inserts at the center of the intended side and keeps production in review', () => {
    const draft = sample([], [element()])
    const { next, selected } = placeOriginal(draft, 'front', ref, insert)
    const image = next.pages.front[0]
    assert.ok(image.type === 'image')
    assert.equal(selected, image.id)
    assert.deepEqual(sourceReference(image), ref)
    assert.deepEqual([image.x, image.y, image.width, image.height, image.name], [170, 110, 260, 180, 'Image'])
    assert.equal(next.pages.back, draft.pages.back)
    assert.equal(draft.pages.front.length, 0)
    const specRects = specRectsPx('postcard_4x6', 'landscape')
    assert.ok(runPreflight([image], { specRects, activePage: 'front' })
      .some(item => item.rule === 'postcard-image-review'))
    const portrait = placeOriginal({ ...draft, orientation: 'portrait' }, 'front', ref, insert).next.pages.front[0]
    assert.deepEqual([portrait.x, portrait.y], [70, 210])
  })

  it('retains editable frame properties and layer label while discarding old sources', () => {
    const old = element(pixel, { name: 'My logo', content: 'discard', opacity: 0.5, rotation: 60,
      fit: 'contain', sourceUrl: pixel, zIndex: 7 })
    const draft = sample([old])
    const { next, selected } = placeOriginal(draft, 'front', ref, replace)
    const image = next.pages.front[0]
    assert.ok(image.type === 'image')
    assert.equal(old.src, pixel)
    assert.equal(selected, old.id)
    assert.deepEqual(sourceReference(image), ref)
    assert.deepEqual([image.name, image.rotation, image.fit, image.opacity, image.zIndex, image.width],
      ['My logo', 60, 'contain', 0.5, 7, 100])
    assert.doesNotMatch(JSON.stringify(next), /base64|sourceUrl|content|discard|blob:/)
  })

  it('holds an unknown, locked, duplicate, hidden or non-image target and rejects malformed references', () => {
    const qr = { ...createModuleElement('qr', { x: 0, y: 0 }, 1), id: replace.target }
    for (const rows of [[], [element(), element()], [element(pixel, { locked: true })],
      [element(pixel, { hidden: true })], [qr]]) {
      assert.throws(() => placeOriginal(sample(rows), 'front', ref, replace), PlacementHold)
    }
    assert.throws(() => placeOriginal(sample(), 'front', { ...ref, sha256: 'bad' }, insert))
    for (const center of [{ x: -1, y: 1 }, { x: 600, y: 200 }, { x: 599, y: 400 }, { x: NaN, y: 2 }]) {
      assert.throws(() => placeOriginal(sample(), 'front', ref, { ...insert, center }), PlacementHold)
    }
  })

  it('keeps the full image frame clear of postal marks, even for a rotated replacement', () => {
    const postage = createModuleElement('stamp', { x: 400, y: 100 }, 2)
    assert.throws(() => placeOriginal(sample([postage]), 'front', ref,
      { ...insert, center: { x: 291, y: 200 } }), PlacementHold)
    const wide = element(pixel, { x: 300, y: 100, width: 90, height: 190, rotation: 90 })
    assert.throws(() => placeOriginal(sample([postage, wide]), 'front', ref, replace), PlacementHold)
    assert.throws(() => placeOriginal(sample([postage]), 'front', ref, background), PlacementHold)
    assert.throws(() => placeOriginal(sample(), 'back', ref, insert), PlacementHold)
    for (const formatId of ['postcard_4x6', 'postcard_6x9', 'postcard_6x11'] as const) {
      assert.throws(() => placeOriginal({ ...sample(), formatId }, 'back', ref, background), PlacementHold)
    }
  })

  it('preserves color, fit and opacity and leaves the other background unchanged', () => {
    const draft = sample()
    const back = { color: '#ffffff' }
    draft.backgrounds = { front: { color: '#eeeedd', image: {
      src: pixel, sourceUrl: pixel, fit: 'contain', opacity: 0.4,
    } }, back }
    const { next } = placeOriginal(draft, 'front', ref, background)
    const current = next.backgrounds?.front
    assert.ok(current?.image)
    assert.equal(next.backgrounds?.back, back)
    assert.deepEqual(sourceReference(current.image), ref)
    assert.deepEqual([current.color, current.image.fit, current.image.opacity], ['#eeeedd', 'contain', 0.4])
    assert.doesNotMatch(JSON.stringify(next), /base64|sourceUrl/)
  })
})
