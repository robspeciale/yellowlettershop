import { describe, it } from 'mocha'
import { strict as assert } from 'node:assert'
import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import * as errors from '../../../lib/orders/checkout-errors'
import * as records from '../../../lib/orders/checkout-records'
import * as source from '../../../lib/orders/checkout-source'
import * as snapshot from '../../../lib/orders/checkout-snapshot'
import { resolveCheckoutInput, stateObject } from '../../../lib/orders/checkout-input'
import { createRecordingSupabase } from '../../helpers/checkout-fakes'
import {
  checkoutFixture, JOB_ID, LIST_ID, OTHER_USER_ID, USER_ID, type CheckoutFixture,
} from '../../helpers/checkout-data'
import { loadIsolatedRoute } from '../../helpers/isolated-route'

function validation(environment = 'production') {
  return loadIsolatedRoute<typeof import('../../../lib/orders/checkout-validation')>(
    'lib/orders/checkout-validation.ts', {
      zod: { z }, './checkout-errors': errors, './checkout-records': records,
      './checkout-source': source, './checkout-snapshot': snapshot,
    }, { env: { NODE_ENV: environment } },
  ).loadVerifiedRecipients
}

function jobRows(fixture: CheckoutFixture, field = 'validated_records'): Record<string, unknown>[] {
  return fixture.job[field] as Record<string, unknown>[]
}

function setup(fixture: CheckoutFixture, beforeSource = false) {
  const db = createRecordingSupabase(beforeSource ? [fixture.plans[0]] : fixture.plans.slice(0, -1))
  const client = db.client as unknown as SupabaseClient
  const input = resolveCheckoutInput(fixture.state)
  return { db, client, input }
}

async function rejects(fixture: CheckoutFixture, status: number, beforeSource = false) {
  const { db, client, input } = setup(fixture, beforeSource)
  await assert.rejects(() => validation()(client, USER_ID, input), error =>
    error instanceof errors.CheckoutError && error.status === status
  )
  db.assertComplete()
}

describe('verified checkout recipients', () => {
  it('looks up the job by exact owner and ID before source access', async () => {
    const fixture = checkoutFixture({ savedList: true })
    const { db, client, input } = setup(fixture)
    const result = await validation()(client, USER_ID, input)
    assert.equal(result.validationJobId, JOB_ID)
    assert.equal(result.source.listId, LIST_ID)
    assert.equal(result.totalRecords, 3)
    assert.deepEqual(structuredClone(result.recipients), fixture.quote.snapshot.recipients)
    assert.equal(db.calls[0].table, 'accuzip_validation_jobs')
    assert.deepEqual(db.calls[0].operations.filter(operation => operation.method === 'eq'), [
      { method: 'eq', args: ['id', JOB_ID] },
      { method: 'eq', args: ['user_id', USER_ID] },
    ])
    db.assertComplete()
  })

  it('rejects absent, legacy, pending, and malformed jobs before reading the list', async () => {
    for (const patch of [
      { checkout_version: null }, { checkout_version: undefined }, { checkout_version: 0 },
      { status: 'pending' }, { status: 'processing' }, { status: 'error' },
      { validated_records: null }, { validation_mode: undefined },
    ]) {
      const fixture = checkoutFixture({ savedList: true })
      Object.assign(fixture.job, patch)
      await rejects(fixture, 409, true)
    }
    const missing = checkoutFixture({ savedList: true })
    missing.plans[0].result.data = null
    await rejects(missing, 409, true)
  })

  it('rejects returned rows for another owner or job ID', async () => {
    for (const patch of [{ user_id: OTHER_USER_ID }, { id: OTHER_USER_ID }]) {
      const fixture = checkoutFixture({ savedList: true })
      Object.assign(fixture.job, patch)
      await rejects(fixture, 403, true)
    }
  })

  it('fails safely on database lookup errors', async () => {
    const fixture = checkoutFixture({ savedList: true })
    fixture.plans[0].result.error = { message: 'PRIVATE_DATABASE_DETAIL' }
    const { db, client, input } = setup(fixture, true)
    await assert.rejects(() => validation()(client, USER_ID, input), error => {
      assert.ok(error instanceof errors.CheckoutError)
      assert.equal(error.status, 503)
      assert.doesNotMatch(error.message, /PRIVATE_DATABASE_DETAIL/)
      return true
    })
    db.assertComplete()
  })

  it('refuses production skip mode in an isolated environment', async () => {
    const hostEnvironment = process.env.NODE_ENV
    const fixture = checkoutFixture()
    fixture.job.validation_mode = 'skipped_dev'
    await rejects(fixture, 409, true)
    const { db, client, input } = setup(fixture)
    assert.equal((await validation('development')(client, USER_ID, input)).recipients.length, 2)
    assert.equal(process.env.NODE_ENV, hostEnvironment)
    db.assertComplete()
  })

  it('rejects mismatched source kinds, IDs, digests, and total counts', async () => {
    for (const patch of [
      { source_kind: 'inline' }, { source_list_id: null }, { source_list_id: OTHER_USER_ID },
      { source_digest: 'a'.repeat(64) }, { total_records: 2 },
    ]) {
      const fixture = checkoutFixture({ savedList: true })
      Object.assign(fixture.job, patch)
      await rejects(fixture, 409)
    }
    for (const patch of [{ source_kind: 'upload' }, { source_digest: 'invalid' }]) {
      const fixture = checkoutFixture({ savedList: true })
      Object.assign(fixture.job, patch)
      await rejects(fixture, 409, true)
    }
  })

  it('rejects partial, reordered, modified, and duplicated canonical job records', async () => {
    for (const field of ['records_data', 'validated_records']) {
      for (const change of ['partial', 'reordered', 'modified', 'duplicated']) {
        const fixture = checkoutFixture()
        const rows = jobRows(fixture, field)
        if (change === 'partial') rows.pop()
        if (change === 'reordered') rows.reverse()
        if (change === 'modified') rows[0].address_line_1 = 'Changed address'
        if (change === 'duplicated') rows[1] = structuredClone(rows[0])
        await rejects(fixture, 409)
      }
    }
  })

  it('counts protected verdicts and ignores forged browser and stored summaries', async () => {
    const fixture = checkoutFixture()
    fixture.job.deliverable_count = 90_000
    fixture.job.undeliverable_count = -1
    fixture.state.addressValidation = { orderId: JOB_ID, totalRecords: 500_000, deliverableRecords: 1 }
    fixture.state.accuzipValidation = { orderId: JOB_ID, totalRecords: 1, deliverableRecords: 500_000 }
    const { db, client, input } = setup(fixture)
    const result = await validation()(client, USER_ID, input)
    assert.equal(result.recipients.length, 2)
    assert.equal(result.totalRecords, 3)
    assert.equal(result.recipients[0].address_line_1, '1 EXAMPLE STREET')
    db.assertComplete()
  })

  it('detects inline source changes with unchanged record counts', async () => {
    const fixture = checkoutFixture()
    const selection = stateObject(stateObject(fixture.state.dataAndMapping).listData)
    const rows = selection.manualRecords as Record<string, unknown>[]
    rows[0].city = 'Changed city'
    await rejects(fixture, 409)
  })

  it('detects saved-list source changes with unchanged record counts', async () => {
    const fixture = checkoutFixture({ savedList: true })
    const page = fixture.plans.find(plan => plan.table === 'mailing_list_records' && Array.isArray(plan.result.data))
    assert.ok(page)
    const rows = page.result.data as Record<string, unknown>[]
    rows[0].city = 'Changed city'
    await rejects(fixture, 409)
  })

  it('rejects jobs with zero deliverable recipients', async () => {
    const fixture = checkoutFixture()
    for (const row of jobRows(fixture)) row.is_deliverable = false
    await rejects(fixture, 400)
  })

  it('rejects incomplete, non-text, overlong, and whitespace-only standardized addresses', async () => {
    for (const field of ['address_line_1', 'city', 'state', 'zip']) {
      for (const value of ['', null, [], 'x'.repeat(4001), '   ']) {
        const fixture = checkoutFixture()
        const address = jobRows(fixture)[0].standardized_address as Record<string, unknown>
        address[field] = value
        await rejects(fixture, 409)
      }
    }
  })

  it('defaults missing stored company fields without changing the source digest', async () => {
    const fixture = checkoutFixture()
    for (const field of ['records_data', 'validated_records']) {
      for (const row of jobRows(fixture, field)) delete row.company
    }
    const { db, client, input } = setup(fixture)
    const result = await validation()(client, USER_ID, input)
    assert.equal(result.recipients[0].company, '')
    assert.equal(result.source.digest, fixture.job.source_digest)
    db.assertComplete()
  })
})
