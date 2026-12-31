import { execFileSync, spawnSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { strict as assert } from 'node:assert'
import { buildProfileFixture } from './checkout-profile-fixture'

export const OWNER = '11111111-1111-4111-8111-111111111111'
export const OTHER = '22222222-2222-4222-8222-222222222222'
export const STRANGER = '33333333-3333-4333-8333-333333333333'
export const LIST = '44444444-4444-4444-8444-444444444444'
export const DIGEST = 'a'.repeat(64)

const projectRoot = resolve(__dirname, '../..')
export const migration = readFileSync(
  resolve(projectRoot, 'supabase/migrations/20260830000000_checkout_integrity.sql'), 'utf8',
)
const sqlFile = (name: string): string => readFileSync(
  resolve(projectRoot, 'supabase/migrations', name), 'utf8',
)

// A focused fake-data schema, not a replay of the full migration chain.
// Use the current repository definitions for all three protected tables.
const consolidated = sqlFile('20260613000000_consolidate_db1_model.sql')
const ordersTable = consolidated.match(/create table if not exists public\.orders \([\s\S]*?\n\);/)?.[0]
if (!ordersTable) throw new Error('The consolidated orders fixture was not found')

export const setupSql = `
create role anon nologin;
create role authenticated nologin;
create role service_role nologin bypassrls;
create schema auth;
create function auth.uid() returns uuid language sql stable as $$
  select nullif(current_setting('request.jwt.claim.sub', true), '')::uuid;
$$;
grant usage on schema auth, public to anon, authenticated, service_role;
create table auth.users (id uuid primary key, email text, raw_user_meta_data jsonb default '{}');
insert into auth.users (id, email) values ('${OWNER}', 'owner@example.test'),
  ('${OTHER}', 'other@example.test'), ('${STRANGER}', 'stranger@example.test');
${buildProfileFixture(sqlFile, consolidated)}
create type order_status as enum ('draft', 'submitted', 'processing', 'failed');
${ordersTable}
alter table public.orders enable row level security;
create policy "Users can manage own orders" on public.orders for all to public
  using (created_by = auth.uid());
create policy "Users can manage their own orders" on public.orders for all to public
  using (created_by = auth.uid());
${sqlFile('20260328000002_pricing_tables.sql')}
${sqlFile('20260613040000_accuzip_validation_jobs.sql')}
grant all on public.pricing_config, public.orders, public.accuzip_validation_jobs
  to public, anon, authenticated;
grant update (unit_amount) on public.pricing_config to public, anon, authenticated;
grant insert (total_cost), update (total_cost, metadata) on public.orders
  to public, anon, authenticated;
grant insert (deliverable_count), update (deliverable_count, validated_records)
  on public.accuzip_validation_jobs to public, anon, authenticated;
insert into public.pricing_config (category, key, display_name, unit_amount, is_public, is_active)
values ('mail_piece','visible','Visible',45,true,true),
  ('mail_piece','private','Private',65,false,true),
  ('mail_piece','inactive','Inactive',75,true,false);
insert into public.accuzip_validation_jobs (user_id, status, deliverable_count)
values ('${OWNER}', 'completed', 10), ('${OTHER}', 'completed', 20);
insert into public.orders (created_by, total_cost, stripe_payment_intent_id)
values ('${OWNER}', 10, 'pi_legacy_duplicate'), ('${OTHER}', 20, 'pi_legacy_duplicate');
`

export class CheckoutPostgresFixture {
  private id: string | null = null
  private readonly name = `yls-checkout-sql-${randomUUID()}`

  async start(): Promise<void> {
    this.id = execFileSync('docker', [
      'run', '--detach', '--pull', 'never', '--network', 'none',
      '--name', this.name, '--label', 'yls.test=checkout-integrity',
      '--tmpfs', '/var/lib/postgresql/data:rw,nosuid,size=256m',
      '--env', 'POSTGRES_HOST_AUTH_METHOD=trust', 'postgres:17.11-bookworm',
    ], { encoding: 'utf8', timeout: 20000 }).trim()
    assert.match(this.id, /^[0-9a-f]{64}$/)
    const deadline = Date.now() + 20000
    while (Date.now() < deadline) {
      const ready = spawnSync('docker', ['exec', this.id, 'pg_isready', '-U', 'postgres'], {
        encoding: 'utf8', timeout: 5000,
      })
      if (ready.status === 0) return
      await new Promise((resolveWait) => setTimeout(resolveWait, 250))
    }
    throw new Error('The isolated checkout PostgreSQL fixture did not become ready')
  }

  sql(statement: string): string {
    assert.ok(this.id, 'The fixture must be running')
    const result = spawnSync('docker', [
      'exec', '-i', this.id, 'psql', '-X', '-q', '-A', '-t', '-U', 'postgres',
      '-d', 'postgres', '-v', 'ON_ERROR_STOP=1', '-v', 'VERBOSITY=sqlstate',
    ], { input: statement, encoding: 'utf8', timeout: 20000 })
    if (result.error) throw result.error
    if (result.status !== 0) throw new Error(result.stderr.trim() || 'PostgreSQL fixture command failed')
    return result.stdout.trim()
  }

  asRole(role: 'anon' | 'authenticated' | 'service_role', userId: string, statement: string): string {
    assert.match(userId, /^[0-9a-f-]{36}$/)
    return this.sql(`begin; set local role ${role};
      set local request.jwt.claim.sub = '${userId}'; ${statement}; rollback;`)
  }

  stop(): void {
    if (!this.id) return
    // Only remove the exact container created above, after checking its identity.
    const identity = execFileSync('docker', [
      'inspect', '--format', '{{.Id}} {{.Name}} {{index .Config.Labels "yls.test"}}', this.id,
    ], { encoding: 'utf8', timeout: 10000 }).trim()
    assert.equal(identity, `${this.id} /${this.name} checkout-integrity`)
    execFileSync('docker', ['rm', '--force', this.id], { encoding: 'utf8', timeout: 10000 })
    this.id = null
  }
}
