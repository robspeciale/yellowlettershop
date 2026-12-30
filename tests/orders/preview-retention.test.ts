import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { exclusive, removePreview, reviewJournal } from '../../scripts/proof-preview-cleanup'
import { connectionSettings, snapshotQuery } from '../../scripts/proof-preview-session'
import { cleanPreviews, previewOptions, review, ReviewState, Scan } from '../../lib/orders/preview-retention'

const day = 86_400_000
const start = Date.UTC(2027, 4, 1)
const file = { name: `${randomUUID()}/proofs/${randomUUID()}.pdf`, fingerprint: '1'.repeat(64) }
const other = { name: `${randomUUID()}/${randomUUID()}.pdf`, fingerprint: '2'.repeat(64) }
const scan = (offset: number, candidates = [file]): Scan => ({ time: start + offset, private: true, candidates })
const week = 7 * day

function job() {
  const removed: string[] = []
  let record: ReviewState | undefined
  let hold = false
  let guard = false
  const run = {
    save(state: ReviewState) { record = JSON.parse(JSON.stringify(state)) },
    held: () => hold,
    async withGuard(action: (fresh: Scan) => Promise<void>) {
      guard = true
      try { await action(fresh) } finally { guard = false }
    },
    async removeOne(name: string) {
      assert.ok(guard)
      assert.ok(record?.pending)
      removed.push(name)
    },
  }
  let fresh: Scan
  return {
    run, removed, current: () => record, setHold(value: boolean) { hold = value },
    async check(inventory: Scan, again = inventory) {
      fresh = again
      return cleanPreviews(inventory, record, run)
    },
    async days(count = 7, candidates = [file]) {
      for (let i = 0; i < count; i++) await this.check(scan(i * day, candidates))
    },
  }
}

describe('Temporary preview retention', () => {
  it('checks the project, requires verified TLS and locks all reference tables only at removal', () => {
    const ref = 'abcdefghijklmnopqrst'
    const site = 'https://' + ref + '.supabase.co'
    const database = 'postgresql://postgres@db.' + ref + '.supabase.co:5432/postgres'
    const config = connectionSettings(site, database, 'fixture')
    assert.equal(config.PGSSLMODE, 'verify-full')
    assert.throws(() => connectionSettings(site, database.replace(ref, 'wrong'), 'fixture'))
    assert.throws(() => connectionSettings(site, database.replace('5432', '6543'), 'fixture'))
    const report = readFileSync('scripts/proof-preview-review.sql', 'utf8')
    assert.match(snapshotQuery(report, false), /begin read only;/)
    assert.doesNotMatch(snapshotQuery(report, false), /lock table/)
    const locked = snapshotQuery(report, true).match(/lock table (.*) in share mode nowait;/)?.[1].split(', ')
    assert.equal(locked?.length, 19)
    assert.ok(locked?.includes('public.orders') && locked.includes('public.order_drafts'))
    assert.throws(() => snapshotQuery(report.replace('public.orders ', 'public.order_drafts '), true))
  })

  it('reads signed state after restart, detects edits, respects holds and prevents concurrent workers', async () => {
    const directory = mkdtempSync(join(tmpdir(), 'yls-preview-'))
    try {
      const journal = () => reviewJournal(directory, Buffer.from('fixture'))
      await exclusive(directory, async () => {
        await assert.rejects(exclusive(directory, async () => { assert.fail('duplicate worker') }), /EEXIST/)
        journal().save(review(scan(0)))
      })
      assert.deepEqual(journal().read(), review(scan(0)))
      assert.equal(journal().held(file.fingerprint), false)
      writeFileSync(join(directory, file.fingerprint + '.hold'), '')
      assert.equal(journal().held(file.fingerprint), true)
      assert.equal(journal().held(other.fingerprint), false)
      writeFileSync(join(directory, 'PAUSE'), '')
      assert.equal(journal().held(other.fingerprint), true)
      const receipt = join(directory, 'review.json')
      writeFileSync(receipt, readFileSync(receipt, 'utf8').replace(file.fingerprint, other.fingerprint))
      assert.throws(() => journal().read(), /changed/)
    } finally { rmSync(directory, { recursive: true }) }
  })

  it('sends only the exact preview path to simulated storage and requires a matching receipt', async () => {
    const site = 'https://fictional.invalid'
    const abort = new AbortController()
    let calls = 0
    const remove = (name: string) => removePreview(site, 'fixture', name, abort.signal, async (url, options) => {
      calls++
      assert.equal(url, site + '/storage/v1/object/design-previews')
      assert.equal(options?.method, 'DELETE')
      assert.deepEqual(JSON.parse(String(options?.body)), { prefixes: [name] })
      return Response.json([{ bucket_id: 'design-previews', name: file.name }])
    })
    await remove(file.name)
    await assert.rejects(remove(other.name), /Verify original/)
    await assert.rejects(remove(file.name.replace('proofs/', 'proofs/order-')))
    abort.abort()
    await assert.rejects(remove(file.name))
    assert.equal(calls, 2)
  })

  it('requires marked, immutable uploads and keeps paths out of the local review file', async () => {
    assert.deepEqual(previewOptions, {
      contentType: 'application/pdf', upsert: false, metadata: { yls_preview: 'temporary-v1' },
    })
    const first = await job().check(scan(week))
    assert.equal(first.review[0].since, start + week)
    assert.ok(!JSON.stringify(first).includes(file.name))
  })

  it('starts review when observed and removes one matching version only after 168 more hours', async () => {
    const j = job()
    await j.days()
    await j.check(scan(week - 1))
    assert.equal(j.removed.length, 0)
    const after = await j.check(scan(week))
    assert.deepEqual(j.removed, [file.name])
    assert.deepEqual(after, { checked: start + week, review: [], pending: null, removed: 1 })
    await j.check(scan(week + 1, []))
    assert.equal(j.removed.length, 1)
  })

  it('rechecks every object and drops anything newly protected, missing or replaced', async () => {
    const j = job()
    await j.days(7, [file, other])
    const replacement = { ...file, fingerprint: 'a'.repeat(64) }
    const result = await j.check(scan(week, [file, other]), scan(week, [replacement]))
    assert.deepEqual(j.removed, [])
    assert.deepEqual(result.review, [{ fingerprint: replacement.fingerprint, since: start + week }])
    assert.equal((await j.check(scan(week + day))).review[0].since, start + week + day)
  })

  it('holds on a staff stop, a late review gap or a failed final query', async () => {
    const j = job()
    await j.days()
    j.setHold(true)
    await j.check(scan(week))
    j.setHold(false)
    j.run.withGuard = async () => { throw Error('busy') }
    await assert.rejects(j.check(scan(week + 1)), /busy/)
    const reset = await j.check(scan(week + 2 * day))
    assert.equal(reset.review[0].since, reset.checked)
    assert.deepEqual(j.removed, [])
  })

  it('rejects partial, duplicate, public, backwards and unsupported inventories', async () => {
    const j = job()
    await j.days()
    const bad = [
      { ...scan(week), private: false }, { time: start + week, private: true },
      scan(week, [file, file]), scan(week, [file, { ...other, name: file.name }]),
      scan(week, [{ ...file, name: file.name.replace('/proofs/', '/proofs/order-') }]),
      scan(week, [{ ...file, name: '../other.pdf' }]), scan(week, [{ ...file, name: 'vendor.csv' }]),
      scan(week - 2 * day),
    ]
    for (const value of bad) await assert.rejects(j.check(scan(week), value as Scan))
    assert.deepEqual(j.removed, [])
  })

  it('retains the stop on restart if the response or final record was lost', async () => {
    const j = job()
    await j.days()
    const remove = j.run.removeOne
    j.run.removeOne = async name => { await remove(name); throw Error('confirmation lost') }
    await assert.rejects(j.check(scan(week)), /confirmation lost/)
    const disk = JSON.parse(JSON.stringify(j.current()))
    assert.equal(disk.pending, file.fingerprint)
    assert.throws(() => review(scan(week + day, []), disk), /Reconcile/)
    await assert.rejects(cleanPreviews(scan(week + day), disk, j.run), /Reconcile/)
    assert.deepEqual(j.removed, [file.name])
  })

  it('cannot remove if the local checkpoint cannot be recorded', async () => {
    const j = job()
    await j.days()
    const save = j.run.save
    j.run.save = state => { if (state.pending) throw Error('disk unavailable'); save(state) }
    await assert.rejects(j.check(scan(week)), /disk unavailable/)
    assert.deepEqual(j.removed, [])
  })
})
