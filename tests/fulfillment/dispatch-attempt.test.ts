import { describe, it } from 'mocha'
import { strict as assert } from 'assert'
import {
  completeDispatchAttempt, sendDispatchEmail, type DispatchOutcome,
} from '../../lib/fulfillment/dispatch-attempt'
import {
  applyDispatchTransition, canDispatch, canReconcileDispatch, buildRecipientCsv, isOrderProof,
} from '../../lib/fulfillment/dispatch-core'
import { fulfillmentRecipients } from '../../lib/fulfillment/dispatch-snapshot'
import { resolveProofInputs } from '../../lib/orders/proof-inputs'

describe('vendor dispatch attempts', () => {
  it('records an email failure and rejects instead of reporting success', async () => {
    const recorded: DispatchOutcome[] = []
    await assert.rejects(completeDispatchAttempt(
      () => sendDispatchEmail('print@example.test', async () => false),
      async (value) => { recorded.push(value) }
    ), /email failed/)
    assert.deepEqual(recorded.map((row) => row.status), ['failed'])
  })

  it('does not send without a vendor email', async () => {
    const outcome = await sendDispatchEmail(null, async () => assert.fail('unexpected send'))
    assert.equal(outcome.status, 'failed')
  })

  it('records success only after the provider confirms the send', async () => {
    const events: string[] = []
    await completeDispatchAttempt(
      () => sendDispatchEmail('print@example.test', async () => {
        events.push('provider')
        return true
      }),
      async (outcome) => { events.push(outcome.status) }
    )
    assert.deepEqual(events, ['provider', 'sent'])
  })

  it('never records a second outcome or retries after a write failure', async () => {
    let sends = 0
    const recorded: string[] = []
    await assert.rejects(completeDispatchAttempt(
      async () => { sends++; return { status: 'sent', error: null } },
      async (outcome) => { recorded.push(outcome.status); throw new Error('write failed') }
    ), /write failed/)
    assert.equal(sends, 1)
    assert.deepEqual(recorded, ['sent'])
  })

  it('requires a stale reservation and manual review for reconciliation', () => {
    const start = '2026-01-01T12:00:00Z'
    const end = Date.parse(start) + 15 * 60_000
    assert.equal(canReconcileDispatch(start, end - 1), false)
    assert.equal(canReconcileDispatch(start, end), true)
    assert.equal(canReconcileDispatch('invalid', end), false)
    for (const status of ['accepted', 'failed'] as const) {
      assert.equal(applyDispatchTransition('sending', status).ok, false)
      assert.equal(applyDispatchTransition('sending', status, true).ok, true)
    }
    assert.equal(applyDispatchTransition('sending', 'shipped', true).ok, false)
  })

  it('will only send the final PDF for this order and customer', () => {
    const path = 'alice/proofs/order-123.pdf'
    assert.equal(isOrderProof(path, 'alice', '123'), true)
    assert.equal(isOrderProof('https://example.test/storage/v1/object/public/design-previews/' + path, 'alice', '123'), true)
    assert.equal(isOrderProof(path, 'bob', '123'), false)
    assert.equal(isOrderProof(path, 'alice', '456'), false)
    assert.equal(isOrderProof('alice/proofs/preview.pdf', 'alice', '123'), false)
    assert.equal(isOrderProof('dispatch/123/recipients.csv', 'alice', '123'), false)
    assert.equal(isOrderProof(null, 'alice', '123'), false)
  })

  it('never sends a single personalized sample as the artwork for a batch', () => {
    const check = (field: string, count: number, auto: boolean) => canDispatch({
      id: '1', status: 'processing', payment_status: 'captured', mail_class: 'full_service', record_count: count,
      metadata: { order_state: { designAndContent: { design: { designJson: {
        pages: { front: [], back: [{ type: 'text', content: field }] },
      } } } } },
    }, auto)
    for (const auto of [true, false]) {
      assert.equal(check('Hi {{ first_name }}', 2, auto).ok, false)
      assert.equal(check('{{mailing_address}}', 2, auto).ok, false)
      assert.equal(check('{{first_name}}', 1, auto).ok, true)
      assert.equal(check('From {{sender_first}}', 2, auto).ok, true)
      assert.equal(check('Hello!', 2, auto).ok, true)
    }
  })

  it('requires full service for automatic dispatch and refuses skipped validation', () => {
    const order = { id: '1', status: 'processing', payment_status: 'captured', mail_class: 'full_service' }
    assert.equal(canDispatch({ ...order, mail_class: 'print_only' }, true).ok, false)
    const state = (validationMode: string) => ({
      order_state: { fulfillmentRecipients: [{}], accuzipValidation: { validationMode } },
    })
    assert.equal(canDispatch({ ...order, metadata: state('live') }, true).ok, true)
    for (const mode of ['skipped_dev', 'unknown']) {
      assert.equal(canDispatch({ ...order, metadata: state(mode) }, false).ok, false)
    }
  })
})

describe('proof and vendor recipient snapshots', () => {
  const state = {
    design: { designJson: { formatId: 'postcard_6x9' } },
    dataAndMapping: { listData: { selectedListId: 'old', manualRecords: [{ first_name: 'Wrong' }] } },
    fulfillmentRecipients: [
      { first_name: 'Ada', last_name: 'Test', address_line_1: '1 Main St', zip_code: '02110' },
      { first_name: 'Grace', last_name: 'Test', address_line_1: '2 Main St', zip_code: '02110' },
    ],
  }

  it('personalizes the proof and prints exactly the saved rows in order', () => {
    const result = resolveProofInputs(state)
    assert.equal(result.recipient.firstName, 'Ada')
    assert.equal(result.recipient.addressLine1, '1 Main St')
    assert.equal(result.recipient.zipCode, '02110')
    const csv = buildRecipientCsv(fulfillmentRecipients(state)!)
    assert.equal(csv.trim().split('\n').length, 3)
    assert.match(csv, /1,Ada,Test,1 Main St/)
    assert.match(csv, /2,Grace,Test,2 Main St/)
    assert.doesNotMatch(csv, /Wrong/)
  })

  it('permits fallback only on legacy rows without the snapshot field', () => {
    assert.equal(fulfillmentRecipients({}), null)
    for (const value of [undefined, null, [], [null], ['name']]) {
      assert.throws(() => resolveProofInputs({ ...state, fulfillmentRecipients: value }), /snapshot/)
    }
  })
})
