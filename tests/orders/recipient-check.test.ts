import { strict as assert } from 'node:assert'
import { describe, it } from 'mocha'
import type { SupabaseClient } from '@supabase/supabase-js'
import { recipientIssue, recipientSetIssue, sameSources } from '../../lib/orders/recipient-check'
import { evaluateOwnedFinishedJob } from '../../lib/orders/validation-job'

const now = Date.parse('2026-12-14T12:00:00Z')
const id = '12345678-1234-4234-8234-1234567890ab'
const list = '12345678-1234-4234-8234-1234567890ac'
const raw = {
  id: '12345678-1234-4234-8234-1234567890ad',
  first_name: 'Sample', last_name: 'Reader', company: '',
  address_line_1: '12 Test Road', address_line_2: 'Unit 8',
  city: 'Boston', state: 'MA', zip: '02108', email: '', phone: '',
}
const verified = {
  ...raw, is_deliverable: true, was_standardized: true, validation_errors: null,
  standardized_address: {
    address_line_1: '12 TEST RD UNIT 8', address_line_2: '',
    city: 'BOSTON', state: 'MA', zip: '02108', zip_plus_4: '0005',
  },
}
const current = {
  ...raw, address_line1: raw.address_line_1, address_line2: raw.address_line_2,
  zip_code: raw.zip, status: 'active',
}
const mapping = {
  address: 'address_line_1', address2: 'address_line_2', zipCode: 'zip',
  firstName: 'first_name', lastName: 'last_name', city: 'city', state: 'state',
}

function fixture(saved = false, unit = raw.address_line_2, standardized = verified.standardized_address.address_line_1) {
  const original = { ...raw, address_line_2: unit }
  const validated = { ...verified, ...original,
    standardized_address: { ...verified.standardized_address, address_line_1: standardized } }
  const job = {
    id, user_id: 'owner', status: 'completed', total_records: 1,
    completed_at: new Date(now - 1000).toISOString(), deliverable_count: 1,
    records_data: [original], validated_records: [validated],
    column_mapping: { ...mapping, validationMode: 'live', mailingListId: saved ? list : null },
  }
  const result = evaluateOwnedFinishedJob(job, 'owner')
  assert.ok(result.ok)
  const recipients = result.recipients
  const state: Record<string, unknown> = {
    accuzipValidation: { orderId: id },
    listData: saved ? { selectedListId: list } : { manualRecords: [original] },
  }
  const records = [{ ...current, address_line2: unit }]
  const history: Record<string, unknown>[] = []
  const blocked: typeof records = []
  let accessible = true
  const db = {
    from(table: string) {
      let exclusions = false
      let jobs = history
      let withRecords = false
      return {
        select(columns: string) { withRecords = columns.includes('validated_records'); return this },
        eq(field: string, value: string) {
          if (field.endsWith('created_by')) assert.equal(value, 'owner')
          return this
        },
        order() { return this },
        gte() { return this },
        lte(field: string, max: number) {
          jobs = jobs.filter(job => Number(job[field]) <= max)
          return this
        },
        is() { return this },
        in(field: string, ids: string[]) {
          jobs = jobs.filter(job => ids.includes(String(job[field])))
          return this
        },
        async limit(count: number) {
          assert.equal(table, 'accuzip_validation_jobs')
          const page = jobs.slice(0, count)
          if (withRecords) {
            assert.ok(count <= 8 && page.every(job => Number(job.total_records) <= 500))
            return { data: page }
          }
          assert.ok(count <= 9)
          return { data: page.map(({ id, total_records, completed_at }) => ({ id, total_records, completed_at })) }
        },
        or() { exclusions = true; return this },
        async maybeSingle() { return { data: accessible ? { id: list } : null, error: null } },
        async range(from: number, to: number) {
          const data = exclusions ? blocked.map(row => ({ ...row, mailing_lists: { created_by: 'owner' } }))
            : records.filter(r => r.status === 'active')
          return { data: data.slice(from, to + 1), count: data.length, error: null }
        },
      }
    },
  } as unknown as SupabaseClient
  return {
    job, state, records, blocked, recipients, history,
    revoke() { accessible = false },
    check: (stored = false, time = now) => recipientIssue(db, 'owner', state, job, recipients, stored, time),
  }
}

describe('Intended recipient set', () => {
  const row = { ...raw, zip: '02108-0005', zip_code: '02108-0005' }
  const neighbor = { ...row, id: list, address_line_2: 'Unit 9' }
  it('preserves separate units and legitimate company-only pieces in the same ZIP+4', () => {
    assert.equal(recipientSetIssue([row, neighbor]), null)
    assert.equal(recipientSetIssue([{ ...row, first_name: '', last_name: '', company: 'Moss & Finch' }]), null)
    assert.equal(recipientSetIssue([{ ...row, first_name: undefined, last_name: undefined, company: 'Moss & Finch' }]), null)
  })
  it('holds incomplete identities, missing address fields and contradictory postal codes', () => {
    assert.ok(recipientSetIssue([]))
    for (const patch of [{ id: '' }, { id: undefined }, { first_name: ' ' }, { last_name: undefined },
      { first_name: '', last_name: '', company: ' ' }, { first_name:'',company:'Moss' }, { first_name: 3 },
      { excluded:true }, { address_line_2:'Apt' }, { address_line_1:'12 Test Road Apt 7' }, { city: ' ' },
      { address_line_1: ' ' }, { state: 'X' }, { zip: '02108' }, { zip_code: '02108-0006' }]) {
      assert.ok(recipientSetIssue([{ ...row, ...patch }]))
    }
  })
  it('holds repeated IDs, case variants and normalized duplicates even after an intervening row', () => {
    assert.ok(recipientSetIssue([row, { ...neighbor, id: row.id.toUpperCase() }]))
    assert.ok(recipientSetIssue([row, neighbor, { ...row, id, first_name: 'Another',
      address_line_1: '12 TEST RD. APT #8', address_line_2: '', zip: '02108-1111', zip_code: '02108-1111' }]))
    for (const repeated of [raw.id, raw.id.toUpperCase(), '']) {
      const rows = [raw, { ...neighbor, id: repeated }]
      assert.equal(sameSources(rows, rows), false)
    }
  })
})

describe('Current mailing eligibility', () => {
  it('requires the entire evaluated row on initial review and on retry', async () => {
    for (const change of [{ first_name: 'Other' }, { company: 'New' }, { city: 'Changed' },
      { address_line_1: '99 TEST RD UNIT 8' }, { zip_code: '02108-9000', zip: '02108-9000' }]) {
      const f = fixture()
      Object.assign(f.recipients[0], change)
      f.state.fulfillmentRecipients = structuredClone(f.recipients)
      assert.ok(await f.check())
      assert.ok(await f.check(true))
    }
    const missing = fixture()
    missing.recipients.length = 0
    assert.ok(await missing.check())
  })
  it('holds a hidden street swap or collapsed destination even if source IDs and units are intact', async () => {
    const f = fixture()
    f.job.records_data.push({ ...raw, id: list, first_name: 'Second', address_line_1: '18 Test Road' })
    f.job.validated_records.push({ ...verified, ...f.job.records_data[1],
      standardized_address: { ...verified.standardized_address, address_line_1: '18 TEST RD UNIT 8' } })
    f.job.total_records = f.job.deliverable_count = 2
    f.state.listData = { manualRecords: f.job.records_data }
    const compare = async (first: string, second: string, allowed: boolean) => {
      f.job.validated_records[0].standardized_address.address_line_1 = first
      f.job.validated_records[1].standardized_address.address_line_1 = second
      const evaluated = evaluateOwnedFinishedJob(f.job, 'owner')
      assert.ok(evaluated.ok)
      f.recipients.splice(0, f.recipients.length, ...evaluated.recipients)
      f.state.fulfillmentRecipients = structuredClone(f.recipients)
      for (const stored of [false, true]) assert.equal((await f.check(stored)) === null, allowed)
    }
    await compare('12 TEST RD UNIT 8', '18 TEST RD UNIT 8', true)
    await compare('18 TEST RD UNIT 8', '12 TEST RD UNIT 8', false)
    await compare('12 TEST RD UNIT 8', '12 TEST ROAD APT #8', false)
    await compare('12 TEST ROAD APT #8', '18 TEST RD UNIT 8', true)
  })
  it('holds a contradictory extension returned with an already extended ZIP', async () => {
    const f = fixture()
    f.job.validated_records[0].standardized_address.zip = '02108-1111'
    const result = evaluateOwnedFinishedJob(f.job, 'owner')
    assert.ok(result.ok)
    f.recipients.splice(0, 1, ...result.recipients)
    assert.ok(await f.check())
  })
  it('compares the actual unit after a hash when the provider standardizes an apartment', async () => {
    const same = fixture(true, 'Apt. #8')
    assert.equal(await same.check(), null)
    for (const line of ['12 TEST RD APT #9', '12 TEST RD UNIT 9', '12 TEST RD']) {
      const changed = fixture(true, 'Apt. #8', line)
      changed.state.fulfillmentRecipients = changed.recipients
      assert.ok(await changed.check())
      assert.ok(await changed.check(true))
    }
  })
  for (const saved of [true, false]) {
    it('matches unit exclusions on reimport for ' + (saved ? 'saved' : 'manual') + ' recipients', async () => {
      const f = fixture(saved)
      f.state.fulfillmentRecipients = f.recipients
      for (const unit of ['Apt #8', 'APARTMENT # 8', 'Unit#8', 'STE. #8', 'Suite #8', '#8']) {
        for (const joined of [true, false]) {
          f.blocked[0] = { ...current, id: list, status: joined ? 'returnedMail' : 'doNotContact',
            address_line1: joined ? '12 Test Rd ' + unit : '12 Test Rd', address_line2: joined ? '' : unit }
          assert.match((await f.check())!, /excluded/)
          assert.match((await f.check(true))!, /excluded/)
        }
      }
      f.blocked[0] = { ...current, id: list, status: 'doNotContact', address_line2: 'Apt #9' }
      assert.equal(await f.check(true), null)
    })
  }
  for (const [boundary, count] of [['a 501-row job', 501], ['the ninth job', 1]] as const) {
    it('blocks a tie with ' + boundary + ' but keeps a strictly newer result', async () => {
      const f = fixture()
      const source = { ...f.job, id: 'source', undeliverable_count: 0 }
      f.job.column_mapping = { ...f.job.column_mapping }
      Object.assign(f.job.column_mapping, { reusedFrom: source.id })
      f.state.fulfillmentRecipients = f.recipients
      if (count === 1) {
        for (let i = 0; i < 7; i++) {
          f.history.push({ ...source, id: 'other' + i, completed_at: new Date(now - 500).toISOString(),
            validated_records: [{ ...verified, address_line_2: 'Unit 9' }] })
        }
      }
      const omitted = { ...source, id: 'unread', total_records: count, deliverable_count: 0,
        undeliverable_count: count, validated_records: Array(count).fill({ ...verified, is_deliverable: false }) }
      f.history.push(source, omitted)
      assert.match((await f.check())!, /Recipients changed/)
      assert.match((await f.check(true))!, /Recipients changed/)
      omitted.completed_at = 'unknown'
      assert.match((await f.check())!, /Recipients changed/)
      omitted.completed_at = new Date(now - 1001).toISOString()
      assert.equal(await f.check(), null)
      assert.equal(await f.check(true), null)
    })
  }
  it('requires the current original evidence for a reused address, even after submission', async () => {
    const f = fixture()
    const sourceId = '12345678-1234-4234-8234-1234567890ae'
    const source = { ...f.job, id: sourceId, undeliverable_count: 0, validated_records: [
      { ...verified, first_name: 'Original', id: sourceId },
    ] }
    f.job.column_mapping = { ...f.job.column_mapping }
    Object.assign(f.job.column_mapping, { reusedFrom: sourceId })
    f.state.fulfillmentRecipients = f.recipients
    assert.ok(await f.check())
    f.history.push(source)
    assert.equal(await f.check(), null)
    assert.equal(await f.check(true), null)
    for (const change of [
      { id: list },
      { user_id: 'other' },
      { completed_at: new Date(now - 5000).toISOString() },
      { validated_records: [{ ...verified, standardized_address: { ...verified.standardized_address, zip_plus_4: '1234' } }] },
    ]) {
      f.history[0] = { ...source, ...change }
      assert.ok(await f.check(true))
    }
    f.history[0] = source
    f.history.unshift({ ...source, id: list, completed_at: new Date(now - 1).toISOString(),
      validated_records: [{ ...verified, is_deliverable: false }], deliverable_count: 0, undeliverable_count: 1 })
    assert.ok(await f.check())
    assert.ok(await f.check(true))
    f.history[0] = { ...source, id: list, total_records: 501, completed_at: new Date(now - 1).toISOString() }
    assert.ok(await f.check(true))
  })

  it('checks manual input and rejects client snapshots as substitutes', async () => {
    const f = fixture()
    assert.equal(await f.check(), null)
    f.state.listData = { manualRecords: [{ ...raw, address_line_2: 'Unit 9' }] }
    assert.ok(await f.check())
    f.state.listData = {}
    f.state.fulfillmentRecipients = f.recipients
    assert.ok(await f.check())
    assert.equal(await f.check(true), null)
  })
  it('rejects expired, unowned and future results', async () => {
    const f = fixture()
    assert.ok(await f.check(false, now + 86_400_000))
    assert.ok(await f.check(false, now - 2000))
    f.job.user_id = 'other'
    assert.ok(await f.check())
  })
  it('uses only selected columns again before approval and after a saved order is reopened', async () => {
    const f = fixture(true, '', raw.address_line_1)
    f.state.fulfillmentRecipients = f.recipients
    const metadata = { uploadRow: 0, uploadVersion: 1, uploadCompany: null }
    Object.assign(f.records[0], {
      data_source: 'order_upload', metadata, additional_data: { Company: 'Not selected', address_line_2: 'UNIT 8' },
    })
    assert.equal(await f.check(), null)
    assert.equal(await f.check(true), null)
    Object.assign(metadata, { uploadCompany: 'Company' })
    assert.ok(await f.check())
    assert.ok(await f.check(true))
    Object.assign(metadata, { uploadCompany: 'missing' })
    assert.ok(await f.check())
    Object.assign(metadata, { uploadCompany: null, uploadVersion: 2 })
    assert.ok(await f.check(true))
    Object.assign(f.records[0], { metadata: { uploadRow: 0 } })
    assert.ok(await f.check())
  })

  it('keeps historical unit exclusions even if their original mapping is unclear', async () => {
    const f = fixture(true)
    f.blocked.push(Object.assign({ ...current, id: list, address_line2: '', status: 'doNotContact' }, {
      metadata: { uploadRow: 0 }, additional_data: { address_line_2: 'UNIT 8' },
    }))
    assert.match((await f.check())!, /excluded/)
  })

  it('retains an exclusion by ID when the address changes and UUID case differs', async () => {
    const f = fixture(false)
    f.state.fulfillmentRecipients = f.recipients
    f.blocked.push({ ...current, id: raw.id.toUpperCase(), status: 'returnedMail', address_line1: '4 Different St' })
    assert.match((await f.check())!, /excluded/)
    assert.match((await f.check(true))!, /excluded/)
  })

  it('rejects a replacement, unit change and revoked list', async () => {
    const f = fixture(true)
    assert.equal(await f.check(), null)
    f.records[0].id = list
    assert.ok(await f.check())
    f.records[0] = { ...current, address_line2: 'Unit 9' }
    assert.ok(await f.check())
    f.records[0] = { ...current }
    f.revoke()
    assert.ok(await f.check())
  })
  for (const saved of [true, false]) {
    it('rechecks ' + (saved ? 'saved' : 'manual') + ' exclusions including retries', async () => {
      const f = fixture(saved)
      assert.ok(await f.check(true))
      f.state.fulfillmentRecipients = f.recipients
      assert.equal(await f.check(true), null)
      f.blocked.push({ ...current, id: list, status: 'doNotContact' })
      assert.match((await f.check(true))!, /excluded/)
      assert.ok(await f.check(true))
      f.blocked[0].status = 'returnedMail'
      assert.ok(await f.check(true))
    })
  }
})
