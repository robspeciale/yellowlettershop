// Opt in with --verify. Each run builds a new temporary database with local
// Auth and PostgREST. No application secrets, volumes, external network or ports.
import { createRequire } from 'node:module'
import { randomUUID } from 'node:crypto'
import { strict as assert } from 'node:assert'
import { openDirectoryDb } from './disposable-review-db.mjs'
import { checkListJobs } from './private-list-jobs.mjs'

if (process.argv.length !== 3 || process.argv[2] !== '--verify' || process.env.NODE_ENV === 'production') {
  throw Error('Use the isolated list manager exercise only')
}
const require = createRequire(import.meta.url)
require('../setup/register.js')
globalThis.fetch = async () => { throw Error('Unexpected network request') }
const { readDirectory, readRecordPage } = require('../../lib/mailing-lists/manager-rows.ts')
const { updateMailingListRecord, updateMailingList, getListVersionHistory,
  deleteMailingList, deleteMailingListRecord } = require('../../lib/supabase/mailing-lists.ts')
const { mapSupabaseListsToUI } = require('../../lib/mailing-lists-utils/mappers.ts')

let stage = 'startup'
const note = value => { stage = value; console.log('Checking', stage) }
async function seed(db, owner, name, count, active = true) {
  const id = randomUUID()
  const tag = randomUUID()
  const put = async (table, data) => {
    const result = await db.from(table).insert(data)
    assert.equal(result.status, 201, 'Seed ' + table)
  }
  await put('mailing_lists', { id, created_by: owner, name, is_active: active, metadata: { private: name } })
  await put('tags', { id: tag, name: name + ' label', created_by: owner, user_id: owner })
  await put('mailing_list_tags', { tag_id: tag, mailing_list_id: id })
  await put('mailing_list_records', Array.from({ length: count }, (_, i) => ({
    mailing_list_id: id, first_name: name + '-' + (i + 1), last_name: 'Example',
    address_line1: (i + 1) + ' Test St', zip_code: '01234', status: i === 1 ? 'doNotContact' : 'active',
    additional_data: { private: name },
  })))
  return id
}

function records(db, id, offset = 0) {
  const view = id ? { kind: 'selected', id } : { kind: 'all' }
  return readRecordPage(db, view, {
    offset, limit: 20, signal: new AbortController().signal, sort: { column: 'id', direction: 'asc' },
  })
}

async function verify(fixture) {
  note('two fictional sign-ins')
  const session = await fixture.access.signIn('owner')
  const other = await fixture.access.signIn('neighbor')
  const customer = await fixture.asCustomer(session.access)
  const neighbor = await fixture.asCustomer(other.access)
  assert.notEqual(customer.owner, neighbor.owner)
  const db = customer.db
  note('separate lists, personal tag links and counts')
  const amber = await seed(fixture, customer.owner, 'Amber', 21)
  const orange = await seed(fixture, customer.owner, 'Orange', 1)
  const hidden = await seed(fixture, customer.owner, 'Unpublished', 1, false)
  const blue = await seed(fixture, neighbor.owner, 'Blue', 1)
  const hiddenTags = [
    { id: randomUUID(), name: 'Other label', created_by: neighbor.owner, user_id: neighbor.owner },
    { id: randomUUID(), name: 'Unknown label', created_by: customer.owner, user_id: null },
  ]
  assert.equal((await fixture.from('tags').insert(hiddenTags)).status, 201)
  assert.equal((await fixture.from('mailing_list_tags').insert(hiddenTags.map(tag =>
    ({ mailing_list_id: amber, tag_id: tag.id })))).status, 201)
  const directory = await readDirectory(db, customer.owner)
  assert.ok(directory.every(item => item.tagsVerified))
  const mapped = mapSupabaseListsToUI(directory)
  assert.deepEqual(mapped.map(item => item.name).sort(), ['Amber', 'Orange'])
  assert.deepEqual(mapped.flatMap(item => item.tags.map(tag => tag.name)).sort(), ['Amber label', 'Orange label'])
  assert.equal(mapped.find(item => item.id === amber)?.recordCount, 21)
  assert.ok(directory.every(item => !('metadata' in item)))
  const otherDirectory = await readDirectory(neighbor.db, neighbor.owner)
  assert.deepEqual(otherDirectory.map(item => item.id), [blue])
  assert.ok(otherDirectory[0].tagsVerified)
  assert.deepEqual(otherDirectory[0].tags.map(item => item.tag.name), ['Blue label'])
  note('row isolation and paging')
  const first = await records(db, amber)
  const second = await records(db, amber, 20)
  const joined = [...first.data, ...second.data]
  assert.equal(first.count, 21)
  assert.equal(second.data.length, 1)
  assert.equal(new Set(joined.map(row => row.id)).size, 21)
  assert.ok(joined.every(row => row.mailing_list_id === amber && row.zip_code === '01234' && !('additional_data' in row)))
  assert.equal((await records(db)).count, 22)
  assert.equal((await records(db, orange)).count, 1)
  assert.equal((await records(db, hidden)).count, 0)
  assert.equal((await records(db, blue)).count, 0)
  assert.equal((await records(neighbor.db, amber)).count, 0)
  assert.equal((await records(neighbor.db)).count, 1)
  for (const table of ['mailing_lists','mailing_list_records']) {
    const attempt = await fixture.anonymous.from(table).select('id')
    assert.ok([401,403].includes(attempt.status) || (attempt.status === 200 && attempt.data.length === 0))
  }

  note('original revision, other account, wrong list and protected entries')
  const excluded = joined.find(row => row.status === 'doNotContact')
  const editable = joined.find(row => row.status === 'active')
  const edit = (who, row, listId = amber, patch = { first_name: 'Edited' }) =>
    updateMailingListRecord(row.id, patch, {
      ...who, listId, listVersion: directory.find(item => item.id === listId).updated_at, version: row.updated_at,
    })
  assert.ok(excluded && editable)
  await assert.rejects(edit(neighbor, editable))
  await assert.rejects(edit(customer, editable, orange))
  await assert.rejects(edit(customer, excluded, amber, { status: 'active' }))
  await assert.rejects(updateMailingListRecord(editable.id, { status: 'returnedMail' },
    { ...customer, listId: amber, version: editable.updated_at }))
  const result = await edit(customer, editable)
  assert.equal(result.first_name, 'Edited')
  assert.notEqual(result.updated_at, editable.updated_at)
  await assert.rejects(edit(customer, editable, amber, { first_name: 'Stale' }))
  const revised = await edit(customer, result, amber, { status: 'returnedMail' })
  await assert.rejects(edit(customer, revised, amber, { status: 'active' }))
  const original = directory.find(item => item.id === orange)
  const version = original.updated_at
  await assert.rejects(updateMailingList(orange, { name: 'Forbidden' }, { ...neighbor, version }))
  const renameTarget = (await records(db, orange)).data[0]
  await updateMailingList(orange, { name: 'Renamed' }, { ...customer, version })
  await assert.rejects(edit(customer, renameTarget, orange))
  assert.equal((await records(db, orange)).data[0].updated_at, renameTarget.updated_at)
  await assert.rejects(updateMailingList(orange, { name: 'Stale' }, { ...customer, version }))

  note('list withdrawn while a recipient confirmation was open')
  const withdrawn = await seed(fixture, customer.owner, 'Short lived', 1)
  const parent = (await readDirectory(db, customer.owner)).find(item => item.id === withdrawn)
  const contact = (await records(db, withdrawn)).data[0]
  assert.ok(parent && contact && contact.status === 'active')
  const withdrawnResult = await fixture.from('mailing_lists').update({ is_active: false }).eq('id', withdrawn).select('id').single()
  assert.equal(withdrawnResult.data?.id, withdrawn)
  await assert.rejects(updateMailingListRecord(contact.id, { status: 'returnedMail' },
    { ...customer, listId: withdrawn, listVersion: parent.updated_at, version: contact.updated_at }))
  const retained = await fixture.from('mailing_list_records').select('status,updated_at').eq('id', contact.id).single()
  assert.equal(retained.data?.status, 'active')
  assert.equal(retained.data?.updated_at, contact.updated_at)

  note('hidden history, repeated requests and unchanged recipient references')
  const before = await fixture.from('mailing_list_records')
    .select('id,status,mailing_list_id,updated_at').eq('mailing_list_id', amber).order('id')
  assert.equal(before.data?.length, 21)
  const seeded = await fixture.from('mailing_list_versions').insert({
    mailing_list_id: amber, created_by: customer.owner, name: 'Private', version_number: 1, record_count: 21,
    snapshot: { private: 'Synthetic backup only' },
  })
  assert.equal(seeded.status, 201)
  const labels = db => db.from('mailing_list_versions')
    .select('version_number,mailing_list_id').eq('mailing_list_id', amber)
  assert.equal((await labels(fixture)).data?.length, 1)
  for (const who of [customer, neighbor]) {
    const hiddenVersions = await labels(who.db)
    assert.equal(hiddenVersions.status, 200)
    assert.equal(hiddenVersions.data?.length, 0, 'Baseline hides saved versions even from the owner')
    await assert.rejects(getListVersionHistory(amber, who), { message: 'LIST_HISTORY_UNAVAILABLE' })
    for (const listId of [amber, orange]) {
      const target = directory.find(item => item.id === listId)
      const scope = { ...who, listId, version: target.updated_at }
      await assert.rejects(deleteMailingList(listId, scope), { message: 'LIST_CHANGE_UNAVAILABLE' })
    }
    for (const item of [excluded, revised, joined.find(row => row.status === 'active' && row.id !== revised.id)]) {
      for (let retry = 0; retry < 2; retry++) {
        await assert.rejects(deleteMailingListRecord(item.id, { ...who, version: item.updated_at, listId: amber }),
          { message: 'LIST_CHANGE_UNAVAILABLE' })
      }
    }
  }
  const after = await fixture.from('mailing_list_records')
    .select('id,status,mailing_list_id,updated_at').eq('mailing_list_id', amber).order('id')
  assert.deepEqual(after.data, before.data)
  assert.equal((await labels(fixture)).data?.length, 1)

  note('saved exclusions and name after a fresh login')
  await fixture.access.signOut(session.access)
  const fresh = await fixture.access.signIn('owner')
  assert.ok(fresh.access !== session.access)
  const { db: reopened, owner: reopenedOwner } = await fixture.asCustomer(fresh.access)
  assert.equal(reopenedOwner, customer.owner)
  const saved = [...(await records(reopened, amber)).data, ...(await records(reopened, amber, 20)).data]
  assert.deepEqual(saved.map(row => row.id), joined.map(row => row.id))
  assert.equal((await labels(fixture)).data?.length, 1)
  assert.equal(saved.find(row => row.id === excluded.id).status, 'doNotContact')
  assert.equal(saved.find(row => row.id === editable.id).status, 'returnedMail')
  assert.equal(saved.find(row => row.id === editable.id).first_name, 'Edited')
  const reopenedDirectory = await readDirectory(reopened, reopenedOwner)
  assert.equal(reopenedDirectory.find(item => item.id === orange).name, 'Renamed')
  assert.deepEqual(reopenedDirectory.find(item => item.id === amber).tags, directory.find(item => item.id === amber).tags)
  assert.equal((await records(neighbor.db, orange)).count, 0)
  note('owner, neighbor, concurrent cancellation and queued work')
  await checkListJobs(fixture, fresh, other)
  await fixture.access.signOut(other.access)
  await fixture.access.signOut(fresh.access)
  console.log('Verified directory, isolated reads and edits, stale retries, persisted exclusions and background jobs.')
}

async function run() {
  const fixture = await openDirectoryDb()
  try { await verify(fixture) }
  finally {
    await fixture.close()
    console.log('Disposable list database cleanup verified.')
  }
}

run().catch(error => {
  const issue = String(error?.message ?? '')
  const location = error?.stack?.match(/private-lists-db\.mjs:\d+:\d+/)?.[0]
  const safe = /^(?:Disposable checkout database: Docker |Could not create a disposable account|Check the isolated|Use local Docker|Fictional sign-in|Verify disposable checkout cleanup)/
  console.error('Local list check failed during', stage, location ?? '', safe.test(issue) ? issue.slice(0,125) : 'Details withheld')
  process.exitCode = 1
})
