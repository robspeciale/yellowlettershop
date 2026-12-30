import { strict as assert } from 'node:assert'
import { describe, it } from 'mocha'
import { POST } from '../../app/api/campaigns/[campaignId]/execute/route'
import { GET as history, DELETE as cancel } from '../../app/api/campaigns/[campaignId]/executions/route'
import { POST as create, PATCH } from '../../app/api/campaigns/enhanced/route'

describe('Unsupported sends', () => {
  it('rejects creation, changes, execution, unsupported history and cancellation without input', async () => {
    for (const action of [POST, create, PATCH, history, cancel]) {
      const result = action()
      assert.equal(result.status, 503)
      assert.equal(result.headers.get('cache-control'), 'no-store')
      const body = await result.json()
      assert.deepEqual(Object.keys(body), ['error'])
      assert.match(body.error, /No mail was sent/)
      assert.match(body.error, /execution history and cancellation are unavailable/i)
    }
  })
})
