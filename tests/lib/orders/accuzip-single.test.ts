import { strict as assert } from 'node:assert'
import { describe, it } from 'mocha'
import { US_STATES } from '../../../data/us-states'
import { BatchInputError, ProviderError, type Transport } from '../../../lib/api/accuzip/direct-mail'
import { checkSingle } from '../../../lib/api/accuzip/point-of-entry'
import { batchConfigured, providerAvailable, validationMode } from '../../../lib/orders/accuzip-mode'

const record = {
  id: 'recipient-private', address_line_1: '12 Test Road', address_line_2: 'Unit 9',
  city: 'Boston', state: 'MA', zip: '02108', first_name: 'Private', email: 'private@example.com',
}
const valid = {
  dadl1: '12 TEST RD UNIT 9', dadl3: '', dctys: 'BOSTON', dstaa: 'MA', zipc: '02108', addon: '0005',
  DPVA: 'Y', DPVV: 'N', DPVF: 'N', DPVX: 'N', DPVfoot_CC: '0', DPVfoot_R7: '0',
}
function reply(patch: Record<string, unknown> = {}): Transport {
  return async (_, init) => {
    const id = JSON.parse(String(init.body)).Address[0].AZSetQuery_iforeignid
    return Response.json({ success: true, Addr_Result: [{ ...valid, foreignid: id, ...patch }] })
  }
}

describe('AccuZIP single address', () => {
  it('offers District of Columbia once in the manual recipient form', () => {
    assert.deepEqual(US_STATES.filter(s => s.value === 'DC'), [{ value: 'DC', label: 'District of Columbia' }])
  })

  it('never enables new singles, even with a separate credential', () => {
    const one = { ACCUZIP_CASS_API_KEY: 'point' }
    const both = { ...one, ACCUZIP_API_KEY: 'batch' }
    assert.equal(validationMode(one), null)
    assert.equal(providerAvailable(1, { ACCUZIP_API_KEY: 'batch' }), false)
    assert.equal(providerAvailable(1, { ...both, ACCUZIP_CASS_API_KEY: ' batch ' }), false)
    assert.equal(providerAvailable(1, one), false)
    assert.equal(providerAvailable(2, one), false)
    for (const size of [1, 2]) {
      assert.equal(batchConfigured(size, both), size >= 2)
      assert.equal(batchConfigured(size, { ...both, ACCUZIP_CACHE_ONLY: 'true' }), false)
      assert.equal(providerAvailable(size, both), false)
      assert.equal(providerAvailable(size, { ...both, ACCUZIP_CACHE_ONLY: 'false' }), false)
      assert.equal(providerAvailable(size, { ...both, ACCUZIP_CACHE_ONLY: 'true' }), false)
    }
  })
  it('posts one address and an opaque reference, with no names, emails, or database IDs', async () => {
    let calls = 0
    const result = await checkSingle(record, 'mock', async (url, init) => {
      calls++
      assert.equal(url, 'https://api.cassonline.com/servoy-service/rest_ws/ws_address/ws_validate')
      assert.equal(init.method, 'POST')
      assert.equal(init.redirect, 'error')
      assert.doesNotMatch(String(init.body), /private/i)
      const body = JSON.parse(String(init.body))
      assert.equal(body.API_KEY, 'mock')
      assert.equal(body.Address.length, 1)
      assert.equal(body.Address[0].AZSetQuery_iadl3, 'Unit 9')
      assert.equal(body.Address[0].AZSetQuery_izipc, '02108')
      return reply()(url, init)
    })
    assert.equal(calls, 1)
    assert.equal(result.valid, true)
    assert.equal(result.standardized?.line1, valid.dadl1)
    assert.equal(result.standardized?.plus4, '0005')
  })
  it('excludes unconfirmed delivery, missing or discarded units, false positives and vacancy', async () => {
    for (const patch of [{ DPVA: 'D' }, { DPVA: 'S' }, { DPVA: 'N' }, { DPVV: 'Y' },
      { DPVF: 'Y' }, { DPVF: '' }, { DPVX: 'Y' }, { DPVX: 'B' }, { DPVfoot_CC: '1' },
      { DPVfoot_R7: '1' }, { dadl1: '12 TEST RD' }, { dadl1: '12 TEST RD', dadl3: 'UNIT 10' }]) {
      assert.equal((await checkSingle(record, 'mock', reply(patch))).valid, false)
    }
  })
  it('rejects malformed, unrelated or unavailable replies and never retries', async () => {
    for (const send of [reply({ foreignid: 'other' }), reply({ DPVA: undefined }), reply({ addon: '' }),
      async () => Response.json({ success: false }), async () => Response.json({ success: true, Addr_Result: [valid, valid] }),
      async () => new Response('test', { status: 429 }), async () => new Response('<html>'),
      async () => { throw Error('private') }]) {
      let calls = 0
      await assert.rejects(checkSingle(record, 'mock', async (...args) => { calls++; return send(...args) }), ProviderError)
      assert.equal(calls, 1)
    }
  })
  it('blocks bad input and missing credentials before transmission', async () => {
    let calls = 0
    const send = async () => { calls++; return Response.json({}) }
    await assert.rejects(checkSingle(record, '', send), ProviderError)
    for (const patch of [{ address_line_1: '' }, { state: 'Boston' }, { zip: '123' }, { city: 'New\nYork' }]) {
      await assert.rejects(checkSingle({ ...record, ...patch }, 'mock', send), BatchInputError)
    }
    assert.equal(calls, 0)
  })
})
