import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { describe, it } from 'mocha'
import { validationSummary, currentValidation, issueReport } from '@/lib/orders/validation-summary'
import { randomUUID } from 'node:crypto'

describe('Private validation result review', () => {
  it('checks the source, owner, expiry, unresolved operations and rejected rows with the real route', function () {
    this.timeout(60000)
    const output = execFileSync(process.execPath, [
      '-r', './tests/setup/register.js', 'tests/orders/validation-review.fixture.ts',
    ], { encoding: 'utf8', windowsHide: true, timeout: 50000, stdio: 'pipe' })
    assert.match(output, /Verified read-only job review/)
  })

  it('rejects partial counts, mode confusion, unneeded data and reordered detail', () => {
    const now = Date.now(), jobId = randomUUID()
    const receipt = {
      jobId, status: 'completed' as const, totalRecords: 3, deliverableRecords: 1, undeliverableRecords: 2,
      validationMode: 'live' as const, validatedAt: new Date(now).toISOString(), reused: false,
    }
    for (const patch of [
      { jobId: '' }, { status: 'partial' }, { validationMode: 'skipped_dev' }, { validationMode: 'test' },
      { totalRecords: 100001, deliverableRecords: 99999 }, { deliverableRecords: -1 }, { totalRecords: 2 },
      { validatedAt: 'yesterday' }, { validatedAt: '2026-02-30T15:00:00Z' }, { extra: 'unsafe' },
    ]) assert.equal(validationSummary.safeParse({ ...receipt, ...patch }).success, false)
    assert.ok(currentValidation(receipt, now))
    assert.ok(!currentValidation(receipt, now + 86_400_000))
    const r = {
      id: randomUUID(), position: 1, is_deliverable: false, address_line_1: '100 Example Road',
      address_line_2: '', city: 'Example', state: 'PA', zip: '12345',
      validation_errors: ['Review the address before mailing.'],
    }
    const next = { ...r, position: 3, id: randomUUID() }
    const accepted = (records: unknown[], orderId = jobId) => issueReport.safeParse({ orderId, receipt, records, page: 1 }).success
    assert.ok(accepted([r, next]))
    assert.ok(!accepted([r, next], randomUUID()))
    for (const rows of [
      [], [r], [r, r], [next, r], [r, { ...next, position: 4 }], [r, { ...next, position: 1 }],
      [r, { ...next, email: 'example@example.invalid' }], [r, { ...next, id: r.id }, { ...next, id: r.id.toUpperCase() }],
      [r, { ...next, validation_errors: ['private'] }], [r, { ...next, is_deliverable: true }],
    ]) assert.equal(accepted(rows), false)
  })
})
