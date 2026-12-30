// Fresh PostgreSQL 17 instance only. No application URLs, roles or credentials.
import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { setTimeout as delay } from 'node:timers/promises'
import { withDisposablePostgres } from '../../orders/disposable-postgres.mjs'

const require = createRequire(import.meta.url)
require('../../setup/register.js')
const { transferSlot } = require('@/lib/rate-limit/private-transfer')
const { counters } = require('./mock-counter')
const read = file => readFileSync(new URL('../../../supabase/migrations/' + file, import.meta.url), 'utf8')
const base = read('20260613000000_consolidate_db1_model.sql')
const start = base.indexOf('create table if not exists rate_limit_counters (')
const end = base.indexOf('-- Opportunistic cleanup', start)
assert.ok(start >= 0 && end > start)
const ddl = base.slice(start, end)
assert.ok(ddl.includes('create or replace function increment_rate_limit('))
assert.ok(ddl.includes('on conflict (key, window_start)'))
const guarded = read('20260613020000_rls_rate_limit_counters.sql')
assert.match(guarded, /alter table public\.rate_limit_counters enable row level security;/i)

await withDisposablePostgres(ddl + '\n' + guarded, async ({ sql, connect, restart }) => {
  const owner = randomUUID(), another = randomUUID()
  assert.equal(await sql("select relrowsecurity from pg_class where oid='public.rate_limit_counters'::regclass"), 't')
  // Ensure the chosen fixed window cannot roll over during the restart.
  const epoch = Number(await sql("select floor(extract(epoch from clock_timestamp()))"))
  const seconds = [86400, 45001, 41117].find(size => size - epoch % size > 180)
  assert.ok(seconds)
  const observed = []
  function client(label, loseReply = false, interval = seconds) {
    const { limits } = counters(2)
    return {
      ...limits, seconds: interval, timeoutMs: 20000,
      increment: async (key, window) => {
        assert.match(key, /^yls:original:(upload|read|permit|verify):[a-f0-9-]{36}$/)
        assert.ok(Number.isInteger(window) && window === interval)
        const statement = "select increment_rate_limit('" + key + "'," + window + ")"
        const count = Number(await sql(statement, label))
        observed.push(count)
        if (loseReply) throw Error('Simulated lost confirmation')
        return count
      },
    }
  }
  const claim = (limits, user = owner, action = 'upload') =>
    transferSlot(limits, user, action, new AbortController().signal)
  const blocker = connect('gate')
  blocker.input.write('begin; lock table rate_limit_counters in share mode;\n')
  const waitFor = async (statement, n) => {
    for (let i = 0; i < 60; i++) {
      if (Number(await sql(statement)) === n) return
      await delay(20)
    }
    assert.fail('Independent local workers did not reach the barrier')
  }
  let results
  try {
    await waitFor("select count(*) from pg_locks where relation='rate_limit_counters'::regclass and mode='ShareLock' and granted", 1)
    results = Array.from({ length: 4 }, (_, i) => claim(client('client-' + i)))
    await waitFor("select count(*) from pg_locks where relation='rate_limit_counters'::regclass and not granted", 4)
  } finally {
    blocker.input.end('commit;\n')
    await blocker.result
  }
  assert.deepEqual((await Promise.all(results)).sort(), ['allowed', 'allowed', 'exhausted', 'exhausted'])
  assert.deepEqual(observed.sort(), [1, 2, 3, 4])
  assert.equal(await claim(client('owner-two'), another), 'allowed')
  assert.equal(await claim(client('read'), owner, 'read'), 'allowed')
  assert.equal(await claim(client('missing', true), owner, 'verify'), 'unavailable')
  await restart()
  assert.equal(await claim(client('restored')), 'exhausted')
  assert.equal(await claim(client('other'), another), 'allowed')
  assert.equal(await claim(client('verify'), owner, 'verify'), 'allowed')
  assert.equal(await claim(client('retry'), owner, 'verify'), 'exhausted')
  assert.deepEqual(observed.slice(4), [1, 1, 1, 5, 2, 2, 3])
  assert.equal(await sql('select count(*) from rate_limit_counters'), '4')
  // Exercise two time windows with the database clock and a fresh identity.
  const later = randomUUID()
  const short = client('short', false, 1)
  assert.equal(await claim(short, later), 'allowed')
  await sql('select pg_sleep(1.05)')
  assert.equal(await claim(short, later), 'allowed')
  assert.deepEqual(observed.slice(-2), [1, 1])
  assert.equal(await sql('select count(*) from rate_limit_counters'), '6')
  console.log('Verified four waiting writers, two slots, owner and action isolation, lost reply, restart and expiry')
})
