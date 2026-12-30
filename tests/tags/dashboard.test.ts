import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { describe, it } from 'mocha'
import { tagWithCount } from '@/lib/tags/contract'
import { confirmTag } from '@/lib/tags/client'

describe('Personal tag screens and media', () => {
  for (const [file, label] of [
    ['dashboard', 'resets the private view on interrupted saves, account changes and history navigation'],
    ['media-helper', 'retains earlier labels through the last read and never creates on a failed lookup'],
  ]) {
    it(label, function () {
      this.timeout(65000)
      const result = execFileSync(process.execPath, [
        '-r', './tests/setup/register.js', 'tests/tags/' + file + '.fixture.ts',
      ], { encoding: 'utf8', timeout: 58000, windowsHide: true, stdio: 'pipe' })
      assert.match(result, /Verified tag (dashboard|media helper) locally/)
    })
  }

  it('requires the actual record with every original field, independent of media counts', () => {
    const tag = tagWithCount.parse({
      name: 'Fictional', color: '#abcdef', category: 'custom', visibility: 'private', sort_order: 3,
      is_system: false, created_at: null, description: null, count: 2, countStatus: 'known',
      id: '13380000-0000-4000-8000-000000000001', user_id: '13380000-0000-4000-8000-000000000002',
    })
    assert.ok(confirmTag([tag], tag))
    assert.equal(confirmTag([tag, { ...tag, id: tag.user_id, name: 'FICTIONAL' }], tag), false)
    for (const patch of [{ id: tag.user_id }, { user_id: tag.id }, { name: 'fictional' },
      { category: 'campaign' }, { description: 'Unexpected' }, { sort_order: 4 }, { color: '#ffff00' }]) {
      assert.equal(confirmTag([{ ...tag, ...patch }], tag), false)
    }
  })
})
