import { it } from 'mocha'
import { strict as assert } from 'node:assert'
import { CheckoutPostgresFixture, LIST, OTHER, OWNER, STRANGER } from './checkout-postgres-fixture'

const NEW_USER = '55555555-5555-4555-8555-555555555555'
const protectedChanges = [
  ['role', "'admin'"], ['roles', "array['super_admin']"], ['team_id', `'${LIST}'`],
  ['stripe_customer_id', "'cus_someone_else'"], ['account_status', "'active'"],
  ['stripe_subscription_id', "'sub_someone_else'"], ['subscription_plan', "'enterprise'"],
  ['subscription_status', "'active'"], ['credit_balance', '1000000'],
] as const

export function registerProfileCases(db: CheckoutPostgresFixture): void {
  it('denies profile role, team, customer, subscription, and credit forgery on insert or update', () => {
    for (const [column, value] of protectedChanges) {
      assert.throws(() => db.asRole('authenticated', OWNER,
        `update public.user_profiles set ${column} = ${value} where user_id = '${OWNER}'`), /42501/)
      assert.throws(() => db.asRole('authenticated', OWNER,
        `insert into public.user_profiles (user_id, ${column}) values ('${OWNER}', ${value})`), /42501/)
    }
    assert.equal(db.asRole('authenticated', OWNER, 'select public.is_super_admin()'), 'f')
  })

  it('does not grant profile table-wide writes or protected column writes through PUBLIC', () => {
    for (const role of ['anon', 'authenticated']) {
      assert.equal(db.sql(`select has_table_privilege('${role}', 'public.user_profiles', 'INSERT')
        or has_table_privilege('${role}', 'public.user_profiles', 'UPDATE')
        or has_table_privilege('${role}', 'public.user_profiles', 'DELETE')`), 'f')
      const names = protectedChanges.map(([column]) => `'${column}'`).join(',')
      assert.equal(db.sql(`select count(*) from pg_attribute
        where attrelid = 'public.user_profiles'::regclass and attname in (${names})
        and (has_column_privilege('${role}', attrelid, attnum, 'INSERT')
          or has_column_privilege('${role}', attrelid, attnum, 'UPDATE'))`), '0')
    }
    assert.throws(() => db.asRole('authenticated', OWNER,
      `update public.user_profiles set user_id = '${OTHER}' where user_id = '${OWNER}'`), /42501/)
    assert.throws(() => db.asRole('authenticated', OWNER, 'delete from public.user_profiles'), /42501/)
  })

  it('preserves owner profile reads and safe personal, business, and preference edits', () => {
    assert.throws(() => db.asRole('anon', OWNER, 'select * from public.user_profiles'), /42501/)
    assert.equal(db.asRole('authenticated', OWNER, 'select user_id from public.user_profiles'), OWNER)
    assert.equal(db.asRole('authenticated', OTHER, 'select user_id from public.user_profiles'), OTHER)
    assert.equal(db.asRole('authenticated', OWNER, `update public.user_profiles
      set first_name = 'Local', last_name = 'Test', full_name = 'Local Test', phone = '555-0100',
        bio = 'Fixture', company_name = 'Fixture', job_title = 'Tester', street_address = '1 Test St',
        city = 'Test', state = 'NY', zip_code = '10001', country = 'US', avatar_url = '/fixture.png',
        timezone = 'UTC', settings = '{}', email_notifications = true, sms_notifications = false,
        marketing_emails = false where user_id = '${OWNER}' returning full_name`), 'Local Test')
    assert.equal(db.asRole('authenticated', OWNER, `with edited as (
      update public.user_profiles set full_name = 'Not allowed' where user_id = '${OTHER}' returning *)
      select count(*) from edited`), '0')
  })

  it('preserves safe own-profile creation without allowing role or owner assignment', () => {
    assert.equal(db.sql(`begin; delete from public.user_profiles where user_id = '${STRANGER}';
      set local role authenticated; set local request.jwt.claim.sub = '${STRANGER}';
      insert into public.user_profiles (user_id, first_name, full_name)
        values ('${STRANGER}', 'Safe', 'Safe Profile') returning role;
      rollback;`), 'user')
    assert.throws(() => db.sql(`begin; delete from public.user_profiles where user_id = '${STRANGER}';
      set local role authenticated; set local request.jwt.claim.sub = '${OWNER}';
      insert into public.user_profiles (user_id, first_name) values ('${STRANGER}', 'Forged'); rollback;`), /42501/)
  })

  it('keeps the real signup trigger and does not copy a role from signup metadata', () => {
    assert.equal(db.sql(`begin;
      insert into auth.users (id, email, raw_user_meta_data) values ('${NEW_USER}', 'signup@example.test',
        '{"first_name":"Signup","role":"super_admin","team_id":"${LIST}"}');
      select role || ':' || first_name || ':' || (team_id is null)::text
        from public.user_profiles where user_id = '${NEW_USER}'; rollback;`), 'user:Signup:true')
  })

  it('preserves trusted service-role profile and billing updates', () => {
    const assignments = protectedChanges.map(([column, value]) => `${column} = ${value}`).join(', ')
    assert.equal(db.asRole('service_role', OWNER, `update public.user_profiles set ${assignments}
      where user_id = '${OWNER}' returning role || ':' || stripe_customer_id`), 'admin:cus_someone_else')
  })

  it('preserves real team creation, invitation, and removal RPC profile updates', () => {
    assert.equal(db.asRole('authenticated', OWNER, `
      do $$ declare tid uuid; begin
        tid := public.create_team_and_owner('Local fixture');
        perform public.invite_member(tid, 'other@example.test', 'member', 'unused-fixture-token');
      end $$;
      select count(*) from public.team_members where team_id =
        (select team_id from public.user_profiles where user_id = '${OWNER}')`), '2')
    assert.equal(db.asRole('authenticated', OWNER, `
      do $$ declare tid uuid; begin
        tid := public.create_team_and_owner('Local fixture');
        perform public.invite_member(tid, 'other@example.test', 'member', 'unused-fixture-token');
        perform public.remove_member(tid, '${OTHER}');
      end $$;
      select count(*) from public.team_members where team_id =
        (select team_id from public.user_profiles where user_id = '${OWNER}')`), '1')
  })
}
