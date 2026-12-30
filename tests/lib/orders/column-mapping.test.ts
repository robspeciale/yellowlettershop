import { describe, it } from 'mocha'
import { strict as assert } from 'assert'
import { missingRequiredMappings, isMappingComplete, REQUIRED_MAPPING_FIELDS } from '../../../lib/orders/column-mapping'
import { generateAutoMappingSuggestions, performSmartAutoMapping } from '../../../components/shared/column-mapping/utils'

describe('Safe automatic mailing columns', () => {
  it('keeps unlabeled, non-English and approximate headings available for manual selection', () => {
    for (const header of ['備考', '姓名', 'Δ', '-', 'A', 'Last purchase date', 'Address notes', 'City2', 'Stage']) {
      assert.deepEqual(generateAutoMappingSuggestions([header], []), {})
    }
    assert.deepEqual(performSmartAutoMapping(['姓名'], [], { first_name: '姓名' }), { first_name: '姓名' })
  })

  it('only suggests unique headings and never fills a missing street with an apartment number', () => {
    for (const headings of [['Address', 'Street'], ['Street', 'Address'], ['Address_1', 'Address Line 1']]) {
      assert.deepEqual(performSmartAutoMapping(headings, [], {}), {})
    }
    assert.deepEqual(performSmartAutoMapping(['Address_Line_2'], [], {}), { address_line_2: 'Address_Line_2' })
    assert.deepEqual(performSmartAutoMapping(['Unit', 'Suite', 'Org', 'Company'], [], {}), {})
    assert.deepEqual(performSmartAutoMapping(['Street', 'Unit'], [], { company: 'Unit' }),
      { company: 'Unit', address_line_1: 'Street' })
  })

  it('preserves explicit choices and maps common spellings independent of column order', () => {
    const labels = ['First Name', 'Last Name', 'Address_2', 'Address', 'Town', 'State', 'ＺＩＰ', 'Organization']
    const expected = { first_name: 'First Name', last_name: 'Last Name', address_line_1: 'Address',
      address_line_2: 'Address_2', city: 'Town', state: 'State', zip_code: 'ＺＩＰ', company: 'Organization' }
    assert.deepEqual(performSmartAutoMapping(labels, [], {}), expected)
    assert.deepEqual(performSmartAutoMapping(labels.reverse(), [], {}), expected)
  })
})

describe('missingRequiredMappings', () => {
  it('reports nothing when every required field is mapped', () => {
    const m = { address: 'col_a', city: 'col_b', state: 'col_c', zipCode: 'col_d' }
    assert.deepEqual(missingRequiredMappings(m), [])
    assert.equal(isMappingComplete(m), true)
  })

  it('lists each unmapped required field', () => {
    const missing = missingRequiredMappings({ address: 'col_a', city: '' })
    assert.deepEqual(missing.sort(), ['city', 'state', 'zipCode'].sort())
    assert.equal(isMappingComplete({ address: 'col_a', city: '' }), false)
  })

  it('treats whitespace-only and missing keys as unmapped', () => {
    assert.deepEqual(missingRequiredMappings({ address: '  ' }).sort(), REQUIRED_MAPPING_FIELDS.slice().sort())
  })

  it('ignores optional fields entirely', () => {
    const m = { address: 'a', city: 'c', state: 's', zipCode: 'z', firstName: '', email: '' }
    assert.deepEqual(missingRequiredMappings(m), [])
  })

  it('handles a null/undefined mapping object', () => {
    assert.deepEqual(missingRequiredMappings(null).sort(), REQUIRED_MAPPING_FIELDS.slice().sort())
    assert.equal(isMappingComplete(undefined), false)
  })
})
