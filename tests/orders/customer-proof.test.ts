import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { customerProof } from '@/lib/orders/customer-proof'

describe('Customer order PDF access', () => {
  const id = randomUUID()
  const owner = randomUUID()
  const root = owner + '/proofs/order-' + id
  const hash = 'a'.repeat(64)
  const current = root + '-' + hash + '.pdf'
  const legacy = root + '.pdf'
  const url = '/api/orders/' + id + '/proof'

  it('keeps old references readable without passing their original links to a customer', () => {
    for (const value of [legacy, [legacy], { pdf: legacy }, { front: legacy },
      { url: 'https://storage.invalid/storage/v1/object/public/design-previews/' + legacy },
      'https://storage.invalid/storage/v1/object/sign/design-previews/' + legacy + '?token=fictional']) {
      assert.deepEqual(customerProof(owner, id, value, null), { path: legacy, url, revision: undefined })
    }
    assert.deepEqual(customerProof(owner, id, [current], hash), {
      path: current, url: url + '?revision=' + hash, revision: hash,
    })
  })

  it('rejects a path for a different owner, order, revision, preview or list', () => {
    for (const path of [current.replace(owner, randomUUID()), current.replace(id, randomUUID()),
      current.replace(hash, 'b'.repeat(64)), current.replace('.pdf', '.csv'), owner + '/proofs/' + id + '.pdf',
      owner + '/../' + current, 'https://foreign.invalid/' + current, legacy, null]) {
      assert.equal(customerProof(owner, id, path, hash), null)
    }
    for (const revision of [undefined, null, false, '', 'wrong', [hash]]) {
      assert.equal(customerProof(owner, id, current, revision), null)
    }
    assert.equal(customerProof(owner, id, legacy, 'bad'), null)
    assert.equal(customerProof('', id, current, hash), null)
  })

  it('rechecks every request and returns only the matching file, without redirects or caching', function () {
    this.timeout(60000)
    const result = execFileSync(process.execPath, [
      '-r', './tests/setup/register.js', 'tests/orders/customer-proof.fixture.ts',
    ], { encoding: 'utf8', timeout: 55000, windowsHide: true, stdio: 'pipe' })
    assert.match(result, /Owner-only proof reads passed/)
  })
})
