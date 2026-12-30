import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { describe, it } from 'mocha'
import { getURLFromRedirectError } from 'next/dist/client/components/redirect'
import { isRedirectError } from 'next/dist/client/components/redirect-error'
import OrderSuccessPage from '@/app/orders/[orderId]/success/page'

async function expectRedirect(orderId: string, destination: string) {
  await assert.rejects(async () => OrderSuccessPage({ params: Promise.resolve({ orderId }) }),
    (error: unknown) => isRedirectError(error) && getURLFromRedirectError(error) === destination,
    'Only the signed-in order history can confirm an order')
}

describe('Legacy order success links', () => {
  it('sends valid IDs to the regular owner-checked order page', async () => {
    const id = randomUUID()
    for (const orderId of [id, id.toUpperCase()]) await expectRedirect(orderId, '/orders/' + id)
  })

  it('sends invalid IDs to the order list without claiming a successful purchase', async () => {
    for (const orderId of ['', 'new', 'unconfirmed', '../admin', randomUUID() + '?status=shipped']) {
      await expectRedirect(orderId, '/dashboard/orders')
    }
  })
})
