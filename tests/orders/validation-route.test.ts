import { strict as assert } from 'node:assert'
import { mapDirectRecords, validationSource } from '@/lib/orders/accuzip-intake'
import { handleValidationRequest } from '@/lib/orders/validation-request'
import { batchConfigured } from '@/lib/orders/accuzip-mode'
import { validationKey } from '@/lib/orders/validation-reuse'

const listId = '12345678-1234-4234-8234-1234567890ab'
const rows = ['1', '2'].map(n => ({
  id: n, address_line_1: n + ' Example Rd', address_line_2: '', city: 'Boston',
  state: 'MA', zip: '02108', zip_code: '02108', first_name: 'New', last_name: 'Example',
}))
const columnMapping = { address: 'address_line_1', address2: 'address_line_2', firstName: 'first_name',
  city: 'city', state: 'state', zipCode: 'zip' }
const manual = (records = rows) => validationSource({ useMailingData: true, manualRecords: records })
const stamp = new Date(Date.now() - 60_000).toISOString()
const past = {
  user_id: 'owner', id: 'previous', status: 'completed', column_mapping: { validationMode: 'live' },
  completed_at: stamp, total_records: 2, deliverable_count: 2, undeliverable_count: 0,
  validated_records: rows.map(r => ({
    ...r, first_name: 'Old', is_deliverable: true, was_standardized: true, validation_errors: null,
    standardized_address: { ...r, zip_plus_4: '1234' },
  })),
}

type Recovery = {
  simulateProvider?: boolean
  pending?: boolean
  blocked?: Record<string, unknown>[]
  late?: Record<string, unknown>[]
  lateFailure?: boolean
  cacheOnly?: string
  exact?: Record<string, unknown>
  provider?: string
  started?: string
  resumed?: Record<string, unknown>
}
async function run(listData: unknown, prior: unknown[] = [], owner = 'owner', stage?: string, recovery: Recovery = {}) {
  const writes: Record<string, unknown>[] = []
  const calls: string[][] = []
  const resumes: (string | undefined)[] = []
  const db = {
    from(table: string) {
      const filters = new Map<string, unknown>()
      return {
        match() { return this }, neq() { return this },
        or(value: string) { filters.set('exclusions', value); return this },
        in(key: string, ids: string[]) { filters.set(key, new Set(ids)); return this },
        eq(key: string, value: unknown) { filters.set(key, value); return this },
        select() { return this }, order() { return this }, is(key: string, value: unknown) { filters.set(key, value); return this },
        gte() { return this }, lte() { return this }, gt() { return this },
        limit(n: number) {
          if (n === 1) return this
          const selected = filters.get('id')
          const page = selected instanceof Set
            ? prior.filter(row => selected.has((row as { id: string }).id))
            : prior
          return { data: page.slice(0, n) }
        },
        insert(value: Record<string, unknown>) { writes.push(value); return this },
        update(value: Record<string, unknown>) { writes.push(value); return this },
        single() {
          if (table === 'accuzip_validation_jobs' && filters.has('id') && !writes.length) {
            return { data: recovery.resumed }
          }
          return { data: { id: 'job' } }
        },
        maybeSingle() {
          if (table === 'validation_receipts' && stage) {
            return { data: { job_id: 'job', stage, provider_job: recovery.provider ?? null, created_at: recovery.started ?? stamp } }
          }
          if (table === 'mailing_lists') {
            if (filters.get('metadata->orderUploadStage') === null && recovery.pending) return { data: null }
            return { data: filters.get('created_by') === owner && filters.get('is_active') ? { id: listId } : null }
          }
          if (filters.has('column_mapping->>fingerprint')) return { data: recovery.exact ?? null }
          return { data: null }
        },
        range(from: number, to: number) {
          if (filters.get('exclusions')) {
            assert.equal(filters.get('mailing_lists.created_by'), 'owner')
            assert.equal(filters.get('exclusions'), 'status.neq.active,status.is.null')
            const completed = calls.length || writes.some(w => w.stage === 'completed')
            if (completed && recovery.lateFailure) return { error: 'private fixture' }
            const all = (completed && recovery.late ? recovery.late : recovery.blocked) ?? []
            return { data: all.slice(from, to + 1), count: all.length }
          }
          if (filters.get('status') !== 'active' || filters.get('mailing_list_id') !== listId) throw Error('Unexpected scope')
          assert.equal(filters.get('mailing_lists.created_by'), owner)
          assert.equal(filters.get('mailing_lists.is_active'), true)
          assert.equal(filters.get('mailing_lists.metadata->orderUploadStage'), null)
          return { data: rows.map(r => ({ ...r, address_line1: r.address_line_1, zip_code: r.zip,
            mailing_lists: { id: listId, created_by: owner, is_active: true },
          })), count: 2 }
        },
      }
    },
  }
  const request = new Request('http://localhost/api/accuzip/upload', {
    method: 'POST', body: JSON.stringify({ columnMapping, listData }),
  })
  const response = await handleValidationRequest(request, 'owner',
    () => db as unknown as ReturnType<Parameters<typeof handleValidationRequest>[2]>,
    async (records, _type, _report, resumed) => {
      resumes.push(resumed)
      calls.push(records.map(r => r.id))
      return records.map(r => ({ recordId: r.id, valid: true, standardized: {
        line1: String(r.address_line_1), line2: String(r.address_line_2 ?? ''),
        city: String(r.city), state: String(r.state), zip: String(r.zip),
      } }))
    }, { ACCUZIP_API_KEY: 'fixture', ACCUZIP_CASS_API_KEY: 'separate-fixture', ACCUZIP_CACHE_ONLY: recovery.cacheOnly },
    recovery.simulateProvider ? batchConfigured : undefined)
  return { status: response.status, body: await response.json(), calls, writes, resumes }
}

describe('Order validation handler', () => {
  const simulate = (listData: unknown) => run(listData, [], 'owner', undefined, { simulateProvider: true })
  it('blocks new paid batches before any job, receipt or provider call, even with credentials', async () => {
    for (const cacheOnly of [undefined, 'false', 'true']) {
      for (const list of [manual(), { source: 'saved_list', mailingListId: listId, expectedCount: 2 }]) {
        const result = await run(list, [], 'owner', undefined, { cacheOnly })
        assert.equal(result.status, 503)
        assert.deepEqual(result.calls, [])
        assert.deepEqual(result.writes, [])
      }
    }
  })
  it('counts an apartment with a hash and the same unit on a separate line as one address', async () => {
    const first = { ...rows[0], address_line_1: '1 Example Rd Apt #08B' }
    const second = { ...rows[1], address_line_1: '1 EXAMPLE ROAD', address_line_2: 'Unit 08B' }
    const blocked = await simulate(manual([first, second]))
    assert.equal(blocked.status, 400)
    assert.deepEqual(blocked.calls, [])
    assert.deepEqual(blocked.writes, [])
    const distinct = await simulate(manual([first, { ...second, address_line_2: 'Unit #09B' }]))
    assert.equal(distinct.status, 200)
    assert.deepEqual(distinct.calls, [['1', '2']])
  })
  it('does not start a paid batch for a repeated address under different recipient IDs', async () => {
    const result = await simulate(manual([rows[0], { ...rows[1], address_line_1: '1 EXAMPLE ROAD.', zip: '02108-9999' }]))
    assert.equal(result.status, 400)
    assert.deepEqual(result.calls, [])
    assert.deepEqual(result.writes, [])
  })

  it('checks the original source even on an exact repeat of a single-address reuse', async () => {
    const records = rows.slice(0, 1)
    const parsed = mapDirectRecords(records, columnMapping)
    const { fingerprint } = validationKey('owner', null, parsed, Date.now())
    const exact = { ...past, id: 'job', total_records: 1, deliverable_count: 1, created_at: stamp,
      records_data: parsed, column_mapping: { ...columnMapping, ...past.column_mapping, mailingListId: null,
        fingerprint, reusedFrom: past.id },
      validated_records: [{ ...past.validated_records[0], ...parsed[0] }] }
    const rejected = { ...past, id: 'new-result', completed_at: new Date().toISOString(),
      deliverable_count: 0, undeliverable_count: 2,
      validated_records: past.validated_records.map(r => ({ ...r, is_deliverable: false })) }
    for (const sources of [[], [rejected, past], [{ ...past, user_id: 'other' }]]) {
      const result = await run(manual(records), sources, 'owner', undefined, { exact })
      assert.equal(result.status, 503)
      assert.deepEqual(result.calls, [])
      assert.deepEqual(result.writes, [])
    }
    const kept = await run(manual(records), [past], 'owner', undefined, { exact })
    assert.equal(kept.status, 200)
    assert.equal(kept.body.jobId, exact.id)
    assert.deepEqual(kept.writes, [])
    assert.deepEqual(kept.calls, [])
  })

  it('keeps a disputed single unavailable without a write or a paid check at either history limit', async () => {
    const single = manual([rows[0]])
    const other = Array.from({ length: 7 }, (_, i) => ({
      ...past, id: 'other-' + i, validated_records: past.validated_records.map(r => ({ ...r, address_line_2: 'Unit 2' })),
    }))
    for (const count of [2, 501]) {
      const unseen = { ...past, id: 'unread', total_records: count, deliverable_count: 0,
        undeliverable_count: count, validated_records: Array(count).fill({ ...past.validated_records[0], is_deliverable: false }) }
      const history = count === 2 ? [...other, past, unseen] : [past, unseen]
      const disputed = await run(single, history)
      assert.equal(disputed.status, 503)
      assert.match(disputed.body.error, /Save this draft/)
      assert.deepEqual(disputed.writes, [])
      assert.deepEqual(disputed.calls, [])

      unseen.completed_at = new Date(Date.parse(stamp) - 1).toISOString()
      const confirmed = await run(single, history)
      assert.equal(confirmed.status, 200)
      assert.equal(confirmed.body.validatedAt, stamp)
      assert.deepEqual(confirmed.calls, [])
    }
  })

  it('rejects a padded single before creating a job', async () => {
    const result = await simulate(manual([rows[0], { ...rows[1], city: '' }]))
    assert.equal(result.status, 400)
    assert.deepEqual(result.calls, [])
    assert.deepEqual(result.writes, [])
  })
  it('accepts a genuine manual batch despite the list_builder label', async () => {
    const result = await simulate(manual())
    assert.equal(result.status, 200)
    assert.deepEqual(result.calls, [['1', '2']])
    assert.equal(result.body.deliverableRecords, 2)
  })
  it('checks owned saved lists and persisted uploads only', async () => {
    for (const dataSource of ['upload', 'mlm_select'] as const) {
      const list = validationSource({ useMailingData: true, dataSource, selectedListId: listId, totalRecords: 2 })
      assert.equal((await simulate(list)).status, 200)
      const held = await run(list, [], 'owner', undefined, { pending: true })
      assert.equal(held.status, 404)
      assert.deepEqual(held.writes, [])
      assert.deepEqual(held.calls, [])
      const denied = await run(list, [], 'another')
      assert.equal(denied.status, 404)
      assert.deepEqual(denied.calls, [])
      assert.deepEqual(denied.writes, [])
    }
  })
  it('rejects sourcing requests, empty rows and mixed purchase payloads without writes', async () => {
    for (const payload of [null, { source: 'list_builder', criteria: {} }, { ...manual(), purchase: true },
      { source: 'list_builder', records: [] }]) {
      const result = await run(payload)
      assert.equal(result.status, 400)
      assert.deepEqual(result.calls, [])
      assert.deepEqual(result.writes, [])
    }
  })
  it('preserves eligible reuse, current identity and the original date without a new lookup', async () => {
    const result = await run(manual([rows[0]]), [past])
    assert.equal(result.status, 200)
    assert.equal(result.body.validatedAt, stamp)
    assert.equal(result.body.reused, true)
    assert.equal(result.body.deliverableRecords, 1)
    assert.match(JSON.stringify(result.writes[1]), /"first_name":"New"/)
    assert.deepEqual(result.calls, [])
  })
  it('does not buy a fresh single even when a separate key exists', async () => {
    for (const evidence of [[], [{ ...past, user_id: 'other' }], [{ ...past, completed_at: '2000-01-01' }],
      [{ ...past, validated_records: past.validated_records.map(r => ({ ...r, address_line_2: 'Unit 2' })) }]]) {
      const result = await run(manual([rows[0]]), evidence)
      assert.equal(result.status, 503)
      assert.match(result.body.error, /batch/i)
      assert.deepEqual(result.calls, [])
      assert.deepEqual(result.writes, [])
    }
  })
})

describe('Unknown validation outcomes', () => {
  const provider = 'cbdb667b-04b0-4672-824a-d639b6393bd0'
  const records = mapDirectRecords(rows, columnMapping)
  const { fingerprint } = validationKey('owner', null, records, Date.now())
  const started = new Date(Date.now() - 360_000).toISOString()
  const source = { ...past, id: 'job', created_at: started, records_data: records,
    column_mapping: { ...columnMapping, mailingListId: null, validationMode: 'live', fingerprint } }
  const blocked = {
    id: 'opt-out', address_line1: '1 EXAMPLE ROAD', zip_code: '02108-0005', status: 'doNotContact',
    mailing_lists: { created_by: 'owner' },
  }

  it('holds identical addresses with changed source evidence or mapping on replay and resume', async () => {
    const selections = [
      { ...source, column_mapping: { ...source.column_mapping, address: 'copy' } },
      { ...source, column_mapping: { ...source.column_mapping, mailingListId: listId } },
      { ...source, records_data: records.map(r => ({ ...r, first_name: 'Other' })) },
    ]
    for (const exact of selections) {
      for (const result of [
        await run(manual(), [], 'owner', undefined, { exact }),
        await run(manual(), [], 'owner', 'confirmed', {
          resumed: { ...exact, status: 'error' }, provider, started, simulateProvider: true,
        }),
      ]) {
        assert.equal(result.status, 409)
        assert.deepEqual(result.calls, [])
        assert.deepEqual(result.writes, [])
      }
    }
  })

  it('holds prior results, including the original confirmation and corrected destinations', async () => {
    for (const input of [
      () => run(manual(), [], 'owner', 'confirmed', { exact: source, provider, started, blocked: [blocked] }),
      () => run(manual(), [], 'owner', 'confirmed', {
        provider, started, resumed: { ...source, status: 'error' }, simulateProvider: true, blocked: [blocked],
      }),
      () => run(manual([rows[0]]), [past], 'owner', undefined, { blocked: [blocked] }),
    ]) {
      const result = await input()
      assert.equal(result.status, 409)
      assert.match(result.body.error, /excluded address/)
      assert.deepEqual(result.calls, [])
      assert.deepEqual(result.writes, [])
    }
    const corrected = { ...past, validated_records: past.validated_records.map((row, i) => i ? row :
      { ...row, standardized_address: { ...row.standardized_address, address_line_1: '7 Example Road' } }) }
    const options = { blocked: [{ ...blocked, address_line1: '7 Example Rd' }] }
    for (const result of [
      await run(manual([rows[0]]), [corrected], 'owner', undefined, options),
      await run(manual(), [], 'owner', undefined, {
        ...options, exact: { ...source, validated_records: corrected.validated_records },
      }),
    ]) {
      assert.equal(result.status, 409)
      assert.match(result.body.error, /excluded address/)
      assert.deepEqual(result.calls, [])
      assert.deepEqual(result.writes, [])
    }
  })

  it('keeps a finished receipt if the address was just excluded, without offering its price or repeating the check', async () => {
    const after = await run(manual(), [], 'owner', undefined, { simulateProvider: true, late: [blocked] })
    assert.equal(after.status, 409)
    assert.equal(after.body.jobId, undefined)
    assert.equal(after.body.deliverableRecords, undefined)
    assert.deepEqual(after.calls, [['1', '2']])
    assert.equal(after.writes.at(-2)?.status, 'completed')
    assert.equal(after.writes.at(-1)?.stage, 'completed')
    const again = await run(manual(), [], 'owner', undefined, { exact: source, blocked: [blocked], simulateProvider: true })
    assert.equal(again.status, 409)
    assert.deepEqual(again.calls, [])
    assert.deepEqual(again.writes, [])
  })

  it('preserves completion when eligibility changes cannot be read after validation', async () => {
    const outcome = await run(manual(), [], 'owner', undefined, { simulateProvider: true, lateFailure: true })
    assert.equal(outcome.status, 503)
    assert.doesNotMatch(JSON.stringify(outcome.body), /private fixture|deliverableRecords|jobId/)
    assert.deepEqual(outcome.calls, [['1', '2']])
    assert.equal(outcome.writes.at(-2)?.status, 'completed')
    assert.equal(outcome.writes.at(-1)?.stage, 'completed')
    const retry = await run(manual(), [], 'owner', undefined, { exact: source, simulateProvider: true })
    assert.equal(retry.status, 200)
    assert.equal(retry.body.jobId, source.id)
    assert.deepEqual(retry.calls, [])
    assert.deepEqual(retry.writes, [])
  })

  it('withholds a recovered result if eligibility changes while the receipt completes', async () => {
    for (const failed of [false, true]) {
      const outcome = await run(manual(), [], 'owner', 'confirmed', {
        exact: source, provider, started, late: [blocked], lateFailure: failed,
      })
      assert.equal(outcome.status, failed ? 503 : 409)
      assert.doesNotMatch(JSON.stringify(outcome.body), /private fixture|deliverableRecords|jobId/)
      assert.deepEqual(outcome.calls, [])
      assert.deepEqual(outcome.writes.map(w => w.stage), ['completed'])
    }
  })

  it('holds contradictory live results instead of trusting the submitted address', async () => {
    const conflicting = { ...source, validated_records: past.validated_records.map((row, i) => i ? row :
      { ...row, was_standardized: false,
        standardized_address: { ...row.standardized_address, address_line_1: '7 Example Road' } }) }
    const outcome = await run(manual(), [], 'owner', undefined, {
      exact: conflicting, blocked: [{ ...blocked, address_line1: '7 Example Rd' }],
    })
    assert.equal(outcome.status, 409)
    assert.equal(outcome.body.jobId, undefined)
    assert.deepEqual(outcome.calls, [])
    assert.deepEqual(outcome.writes, [])
  })

  it('finishes a confirmed receipt after a lost completion write without sending another provider request', async () => {
    const result = await run(manual(), [], 'owner', 'confirmed', { exact: source, provider, started })
    assert.equal(result.status, 200)
    assert.equal(result.body.jobId, 'job')
    assert.equal(result.body.validatedAt, stamp)
    assert.deepEqual(result.calls, [])
    assert.deepEqual(result.writes.map(w => w.stage), ['completed'])
    const mismatch = await run(manual(), [], 'owner', 'confirmed', { exact: { ...source, id: 'other' }, provider, started })
    assert.equal(mismatch.status, 409)
    assert.deepEqual(mismatch.writes, [])
    assert.deepEqual(mismatch.calls, [])
  })
  it('only resumes the original confirmed job and retains the original verification time', async () => {
    const resumed = { ...source, status: 'error' }
    const held = await run(manual(), [], 'owner', 'confirmed', { provider, started, resumed })
    assert.equal(held.status, 503)
    assert.deepEqual(held.writes, [])
    assert.deepEqual(held.calls, [])
    const result = await run(manual(), [], 'owner', 'confirmed', { provider, started, resumed, simulateProvider: true })
    assert.equal(result.status, 200)
    assert.equal(result.body.jobId, 'job')
    assert.equal(result.body.validatedAt, started)
    assert.deepEqual(result.resumes, [provider])
    for (const bad of [
      { resumed: { ...resumed, records_data: records.slice().reverse() } },
      { resumed: { ...resumed, status: 'completed' } },
      { resumed: { ...resumed, column_mapping: { ...resumed.column_mapping, mailingListId: listId } } },
      { started: '2000-01-01' }, { started: 'bad-time' }, { started: '2100-01-01' },
      { provider: 'invalid' },
    ]) {
      const denied = await run(manual(), [], 'owner', 'confirmed', { provider, started, resumed, simulateProvider: true, ...bad })
      assert.equal(denied.status, 409)
      assert.deepEqual(denied.calls, [])
      assert.deepEqual(denied.writes, [])
    }
  })
  it('never orders another upload or CASS check for unresolved jobs', async () => {
    for (const stage of ['reserved','uploaded','requested','confirmed']) {
      const r = await run(manual(), [], 'owner', stage)
      assert.equal(r.status, 409)
      assert.deepEqual(r.calls, [])
      assert.deepEqual(r.writes, [])
    }
  })
})
