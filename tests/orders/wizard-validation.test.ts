import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { describe, it } from 'mocha'
import { isStepRequired, type OrderState } from '@/types/orders'
import { canApprove, draftPayload, hasMappedRecipients, hasValidation, updateWizard } from '@/lib/orders/wizard-state'
import { resultForDraft, sameCheck, validationInput, pendingReceipt, wizardReceipt } from '@/lib/orders/wizard-validation'
import { extractValidationJobId } from '@/lib/orders/validation-job'
import { validationLifetime } from '@/lib/orders/validation-summary'

const clock = Date.now()
const fields = ['first_name', 'last_name', 'address_line_1', 'address_line_2', 'city', 'state', 'zip_code']
const receipt = {
  jobId: randomUUID(), status: 'completed' as const, validationMode: 'live' as const, validatedAt: new Date(clock).toISOString(),
  totalRecords: 2, deliverableRecords: 1, undeliverableRecords: 1, reused: false,
}
const list = { useMailingData: true, selectedListId: randomUUID(), totalRecords: 2 }
const mapping = {
  sourceColumns: fields, requiredFields: fields, previewData: [], optionalFields: [], isComplete: true,
  mappedFields: Object.fromEntries(fields.map(name => [name, name])), recordCount: 2,
}
function order(): OrderState {
  return {
    isDraft: true, step: 3, entryPoint: 'dashboard_create_new', totalSteps: 6, currentStepValid: false,
    validationErrors: {}, createdAt: new Date(clock), updatedAt: new Date(clock),
    listData: { ...list }, columnMapping: { ...mapping },
    addressValidation: resultForDraft(receipt), accuzipValidation: resultForDraft(receipt),
    validationJobId: receipt.jobId,
  }
}

describe('Wizard recipient check', () => {
  it('accepts one consistent receipt before the exact expiry, including a JSON draft', () => {
    assert.ok(sameCheck(receipt, { ...receipt, reused: true }))
    for (const draft of [order(), JSON.parse(JSON.stringify(order())) as OrderState]) {
      assert.deepEqual(wizardReceipt(draft, clock), receipt)
      assert.ok(hasValidation(draft, clock + validationLifetime - 1))
      assert.ok(!hasValidation(draft, clock + validationLifetime))
      assert.ok(!hasValidation(draft, clock - 1))
      assert.ok(hasValidation({ ...draft, addressValidation: undefined }, clock))
      assert.ok(hasValidation({ ...draft, accuzipValidation: undefined }, clock))
    }
  })

  it('rejects contradictory, invalid and obsolete references without skipping validation', () => {
    const state = order()
    for (const patch of [
      { jobId: randomUUID() }, { orderId: randomUUID() }, { orderId: 'bad' },
      { validationMode: 'skipped_dev' }, { validationMode: undefined },
      { validatedAt: new Date(NaN) }, { validatedAt: new Date(clock - 1) },
      { totalRecords: 1 }, { deliverableRecords: -1 }, { deliverableRecords: 2, undeliverableRecords: 0 },
    ]) {
      const draft = { ...state, addressValidation: { ...state.addressValidation!, ...patch } } as OrderState
      assert.equal(wizardReceipt(draft, clock), null)
      assert.equal(draftPayload(draft).step, 2)
    }
    for (const validationJobId of ['', randomUUID()]) {
      assert.ok(!hasValidation({ ...state, validationJobId }, clock))
    }
    const skipped = { ...state, listData: { ...list, useMailingData: false } }
    assert.ok(isStepRequired('address_validation', skipped))
    assert.ok(!hasValidation(skipped, clock))
    assert.equal(validationInput(skipped), null)
    assert.equal(draftPayload(skipped).step, 1)
  })

  it('keeps a job on hold at the server even if a legacy completed reference survived', () => {
    const active = { ...order() }
    assert.equal(extractValidationJobId(active), receipt.jobId)
    for (const validationReview of [active.addressValidation, { jobId: randomUUID() }, {}, null]) {
      const draft = JSON.parse(JSON.stringify({ ...active, validationReview }))
      assert.equal(extractValidationJobId(draft), null)
      assert.equal(wizardReceipt(draft, clock), null)
    }
  })

  it('requires a single supported source and reconciles the list, mapping and delivered counts', () => {
    const state = order()
    const manualRecords = ['A', 'B'].map(unit => ({
      first_name: 'Fictional', last_name: 'Person', address_line_1: '1 Paper Ave', address_line_2: 'Apt ' + unit,
      city: 'Example', state: 'MA', zip_code: '01234',
    }))
    const manual = { useMailingData: true, manualRecords }
    assert.ok(hasValidation({ ...state, listData: manual }, clock))
    assert.deepEqual(validationInput({ ...state, listData: manual })?.listData, { source: 'list_builder', records: manualRecords })
    assert.deepEqual(validationInput(state)?.listData, { source: 'saved_list', mailingListId: list.selectedListId, expectedCount: 2 })
    for (const listData of [
      { ...list, manualRecords }, { ...list, selectedListId: 'old' }, { ...list, selectedRecords: ['a'] },
      { ...list, dataSource: 'melissa_data' as const }, { ...list, uploadedFile: {} as File },
    ]) {
      assert.equal(validationInput({ ...state, listData }), null)
      assert.ok(!hasValidation({ ...state, listData }, clock))
    }
    for (const listData of [{ ...list, totalRecords: 1 }, { ...manual, manualRecords: manualRecords.slice(0, 1) }]) {
      assert.ok(!hasValidation({ ...state, listData }, clock))
    }
    assert.ok(!hasValidation({ ...state, columnMapping: { ...mapping, recordCount: 1 } }, clock))
    assert.ok(!hasMappedRecipients({ ...state, listData: { ...list, manualRecords } }))
    const changed = updateWizard(state, { listData: { ...list, selectedListId: randomUUID() } })
    assert.equal(changed.validationJobId, undefined)
    assert.equal(changed.addressValidation, undefined)
    assert.equal(changed.accuzipValidation, undefined)
    assert.equal(draftPayload(changed).step, 2)
    assert.ok(!canApprove(changed))
  })

  it('keeps a pending review out of approval and discards it when the original input changes', () => {
    const state = order()
    const job = resultForDraft(receipt)
    const held = updateWizard(state, { validationReview: job })
    const saved = JSON.parse(JSON.stringify(draftPayload(held))) as OrderState
    assert.equal(saved.step, 2)
    assert.deepEqual(pendingReceipt(saved, clock), receipt)
    assert.equal(pendingReceipt(saved, clock + validationLifetime), null)
    assert.ok(!hasValidation(saved, clock))
    assert.equal(wizardReceipt({ ...state, validationReview: job }, clock), null)
    assert.equal(pendingReceipt({ ...state, validationReview: job }, clock), null)
    assert.ok(!canApprove({ ...state, validationReview: job }, clock))
    for (const patch of [{ listData: list }, { columnMapping: mapping }, { addressValidation: job }]) {
      assert.equal(updateWizard(saved, patch).validationReview, undefined)
    }
    assert.ok(hasValidation(updateWizard(saved, { addressValidation: job }), clock))
  })

  it('preserves issue review without enabling progress when all rows were rejected', () => {
    const job = resultForDraft({ ...receipt, deliverableRecords: 0, undeliverableRecords: 2 })
    const draft = updateWizard(order(), { addressValidation: job })
    assert.equal(wizardReceipt(draft, clock)?.undeliverableRecords, 2)
    assert.ok(!hasValidation(draft, clock))
    assert.equal(draftPayload(draft).step, 2)
  })

  it('exercises the real validation step, owner session, retry and restore with fictional responses', function () {
    this.timeout(60000)
    const output = execFileSync(process.execPath, [
      '-r', './tests/setup/register.js', 'tests/orders/wizard-validation.fixture.tsx',
    ], { windowsHide: true, timeout: 50000, encoding: 'utf8', stdio: 'pipe' })
    assert.match(output, /Verified private wizard results, interrupted reads, expiry and account changes/)
  })
})
