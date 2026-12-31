import { describe, it } from 'mocha'
import { strict as assert } from 'node:assert'
import { CheckoutError } from '../../../lib/orders/checkout-errors'
import { MAX_CHECKOUT_RECORDS, sourceDigest } from '../../../lib/orders/checkout-records'
import { loadCheckoutSource } from '../../../lib/orders/checkout-source'
import {
  FakeCheckoutDb, inlineRow, LIST_ID, MAPPING, OTHER_ID, OWNER_ID, savedRow, TEAM_ID,
} from './checkout-source-fakes'

const load = (db: FakeCheckoutDb) => loadCheckoutSource(db.client(), OWNER_ID, { selectedListId: LIST_ID }, MAPPING)
const hasStatus = (status: number) => (error: unknown) => error instanceof CheckoutError && error.status === status

describe('checkout source loading', () => {
  it('loads every saved row with stable-ID pagination beyond the REST row cap', async () => {
    const db = new FakeCheckoutDb(Array.from({ length: 1005 }, (_, i) => savedRow(i + 1)).reverse())
    const source = await load(db)
    assert.equal(source.records.length, 1005)
    assert.equal(source.kind, 'saved_list')
    assert.equal(source.listId, LIST_ID)
    assert.equal(source.digest, sourceDigest(source.records))
    const pages = db.calls.filter(call => call.table === 'mailing_list_records' && call.mode === 'read')
    assert.equal(pages.length, 2)
    assert.equal(pages[0].orderBy, 'id')
    assert.equal(pages[0].ascending, true)
    assert.equal(pages[1].after, source.records[999].id)
    assert.ok(pages.every(page => page.filters.mailing_list_id === LIST_ID))
    assert.equal(db.calls.filter(call => call.mode === 'count').length, 2)
  })

  it('continues short pages until the verified count is reached', async () => {
    const db = new FakeCheckoutDb(Array.from({ length: 7 }, (_, i) => savedRow(i + 1)))
    db.rowCap = 2
    assert.equal((await load(db)).records.length, 7)
    assert.equal(db.calls.filter(call => call.mode === 'read' && call.table === 'mailing_list_records').length, 4)
  })

  it('uses the saved list over injected manual rows and browser count fields', async () => {
    const db = new FakeCheckoutDb()
    const listData = {
      selectedListId: LIST_ID, manualRecords: [{ city: { private: 'invalid' } }],
      totalRecords: 900_000, deliverableRecords: 1,
    }
    const source = await loadCheckoutSource(db.client(), OWNER_ID, listData, {})
    assert.equal(source.records.length, 1)
    assert.equal(source.records[0].id, savedRow(1).id)
  })

  it('permits matching-team access under the existing list policy', async () => {
    const db = new FakeCheckoutDb()
    db.list = { id: LIST_ID, created_by: OTHER_ID, team_id: TEAM_ID }
    db.profile = { team_id: TEAM_ID }
    assert.equal((await load(db)).records.length, 1)
    const profileQuery = db.calls.find(call => call.table === 'user_profiles')
    assert.equal(profileQuery?.filters.user_id, OWNER_ID)
  })

  it('blocks cross-user and cross-team lists before reading recipient rows', async () => {
    for (const team of [null, TEAM_ID]) {
      const db = new FakeCheckoutDb()
      db.list = { id: LIST_ID, created_by: OTHER_ID, team_id: team }
      db.profile = { team_id: OTHER_ID }
      await assert.rejects(() => load(db), hasStatus(403))
      assert.ok(db.calls.every(call => call.table !== 'mailing_list_records'))
    }
  })

  it('fails closed when team authorization fails', async () => {
    const db = new FakeCheckoutDb()
    db.list = { id: LIST_ID, created_by: OTHER_ID, team_id: TEAM_ID }
    db.fail = { table: 'user_profiles' }
    await assert.rejects(() => load(db), hasStatus(500))
    assert.ok(db.calls.every(call => call.table !== 'mailing_list_records'))
  })

  it('rejects missing and malformed list identities', async () => {
    const db = new FakeCheckoutDb()
    db.list = null
    await assert.rejects(() => load(db), hasStatus(404))
    db.calls = []
    await assert.rejects(
      () => loadCheckoutSource(db.client(), OWNER_ID, { selectedListId: '', manualRecords: [inlineRow()] }, MAPPING),
      hasStatus(400)
    )
    assert.equal(db.calls.length, 0)
  })

  it('rejects all nonempty selected-record subsets before data access', async () => {
    const db = new FakeCheckoutDb()
    await assert.rejects(
      () => loadCheckoutSource(db.client(), OWNER_ID, { selectedListId: LIST_ID, selectedRecords: ['id'] }, MAPPING),
      /subsets are not supported/
    )
    assert.equal(db.calls.length, 0)
    assert.equal((await loadCheckoutSource(db.client(), OWNER_ID, {
      selectedListId: LIST_ID, selectedRecords: [],
    }, MAPPING)).records.length, 1)
  })

  it('rejects empty, oversized, and unverifiable database counts', async () => {
    for (const count of [0, MAX_CHECKOUT_RECORDS + 1, null, -1, 1.5]) {
      const db = new FakeCheckoutDb()
      db.countResponses = [count]
      await assert.rejects(() => load(db), CheckoutError)
      assert.ok(db.calls.every(call => call.mode !== 'read' || call.table !== 'mailing_list_records'))
    }
  })

  it('rejects records added or removed while source rows are read', async () => {
    for (const finalCount of [0, 2]) {
      const db = new FakeCheckoutDb()
      db.countResponses = [1, finalCount]
      await assert.rejects(() => load(db), /record count changed/)
    }
  })

  it('rejects truncated, duplicate, malformed, and unexpected extra pages', async () => {
    for (const page of [[], null, [savedRow(1), savedRow(1)], [{ ...savedRow(1), id: 'bad' }]]) {
      const db = new FakeCheckoutDb()
      db.pageResponses = [page]
      await assert.rejects(() => load(db), CheckoutError)
    }
    const db = new FakeCheckoutDb([savedRow(1), savedRow(2)])
    db.pageResponses = [[savedRow(2), savedRow(1)]]
    await assert.rejects(() => load(db), /record order changed/)
  })

  it('returns safe errors for failed database reads', async () => {
    const db = new FakeCheckoutDb()
    db.fail = { table: 'mailing_list_records', mode: 'read' }
    await assert.rejects(() => load(db), error => {
      assert.ok(error instanceof CheckoutError)
      assert.doesNotMatch(error.message, /PRIVATE_DATABASE_DETAIL/)
      return true
    })
  })

  it('requires complete manual records for inline checkout, never preview data', async () => {
    const db = new FakeCheckoutDb()
    const previewOnly = { manualRecords: undefined, previewData: [inlineRow()], records: [inlineRow()] }
    await assert.rejects(
      () => loadCheckoutSource(db.client(), OWNER_ID, previewOnly, MAPPING),
      /Complete manual records are required/
    )
    const source = await loadCheckoutSource(db.client(), OWNER_ID, { manualRecords: [inlineRow()] }, MAPPING)
    assert.equal(source.kind, 'inline')
    assert.equal(source.listId, null)
    assert.equal(source.records.length, 1)
    assert.equal(db.calls.length, 0)
  })

  it('detects source edits with unchanged list counts through the digest', async () => {
    const db = new FakeCheckoutDb()
    const first = await load(db)
    db.records[0].address_line1 = '2 Changed St'
    const second = await load(db)
    assert.notEqual(first.digest, second.digest)
  })
})
