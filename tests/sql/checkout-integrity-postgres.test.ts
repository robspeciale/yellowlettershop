import { after, before, describe, it } from 'mocha'
import { strict as assert } from 'node:assert'
import {
  CheckoutPostgresFixture, DIGEST, LIST, OTHER, OWNER, STRANGER, migration, setupSql,
} from './checkout-postgres-fixture'
import { registerProfileCases } from './checkout-profile-cases'

// Explicit opt-in: the ordinary unit suite never starts a database or Docker.
const postgresSuite = process.env.YLS_CHECKOUT_SQL_TESTS === '1' ? describe : describe.skip

postgresSuite('checkout integrity in isolated PostgreSQL 17', function () {
  this.timeout(60000)
  const db = new CheckoutPostgresFixture()

  before(async () => {
    await db.start()
    db.sql(setupSql)
    db.sql(migration)
    db.sql(migration)
  })
  after(() => db.stop())

  it('applies twice without trusting old jobs or breaking legacy duplicate payments', () => {
    assert.equal(db.sql(`select count(*) from public.accuzip_validation_jobs
      where checkout_version is null and source_kind is null and source_list_id is null
      and source_digest is null and validation_mode is null`), '2')
    assert.equal(db.sql(`select count(*) from public.orders
      where checkout_version is null and stripe_payment_intent_id = 'pi_legacy_duplicate'`), '2')
  })

  it('allows only active public pricing to anonymous and authenticated clients', () => {
    for (const role of ['anon', 'authenticated'] as const) {
      assert.equal(db.asRole(role, OWNER, 'select key from public.pricing_config order by key'), 'visible')
    }
    assert.equal(db.asRole('service_role', OWNER, 'select count(*) from public.pricing_config'), '3')
  })

  it('denies anonymous access to jobs and orders', () => {
    for (const table of ['orders', 'accuzip_validation_jobs']) {
      assert.throws(() => db.asRole('anon', OWNER, `select * from public.${table}`), /42501/)
    }
  })

  it('allows each owner to read only their jobs and orders', () => {
    for (const [user, value] of [[OWNER, 10], [OTHER, 20]] as const) {
      assert.equal(db.asRole('authenticated', user,
        'select deliverable_count from public.accuzip_validation_jobs'), String(value))
      assert.equal(db.asRole('authenticated', user,
        'select total_cost::integer from public.orders'), String(value))
    }
    for (const table of ['orders', 'accuzip_validation_jobs']) {
      assert.equal(db.asRole('authenticated', STRANGER, `select count(*) from public.${table}`), '0')
    }
  })

  it('removes all inherited PUBLIC and explicit table or column write grants', () => {
    for (const role of ['anon', 'authenticated']) {
      for (const table of ['orders', 'accuzip_validation_jobs', 'pricing_config']) {
        for (const privilege of ['INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'TRIGGER', 'REFERENCES']) {
          assert.equal(db.sql(`select has_table_privilege('${role}', 'public.${table}', '${privilege}')`), 'f')
        }
        assert.equal(db.sql(`select count(*) from pg_attribute
          where attrelid = 'public.${table}'::regclass and attnum > 0 and not attisdropped
          and (has_column_privilege('${role}', attrelid, attnum, 'INSERT')
            or has_column_privilege('${role}', attrelid, attnum, 'UPDATE')
            or has_column_privilege('${role}', attrelid, attnum, 'REFERENCES'))`), '0')
      }
    }
  })

  it('denies forged prices, evidence, orders, metadata, deletes, and truncation', () => {
    const writes = [
      "update public.pricing_config set unit_amount = 1 where key = 'visible'",
      "insert into public.pricing_config (category,key,display_name) values ('mail_piece','fake','Fake')",
      `update public.accuzip_validation_jobs set deliverable_count = 1 where user_id = '${OWNER}'`,
      `insert into public.accuzip_validation_jobs (user_id, deliverable_count) values ('${OWNER}', 1)`,
      `update public.orders set total_cost = 0.01 where created_by = '${OWNER}'`,
      `update public.orders set metadata = '{"checkout":{"recordCount":1}}' where created_by = '${OWNER}'`,
      `insert into public.orders (created_by, total_cost) values ('${OWNER}', 0.01)`,
      'delete from public.orders', 'delete from public.accuzip_validation_jobs',
      'delete from public.pricing_config', 'truncate public.orders',
    ]
    for (const role of ['anon', 'authenticated'] as const) {
      for (const write of writes) assert.throws(() => db.asRole(role, OWNER, write), /42501/)
    }
  })

  it('preserves service-role inserts, updates, deletes, and private reads', () => {
    for (const table of ['orders', 'accuzip_validation_jobs', 'pricing_config']) {
      assert.equal(db.asRole('service_role', OWNER,
        `with changed as (delete from public.${table} returning *) select count(*) from changed`),
      table === 'pricing_config' ? '3' : '2')
    }
    assert.equal(db.asRole('service_role', OWNER, `
      insert into public.orders (created_by, total_cost) values ('${OWNER}', 30);
      update public.orders set total_cost = 40 where total_cost = 30;
      select total_cost::integer from public.orders where total_cost = 40`), '40')
    assert.equal(db.asRole('service_role', OWNER, `
      insert into public.accuzip_validation_jobs (user_id, deliverable_count) values ('${OWNER}', 30);
      update public.accuzip_validation_jobs set deliverable_count = 40 where deliverable_count = 30;
      select deliverable_count from public.accuzip_validation_jobs where deliverable_count = 40`), '40')
    assert.equal(db.asRole('service_role', OWNER, `
      insert into public.pricing_config (category,key,display_name,unit_amount,is_public)
        values ('mail_piece','service','Service',30,false);
      update public.pricing_config set unit_amount = 40 where key = 'service';
      select unit_amount from public.pricing_config where key = 'service'`), '40')
  })

  const jobInsert = (fields: string): string => `insert into public.accuzip_validation_jobs
    (user_id, checkout_version, source_kind, source_list_id, source_digest, validation_mode)
    values ('${OWNER}', ${fields})`

  it('accepts complete server provenance for saved and inline validation', () => {
    for (const mode of ['live', 'skipped_dev']) {
      for (const [kind, list] of [['saved_list', `'${LIST}'`], ['inline', 'null']]) {
        db.asRole('service_role', OWNER, jobInsert(`1, '${kind}', ${list}, '${DIGEST}', '${mode}'`))
      }
    }
  })

  it('rejects incomplete, inconsistent, malformed, or unknown provenance', () => {
    const invalid = [
      `1, null, null, null, null`,
      `2, 'inline', null, '${DIGEST}', 'live'`,
      `1, 'other', null, '${DIGEST}', 'live'`,
      `1, 'inline', '${LIST}', '${DIGEST}', 'live'`,
      `1, 'saved_list', null, '${DIGEST}', 'live'`,
      `1, 'inline', null, 'short', 'live'`,
      `1, 'inline', null, '${DIGEST}', null`,
      `1, 'inline', null, '${DIGEST}', 'unknown'`,
      `null, 'inline', null, '${DIGEST}', 'live'`,
    ]
    for (const fields of invalid) {
      assert.throws(() => db.asRole('service_role', OWNER, jobInsert(fields)), /23514/)
    }
  })

  it('allows one new receipt per payment without invalidating old duplicates', () => {
    const insert = `insert into public.orders (created_by, checkout_version, stripe_payment_intent_id)
      values ('${OWNER}', 1, 'pi_legacy_duplicate')`
    db.asRole('service_role', OWNER, insert)
    assert.throws(() => db.asRole('service_role', OWNER, `${insert}; ${insert}`), /23505/)
  })

  it('requires a payment ID and blocks campaign cascade links on new receipts only', () => {
    for (const fields of [`1, null, null`, `1, '', null`, `1, ' ', null`,
      `2, 'pi_unknown', null`, `1, 'pi_campaign', '${LIST}'`]) {
      assert.throws(() => db.asRole('service_role', OWNER,
        `insert into public.orders (checkout_version, stripe_payment_intent_id, campaign_id) values (${fields})`), /23514/)
    }
    db.asRole('service_role', OWNER, `insert into public.orders (campaign_id) values ('${LIST}')`)
  })

  registerProfileCases(db)
})
