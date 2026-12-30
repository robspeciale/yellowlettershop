import { strict as assert } from 'node:assert'
import { describe, it } from 'mocha'
import { orderPreviewRecipients } from '../../lib/orders/preview-recipients'
import { evaluateOwnedFinishedJob } from '../../lib/orders/validation-job'
import { resolveProofInputs } from '../../lib/orders/proof-inputs'

const address = {
  address_line_1: '100 EXAMPLE RD', address_line_2: 'APT 2', city: 'Sample', state: 'NY',
  zip: '10001', zip_plus_4: '1234',
}
const valid = {
  first_name: 'Test', last_name: 'Reader', is_deliverable: true,
  address_line_1: 'Incorrect address', standardized_address: address,
}
const job = {
  id: 'job', user_id: 'owner', status: 'completed', total_records: 2, deliverable_count: 1,
  validated_records: [{ first_name: 'Rejected', is_deliverable: false }, valid],
  column_mapping: { validationMode: 'live' },
}

describe('Order preview recipients', () => {
  it('matches the checkout proof, skipping rejected rows and using the corrected ZIP+4', () => {
    const counted = evaluateOwnedFinishedJob(job, 'owner')
    if (!counted.ok) throw new Error(counted.error)
    const { recipient } = resolveProofInputs({
      design: { designJson: {} }, fulfillmentRecipients: counted.recipients,
    })
    const found = orderPreviewRecipients(job, 'owner', '')
    assert.deepEqual(found, [{ ...recipient, id: '0' }])
    assert.equal(found?.[0].zipCode, '10001-1234')
    assert.deepEqual(orderPreviewRecipients(job, 'owner', 'rejected'), [])
  })

  it('rejects foreign, missing, partial and unfinished jobs', () => {
    assert.equal(orderPreviewRecipients(job, 'other', ''), null)
    assert.equal(orderPreviewRecipients(null, 'owner', ''), null)
    assert.equal(orderPreviewRecipients({ ...job, total_records: 3 }, 'owner', ''), null)
    assert.equal(orderPreviewRecipients({ ...job, status: 'pending' }, 'owner', ''), null)
  })

  it('limits the response to 25 recipients and searches beyond those 25', () => {
    const rows = Array.from({ length: 27 }, (_, i) => ({ ...valid, first_name: 'Test' + i }))
    const batch = { ...job, total_records: 27, deliverable_count: 27, validated_records: rows }
    assert.equal(orderPreviewRecipients(batch, 'owner', '')?.length, 25)
    assert.deepEqual(orderPreviewRecipients(batch, 'owner', 'test26')?.map(r => r.id), ['26'])
  })
})
