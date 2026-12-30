// A narrow, disposable checkout fixture. Never read an application database,
// inject a hosted migration receipt, or use a configured payment provider.
import assert from 'node:assert/strict'
import { spawn } from 'node:child_process'
import { readFile } from 'node:fs/promises'

export async function paymentTables() {
  const sql = async name => (await readFile(new URL('../../supabase/migrations/' + name + '.sql', import.meta.url),
    'utf8')).replaceAll('\r\n', '\n')
  const normalized = await sql('20260613000000_consolidate_db1_model')
  const payment = await sql('20261213042809_protect_customer_checkout')
  const statuses = await sql('20260801020000_dispatch_uniqueness_and_payment_status')
  const one = (text, pattern) => {
    const matches = text.match(pattern)
    assert.equal(matches?.length, 1, 'Review the isolated payment schema boundary')
    return matches[0]
  }
  return [
    'set role postgres; set search_path = public, extensions;',
    await sql('20260101000000_baseline_user_profiles'),
    await sql('20260613050000_user_profiles_stripe_customer'),
    one(normalized, /^do .*create type public\.order_status as enum .*$/gm),
    one(normalized, /^create table if not exists public\.orders \(\n[^;]+\n\);/gm),
    one(normalized, /^do .*alter table public\.orders add constraint orders_pkey .*$/gm),
    await sql('20260801000000_orders_refund_columns'),
    one(statuses, /^alter table public\.orders add constraint orders_payment_status_check[^;]+;/gm),
    one(payment, /^create unique index if not exists orders_unique_stripe_payment_intent[^;]+;/gm),
    await sql('20261214173805_protect_payment_operations'),
    await sql('20261215190229_checkout_hold_charge'),
    await sql('20261229185816_protect_pending_checkout'),
  ].join('\n')
}

// Called only with the ID and temporary password generated in the isolated
// Docker fixture. The existing rollback exercise needs one continuous session.
export async function paymentSession(sql, container, password) {
  assert.match(container, /^[a-f0-9]{64}$/)
  await sql(await paymentTables())
  const session = spawn('docker', ['--context', 'desktop-linux', 'exec', '-i', '-e', 'PGPASSWORD', container,
    'psql', '-XqAtw', '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=terse', '-U', 'supabase_admin', '-d', 'postgres'],
  { windowsHide: true, stdio: ['pipe', 'pipe', 'inherit'], env: { ...process.env, PGPASSWORD: password } })
  return session
}
