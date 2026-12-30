import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { describe, it } from 'mocha'
import { directoryFilters, directoryResult, matchesDirectory } from '@/lib/admin/directory-contract'
import { alice, stamp } from './history-example'

describe('Staff user directory', () => {
  for (const [label, file] of [
    ['restricts profile fields, filters and exact pages for both staff roles', 'directory.fixture'],
    ['clears profiles and input on stale replies, denied access, logout and navigation', 'directory-screen.fixture'],
  ]) {
    it(label, function () {
      this.timeout(65000)
      const output = execFileSync(process.execPath, ['-r', './tests/setup/register.js', 'tests/lib/admin/' + file + '.ts'],
        { encoding: 'utf8', stdio: 'pipe', windowsHide: true, timeout: 58000 })
      assert.match(output, /Verified directory/)
    })
  }
  it('keeps literal name punctuation and rejects unsupported searches and invalid page limits', () => {
    const values = directoryFilters.parse({
      search: "  Zoë O’Neil-Smith, Jr. (Lee)  ", role: 'super_admin', status: 'banned', page: '2', limit: '100',
    })
    assert.deepEqual(values, {
      search: "Zoë O’Neil-Smith, Jr. (Lee)", role: 'super_admin', status: 'banned', page: 2, limit: 100,
    })
    for (const bad of [{ search: 'a@b.test' }, { search: 'one two three four five six seven eight nine' },
      { search: ' ' }, { page: '1x' }, { page: '0001' }, { limit: '101' }, { limit: '1.5' }, { sortBy: 'settings' }]) {
      assert.equal(directoryFilters.safeParse(bad).success, false)
    }
  })
  it('rejects contradictory filtered pages, repeated users and unrequested profile details', () => {
    const profile = {
      user_id: alice, full_name: null, first_name: 'Jo', last_name: 'Baker',
      role: 'user', account_status: null, created_at: stamp,
    }
    const page = { page: 1, limit: 25, total: 1, users: [profile] }
    const result = directoryResult.parse(page)
    assert.ok(matchesDirectory(result, { search: 'JO baker' }))
    for (const change of [{ search: 'Jo Smith' }, { status: 'active' }, { role: 'admin' }, { page: '2' }, { limit: '1' }]) {
      assert.equal(matchesDirectory(result, directoryFilters.parse(change)), false)
    }
    for (const bad of [{ total: null }, { total: 0 }, { total: 2 }, { total: 2, users: [profile, profile] },
      { users: [{ ...profile, stripe_customer_id: 'private' }] }, { users: [{ ...profile, created_at: 'invalid' }] }]) {
      assert.equal(directoryResult.safeParse({ ...page, ...bad }).success, false)
    }
  })
})
