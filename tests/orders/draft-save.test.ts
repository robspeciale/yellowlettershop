import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { describe, it } from 'mocha'
import { captureDraft, DraftChanged, DraftWriter, SaveUnconfirmed } from '@/lib/orders/draft-save'
import type { OrderState } from '@/types/orders'

const at = (n: number) => new Date(Date.UTC(2026, 11, n)).toISOString()
const edited = () => ({
  step: 1, listData: { useMailingData: true, manualRecords: [
    { first_name: 'River', last_name: 'Example', address_line_1: '123 Paper Lane', city: 'Town', state: 'MA', zip_code: '01234' },
    { first_name: 'Ember', last_name: 'Example', address_line_1: '456 Paper Lane', city: 'Town', state: 'MA', zip_code: '01234' },
  ] }, createdAt: new Date(at(1)), updatedAt: new Date(at(2)),
}) as OrderState

type ResponseFactory = () => Response
function harness(...responses: ResponseFactory[]) {
  const id = randomUUID(), writes: { orderId?: string; creationId?: string; expectedUpdate?: string }[] = []
  const events: string[] = [], registered: string[] = []
  const writer = new DraftWriter()
  const stop = new AbortController()
  const send = async (path: string, options?: RequestInit) => {
    if (options?.method === 'POST') {
      assert.equal(path, '/api/orders/drafts')
      writes.push(JSON.parse(String(options.body)))
      events.push('save')
    } else {
      assert.equal(path, '/api/orders/drafts/' + (registered[0] ?? id))
      assert.equal(options?.cache, 'no-store')
      events.push('read')
    }
    const action = responses.shift()
    if (!action) throw Error('Unexpected transfer')
    return action()
  }
  const save = (retry = false, fresh = false, payload = captureDraft(edited())) =>
    writer.save({ signal: stop.signal, request: send }, fresh ? {} : { id, revision: at(2) }, payload, retry,
      created => registered.push(created))
  return { id, registered, events, writes, save, stop }
}
const lost = (): Response => { throw Error('Offline') }
const unavailable = () => new Response(null, { status: 503 })
const missing = () => new Response(null, { status: 404 })
const state = captureDraft(edited())
const copy = (orderState: object, updatedAt = at(3)) => () => Response.json({ orderState, updatedAt })

describe('Draft save interruption', () => {
  it('preserves nested data and normalizes dates without saving approval or payment', () => {
    const source = edited()
    const snapshot = captureDraft({ ...source, approval: {} as OrderState['approval'], payment: {} as OrderState['payment'] })
    source.listData!.manualRecords![0].first_name = 'Changed'
    assert.equal(snapshot.listData!.manualRecords![0].first_name, 'River')
    assert.equal(snapshot.approval, undefined)
    assert.equal(snapshot.payment, undefined)
    assert.equal(snapshot.createdAt, at(1))
  })

  for (const [name, fail] of Object.entries({
    offline: lost, unavailable, malformed: () => new Response('{'),
    wrong: () => Response.json({ orderId: randomUUID(), updatedAt: at(3) }),
    partial: () => Response.json({ updatedAt: at(3) }),
  })) {
    it('reconciles a ' + name + ' update receipt from reordered JSONB', async () => {
      const test = harness(fail, copy(Object.fromEntries(Object.entries(state).reverse())))
      assert.deepEqual(await test.save(), { orderId: test.id, updatedAt: at(3) })
      assert.deepEqual(test.events, ['save', 'read'])
      assert.deepEqual(test.registered, [])
      assert.equal(test.writes[0].expectedUpdate, at(2))
    })
  }

  for (const [name, answer] of Object.entries({
    step: copy({ ...state, step: 2 }),
    changed: copy({ ...state, listData: { useMailingData: false } }),
    reordered: copy({ ...state, listData: { ...state.listData, manualRecords: [...state.listData!.manualRecords!].reverse() } }),
    older: copy(state, at(1)),
    submitted: () => Response.json({ submittedOrderId: randomUUID() }),
    unchanged: copy(state, at(2)), expired: missing, failed: unavailable, interrupted: lost,
    locked: () => new Response(null, { status: 409 }),
  })) {
    it('withholds the receipt and stops queued saves after a ' + name + ' lookup', async () => {
      const test = harness(lost, answer)
      await assert.rejects(test.save(), e => e instanceof DraftChanged || e instanceof SaveUnconfirmed)
      await assert.rejects(test.save(), SaveUnconfirmed)
      assert.deepEqual(test.events, ['save', 'read'])
    })
  }

  it('retries a missing creation only by explicit request and with the same ID', async () => {
    const test = harness(lost, unavailable, missing, (): Response => Response.json({ orderId: test.registered[0], updatedAt: at(4) }))
    await assert.rejects(test.save(false, true), SaveUnconfirmed)
    await assert.rejects(test.save(false, true), SaveUnconfirmed)
    const result = await test.save(true, true)
    assert.deepEqual(test.events, ['save', 'read', 'read', 'save'])
    assert.deepEqual(test.registered, [result.orderId])
    assert.deepEqual(test.writes.map(w => w.creationId), [result.orderId, result.orderId])
    assert.ok(test.writes.every(w => w.orderId === undefined))
  })

  it('recognizes the first commit on a later read and avoids a repeat write', async () => {
    const test = harness(lost, unavailable, copy(state))
    await assert.rejects(test.save(false, true), SaveUnconfirmed)
    assert.deepEqual(await test.save(true, true), { orderId: test.registered[0], updatedAt: at(3) })
    assert.deepEqual(test.events, ['save', 'read', 'read'])
  })

  it('updates newer edits against the recovered revision only', async () => {
    const test = harness(lost, unavailable, copy(state), (): Response => Response.json({ orderId: test.registered[0], updatedAt: at(4) }))
    await assert.rejects(test.save(false, true), SaveUnconfirmed)
    const next = edited()
    next.listData!.manualRecords![0].first_name = 'Later'
    await test.save(true, true, captureDraft(next))
    assert.deepEqual(test.events, ['save', 'read', 'read', 'save'])
    assert.equal(test.writes[1].orderId, test.registered[0])
    assert.equal(test.writes[1].expectedUpdate, at(3))
    assert.equal(test.writes[1].creationId, undefined)
  })

  it('holds a conflicting revision and never retries through a newer customer edit', async () => {
    const test = harness(() => new Response(null, { status: 409 }), copy({ ...state, step: 2 }))
    await assert.rejects(test.save(), DraftChanged)
    await assert.rejects(test.save(true), DraftChanged)
    assert.deepEqual(test.events, ['save', 'read'])
  })

  it('rejects a frozen update receipt and requires the same original revision for an explicit retry', async () => {
    const test = harness((): Response => Response.json({ orderId: test.id, updatedAt: at(2) }), copy(state, at(2)),
      copy(state, at(2)), (): Response => Response.json({ orderId: test.id, updatedAt: at(4) }))
    await assert.rejects(test.save(), SaveUnconfirmed)
    await test.save(true)
    assert.deepEqual(test.writes.map(w => [w.orderId, w.expectedUpdate]), [[test.id, at(2)], [test.id, at(2)]])
  })

  it('stops on account loss during the interrupted lookup', async () => {
    const test = harness(lost, () => { test.stop.abort(); return copy(state)() })
    await assert.rejects(test.save(), { name: 'AbortError' })
    await assert.rejects(test.save(true), { name: 'AbortError' })
    assert.deepEqual(test.events, ['save', 'read'])
  })

  it('recovers the mounted wizard without losing edits on Back or designer navigation', function () {
    this.timeout(60000)
    const out = execFileSync(process.execPath, [
      '-r', './tests/setup/register.js', 'tests/orders/draft-save.fixture.tsx',
    ], { encoding: 'utf8', windowsHide: true, timeout: 50000, stdio: 'pipe' })
    assert.match(out, /Verified the original draft, queued edits, reload, navigation and account switch/)
  })
})
