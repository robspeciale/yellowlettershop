import assert from 'node:assert/strict'
import { generateImportPreview, type PreviewOptions } from '../../../lib/validation/import-preview'

const fields = ['firstName', 'lastName', 'email', 'phone', 'address', 'city', 'state', 'zipCode']
const mapping = Object.fromEntries(fields.map(field => [field, field]))
const complete = ['Ava', 'Lee', 'ava@local.invalid', '2125550123', '10 Main St', 'Albany', 'NY', '12207']

function preview(records: string[][], options: PreviewOptions = {}) {
  return generateImportPreview(fields, records, mapping, options)
}

describe('import preview module boundaries', () => {
  it('preserves complete record mapping, scores, summary, and recommendations', async () => {
    const result = await preview([complete])
    assert.deepEqual(result.summary, {
      totalRecords: 1, validRecords: 1, errorRecords: 0, warningRecords: 0,
      duplicateRecords: 0, qualityScore: 100,
      breakdown: { hasName: 1, hasEmail: 1, hasPhone: 1, hasAddress: 1, emailValid: 1, addressValid: 1 },
    })
    assert.deepEqual(result.records, [{
      rowNumber: 2, data: Object.fromEntries(fields.map((field, index) => [field, complete[index]])),
      status: 'valid', issues: [], completenessScore: 100,
    }])
    assert.equal(result.canProceed, true)
    assert.equal(result.estimatedTime, 5)
    assert.deepEqual(result.issues, [])
    assert.deepEqual(result.recommendations, ['Data looks good! Ready to proceed with import'])
  })

  it('keeps empty and unmapped rows out of the preview', async () => {
    const result = await generateImportPreview(['Ignored', 'Name'], [['unused', ''], ['', 'Ava']], { Name: 'firstName' })
    assert.equal(result.summary.totalRecords, 1)
    assert.equal(result.records[0].rowNumber, 2)
    assert.deepEqual(result.records[0].data, { firstName: 'Ava' })
    const empty = await preview([])
    assert.equal(empty.summary.qualityScore, 0)
    assert.equal(empty.canProceed, false)
    assert.equal(empty.estimatedTime, 5)
    assert.deepEqual(empty.records, [])
  })

  it('reports each missing required field without changing its error text', async () => {
    const result = await preview([['', '', '']], { requireEmail: true, requirePhone: true, requireAddress: true })
    assert.equal(result.summary.totalRecords, 0)
    const missing = await preview([['Ava']], { requireEmail: true, requirePhone: true, requireAddress: true })
    assert.equal(missing.summary.errorRecords, 1)
    assert.deepEqual(missing.records[0].issues.map(issue => issue.message), [
      'Email is required but missing', 'Phone is required but missing',
      'Complete address is required but missing',
    ])
    assert.equal(missing.canProceed, false)
    assert.ok(missing.issues.some(issue => issue.type === 'critical'))
  })

  it('preserves field validation errors and warnings', async () => {
    const invalid = [...complete]
    invalid[0] = ''
    invalid[1] = ''
    invalid[2] = 'invalid-email'
    invalid[3] = '123'
    invalid[4] = '10'
    invalid[6] = 'ZZ'
    invalid[7] = '1234'
    const result = await preview([invalid])
    assert.equal(result.records[0].status, 'error')
    assert.deepEqual(result.records[0].issues.map(issue => issue.field), [
      'name', 'email', 'phone', 'zipCode', 'state', 'address',
    ])
    assert.equal(result.summary.breakdown.addressValid, 0)
    assert.equal(result.summary.breakdown.emailValid, 0)
  })

  it('retains warning-only status and valid address counts', async () => {
    const warning = [...complete]
    warning[2] = 'test..mail@local.test'
    warning[3] = '2222222222'
    warning[6] = 'ZZ'
    const result = await preview([warning])
    assert.equal(result.summary.warningRecords, 1)
    assert.equal(result.summary.errorRecords, 0)
    assert.equal(result.records[0].status, 'warning')
    assert.equal(result.summary.breakdown.addressValid, 1)
    assert.equal(result.summary.breakdown.emailValid, 0)
    assert.equal(result.canProceed, true)
  })

  it('preserves validation-detail and duplicate-check option behavior', async () => {
    const invalid = [...complete]
    invalid[2] = 'bad-email'
    const result = await preview([invalid], { includeValidationDetails: false })
    assert.equal(result.records[0].status, 'valid')
    assert.equal(result.summary.qualityScore, 90)
    assert.equal(result.summary.breakdown.emailValid, 0)
    assert.equal(result.summary.breakdown.addressValid, 0)
    // Duplicate detection is not implemented by this legacy preview.
    assert.deepEqual(await preview([complete, complete], { checkDuplicates: false }),
      await preview([complete, complete], { checkDuplicates: true }))
  })

  it('preserves sample limits, total counts, and processing-time bounds', async () => {
    const limited = await preview([complete, complete], { maxPreviewRecords: 1 })
    assert.equal(limited.summary.totalRecords, 2)
    assert.equal(limited.summary.validRecords, 1)
    assert.equal(limited.summary.qualityScore, 55)
    assert.equal(limited.records.length, 1)
    const large = await preview(Array.from({ length: 30_000 }, () => complete), { maxPreviewRecords: 0 })
    assert.equal(large.records.length, 0)
    assert.equal(large.estimatedTime, 300)
    assert.ok(large.recommendations.some(message => message.startsWith('Large import detected')))
  })
})
