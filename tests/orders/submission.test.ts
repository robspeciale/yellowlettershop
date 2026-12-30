import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { readDraft, submitWithRecovery } from '../../lib/orders/submission'

describe('Browser submission recovery', () => {
  const draft = randomUUID()
  const order = randomUUID()
  const state = { orderId: draft, isDraft: false }

  it('requires an unambiguous response for the requested draft and a valid save date', async () => {
    const updatedAt = new Date().toISOString()
    const valid = { orderState: { orderId: draft, step: 1 }, updatedAt }
    let reads = 0
    const read = (body: unknown, status = 200, id: string = draft) => readDraft(id, async path => {
      reads++
      assert.equal(path, '/api/orders/drafts/' + draft)
      return Response.json(body, { status })
    })
    await assert.rejects(read(valid, 200, 'not-a-draft'))
    assert.equal(reads, 0)
    assert.deepEqual(await read(valid), valid)
    for (const body of [
      null, { ...valid, updatedAt: 'today' }, { ...valid, orderState: { orderId: order } },
      { ...valid, orderState: [] }, { ...valid, submittedOrderId: order },
      { submittedOrderId: order, error: 'conflicting' },
    ]) await assert.rejects(read(body))
    await assert.rejects(read({ submittedOrderId: order }, 202))
  })

  it('uses the returned order without another request', async () => {
    const id = await submitWithRecovery(state, async (url, init) => {
      assert.equal(url, '/api/orders/submit')
      assert.equal(init?.method, 'POST')
      assert.deepEqual(JSON.parse(String(init?.body)), { orderState: state })
      return Response.json({ orderId: order })
    })
    assert.equal(id, order)
  })

  for (const failure of ['lost reply', 'broken JSON', 'duplicate', 'server error']) {
    it('reads the original draft once after ' + failure, async () => {
      const calls: string[] = []
      const id = await submitWithRecovery(state, async (url, init) => {
        calls.push((init?.method ?? 'GET') + ' ' + url)
        if (calls.length === 1) {
          if (failure === 'lost reply') throw new Error('Offline')
          if (failure === 'broken JSON') return new Response('{')
          return Response.json({ error: 'Unconfirmed' }, { status: failure === 'duplicate' ? 409 : 500 })
        }
        assert.equal(init?.cache, 'no-store')
        return Response.json({ submittedOrderId: order })
      })
      assert.equal(id, order)
      assert.deepEqual(calls, ['POST /api/orders/submit', 'GET /api/orders/drafts/' + draft])
    })
  }

  it('never treats a draft, malformed reference or inaccessible response as a confirmed order', async () => {
    for (const response of [
      Response.json({ orderState: { orderId: order }, updatedAt: new Date().toISOString() }),
      Response.json({ submittedOrderId: '../other' }),
      Response.json({ submittedOrderId: order }, { status: 403 }),
      Response.json({ error: 'Unknown' }, { status: 409 }),
      null,
    ]) {
      let posts = 0
      await assert.rejects(submitWithRecovery(state, async (_, init) => {
        if (init?.method === 'POST') {
          posts++
          throw new Error('Lost reply')
        }
        if (!response) throw new Error('Offline')
        return response
      }), /check your orders/i)
      assert.equal(posts, 1)
    }
  })
})
