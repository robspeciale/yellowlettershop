import { strict as assert } from 'node:assert'
import { describe, it } from 'mocha'
import { initialDesign } from '../../lib/orders/product-catalog'
import { createDesignerDocument } from '../../components/designer/designer-templates'

describe('Default product', () => {
  const first = { format: 'postcard_6x9', orientation: 'landscape' } as const
  it('never picks an unapproved flyer or candidate postcard', () => {
    assert.equal(initialDesign(undefined, null), null)
    const created = initialDesign(undefined, first)
    assert.equal(created?.formatId, first.format)
    assert.equal(created?.orientation, first.orientation)
    assert.deepEqual(created?.pages, { front: [], back: [] })
  })
  it('refuses incomplete product replies before creating a new canvas', () => {
    for (const product of [{}, { format: 'constructor', orientation: 'portrait' },
      { format: 'postcard_4x6', orientation: 'sideways' }, { format: '', orientation: 'portrait' }]) {
      assert.equal(initialDesign(undefined, product as typeof first), null)
    }
  })
  it('leaves existing designs intact when the catalog changes or closes', () => {
    const prior = createDesignerDocument('real-estate-flyer')
    assert.equal(initialDesign(prior, first), prior)
    assert.equal(initialDesign(prior, null), prior)
    assert.equal(prior.formatId, 'letter_8_5x11')
  })
})
