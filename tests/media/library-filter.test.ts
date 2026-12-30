import { strict as assert } from 'node:assert'
import { describe, it } from 'mocha'
import { byteCount, fileLabels, initialFilter, matchingFiles } from '@/lib/assets/library-filter'
import { applyChange, confirmsEdit, fileName, libraryPage } from '@/lib/assets/library-contract'
import { alice, serial } from '../tags/examples'
import { file } from './library-examples'

describe('Personal file selection', () => {
  const first = file(1, alice, { tags: ['Print', 'Blue, Green', ' PRINT '], filename: 'Café 12.pdf' })
  const second = file(2, alice, { tags: ['blue, green'], filename: 'Café 2.pdf' })
  const third = file(3, alice, { tags: null, file_type: 'image', created_at: '2026-11-05T04:03:02Z' })
  const rows = [second, third, first]

  it('selects whole labels, preserving commas, spaces and normalized Unicode', () => {
    assert.deepEqual(fileLabels(rows), [['blue, green', 'blue, green'], ['print', 'Print']])
    assert.deepEqual(matchingFiles(rows, { ...initialFilter, tags: ['PRINT', 'blue, green'] }), [first])
    assert.deepEqual(matchingFiles(rows, { ...initialFilter, tags: ['Blue'] }), [])
    assert.deepEqual(matchingFiles(rows, { ...initialFilter, search: 'CAFE\u0301 ' }), [first, second])
    assert.deepEqual(matchingFiles(rows, { ...initialFilter, search: 'print', type: 'image' }), [])
    assert.deepEqual(matchingFiles(rows, { ...initialFilter, search: 'print' }), [first])
  })

  it('keeps page order stable with ties and leaves source files intact', () => {
    assert.deepEqual(matchingFiles(rows, initialFilter), [third, first, second])
    assert.deepEqual(matchingFiles(rows.slice().reverse(), initialFilter), [third, first, second])
    assert.deepEqual(matchingFiles(rows, { ...initialFilter, sort: 'oldest' }), [first, second, third])
    assert.deepEqual(matchingFiles(rows, { ...initialFilter, sort: 'largest' }), [third, second, first])
    assert.deepEqual(matchingFiles(rows, { ...initialFilter, sort: 'name' }), [second, first, third])
    assert.deepEqual(rows, [second, third, first])
  })

  it('requires a newer receipt, including two writes in the same millisecond', () => {
    const change = { kind: 'rename', name: 'New copy.pdf' } as const
    const saved = { ...first, filename: change.name }
    const receipt = (updated_at: string) => confirmsEdit({ ...saved, updated_at }, { expected: first, change })
    assert.equal(receipt('2026-11-02T14:00:00.000002Z'), true)
    assert.equal(receipt('2026-11-02T13:00:00.000001-01:00'), false)
    assert.equal(receipt('2026-11-02T14:00:00Z'), false)
  })

  it('rejects wrong counts, private fields, duplicate files, imprecise sizes and unsafe display names', () => {
    for (const files of [[first, first], [second, first], [{ ...first, metadata: {} }, second]]) {
      assert.equal(libraryPage.safeParse({ count: 2, files }).success, false)
    }
    assert.equal(libraryPage.safeParse({ count: 1, files: [] }).success, false)
    assert.equal(byteCount([first, second]), '51 bytes')
    assert.equal(byteCount([first, { ...second, file_size: Number.MAX_SAFE_INTEGER }]), 'Size unavailable')
    for (const bad of ['.', '..', 'CON.pdf', 'Review/Sheet.pdf', 'Review\\file.pdf', 'local\u0001.pdf']) {
      assert.equal(fileName.safeParse(bad).success, false)
    }
    assert.throws(() => applyChange(first, { kind: 'rename', name: 'Review.jpeg' }))
    const remove = { kind: 'remove', name: 'PRINT', id: serial(7) } as const
    assert.deepEqual(applyChange(first, remove).tags, ['Blue, Green'])
    assert.equal(applyChange(first, { ...remove, kind: 'add' }), first)
    assert.equal(applyChange(third, remove), third)
  })
})
