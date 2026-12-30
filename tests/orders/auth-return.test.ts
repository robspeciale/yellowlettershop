import { strict as assert } from 'node:assert'
import { authDestination, sessionRedirect } from '@/lib/auth/order-return'

describe('Order links after sign-in', () => {
  it('keeps deep links, status and order drafts on session restoration', () => {
    for (const path of ['/design/customize', '/orders/new', '/mailing-services/build-lists', '/dashboard/orders']) {
      assert.equal(sessionRedirect('SIGNED_IN', path), null)
      assert.equal(sessionRedirect('INITIAL_SESSION', path), null)
    }
    assert.equal(sessionRedirect('SIGNED_OUT', '/dashboard/orders'), '/')
  })
  it('preserves the requested local draft on explicit login', () => {
    const link = '/design/customize?draftId=example'
    assert.equal(authDestination(link), link)
    for (const input of [null, '//example.test', 'https://example.test', '/\\example.test']) {
      assert.equal(authDestination(input), undefined)
    }
  })
})
