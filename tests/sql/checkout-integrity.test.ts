import { describe, it } from 'mocha'
import { strict as assert } from 'node:assert'
import { migration } from './checkout-postgres-fixture'

const sql = migration.replace(/--[^\n]*/g, '').replace(/\s+/g, ' ').toLowerCase()

describe('checkout integrity migration contract', () => {
  it('revokes every client table privilege, including PUBLIC grants', () => {
    assert.match(sql, /revoke all privileges on table public\.pricing_config, public\.accuzip_validation_jobs, public\.orders from public, anon, authenticated/)
    assert.doesNotMatch(sql, /grant (?:all|insert|update|delete|truncate)(?: privileges)? on (?:table )?public\./)
  })

  it('keeps service writes and only owner or public-price client reads', () => {
    assert.match(sql, /grant select, insert, update, delete on table public\.pricing_config, public\.accuzip_validation_jobs, public\.orders to service_role/)
    assert.match(sql, /for select to anon, authenticated using \(is_public is true and is_active is true\)/)
    assert.match(sql, /for select to authenticated using \(user_id = \(select auth\.uid\(\)\)\)/)
    assert.match(sql, /for select to authenticated using \(created_by = \(select auth\.uid\(\)\)\)/)
    for (const policy of ['accuzip_jobs_owner_all', 'users can manage own orders', 'users can manage their own orders']) {
      assert.ok(sql.includes(`drop policy if exists "${policy}"`))
    }
  })

  it('adds nullable evidence without defaults, data backfills, or broad DDL', () => {
    assert.match(sql, /add column if not exists checkout_version integer/)
    assert.doesNotMatch(sql, /checkout_version integer (?:default|not null)/)
    assert.doesNotMatch(sql, /(?:update|insert into|delete from|truncate|drop table|drop column) public\./)
    assert.doesNotMatch(sql, /alter default privileges|security definer|create (?:or replace )?function/)
  })

  it('isolates new payment uniqueness and blocks legacy campaign delete cascades for new receipts', () => {
    assert.match(sql, /create unique index if not exists orders_checkout_v1_payment_intent_unique on public\.orders \(stripe_payment_intent_id\) where checkout_version = 1/)
    assert.match(sql, /stripe_payment_intent_id is not null/)
    assert.match(sql, /and campaign_id is null/)
    assert.match(sql, /when checkout_version is null then source_kind is null and source_list_id is null and source_digest is null and validation_mode is null/)
  })

  it('allows only safe self-service profile columns and preserves signup through server code', () => {
    assert.match(sql, /revoke all privileges on table public\.user_profiles from public, anon, authenticated/)
    const grants = [...sql.matchAll(/grant (insert|update) \(([^)]+)\) on public\.user_profiles to authenticated/g)]
    assert.equal(grants.length, 2)
    for (const [, action, columns] of grants) {
      assert.match(columns, /first_name/)
      assert.match(columns, /email_notifications/)
      assert.doesNotMatch(columns, /\b(?:id|role|roles|team_id|stripe_customer_id|account_status|subscription_plan|credit_balance)\b/)
      if (action === 'update') assert.doesNotMatch(columns, /\buser_id\b/)
    }
    assert.match(sql, /grant select, insert, update, delete on table public\.user_profiles to service_role/)
  })
})
