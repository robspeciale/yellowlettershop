// Project the installed June list definitions into a new, isolated database.
// No pending grants or profile-policy migrations. Do not apply this script to a saved database.
import { readFile } from 'node:fs/promises'

const read = async name => (await readFile(new URL('../../supabase/migrations/' + name, import.meta.url), 'utf8'))
  .replaceAll('\r\n', '\n')
function block(text, start, end, include = true) {
  const begin = text.indexOf(start)
  const stop = text.indexOf(end, begin + start.length)
  if (begin < 0 || stop < 0) throw Error('Check the isolated list schema')
  return text.slice(begin, include ? stop + end.length : stop)
}

export async function directorySchema() {
  const base = await read('20260613000000_consolidate_db1_model.sql')
  const access = await read('20260614150000_access_control_schema.sql')
  const privateLists = await read('20260613010000_fix_rls_pii.sql')
  const resources = await read('20260616000400_enforce_grants_resource_rls.sql')
  const columns = ['tags', 'mailing_list_tags', 'mailing_list_versions'].map(name =>
    block(base, 'create table if not exists public.' + name + ' (', '\n);'))
  const lines = base.split('\n')
  function line(match) {
    const found = lines.filter(text => text.includes(match))
    if (found.length !== 1) throw Error('Check the isolated list definition for ' + match)
    return found[0]
  }
  const constraints = [
    'tags_pkey', 'mailing_list_tags_pkey', 'mailing_list_versions_pkey',
    'mailing_list_records_mailing_list_id_fkey', 'mailing_list_tags_mailing_list_id_fkey',
    'mailing_list_tags_tag_id_fkey', 'mailing_list_versions_mailing_list_id_fkey',
  ].map(name => line('add constraint ' + name + ' '))
  const tables = ['mailing_lists', 'mailing_list_records', 'tags', 'mailing_list_tags', 'mailing_list_versions']
  const visibility = tables.map(table => line('alter table public.' + table + ' enable row level security;'))
  const policies = lines.filter(text => text.startsWith('create policy ') &&
    tables.some(table => text.includes(' on public.' + table + ' '))).map(start => {
      const i = base.indexOf(start)
      return base.slice(i, base.indexOf(';', i) + 1)
    })
  if (!policies.length || policies.some(text => !text.endsWith(';'))) throw Error('Check the isolated list policies')
  return [
    await read('20260101000000_baseline_user_profiles.sql'),
    line('alter table public.user_profiles add column if not exists team_id uuid;'),
    ...columns, ...constraints,
    await read('20260614140000_tags_enhanced_columns.sql'),
    ...visibility, ...policies,
    block(base, 'create table if not exists background_jobs (', '-- writes go through the service role only', false),
    block(privateLists, 'drop policy if exists "Users can view their own mailing lists"', '-- mail_pieces:', false),
    await read('20260613070000_mailing_list_audit_log.sql'),
    block(base, 'CREATE OR REPLACE FUNCTION public.create_audit_log_entry()', '$function$;'),
    block(base, 'CREATE OR REPLACE FUNCTION public.update_updated_at_column()', '$function$;'),
    line('CREATE TRIGGER create_audit_log_trigger '),
    line('CREATE TRIGGER update_mailing_list_records_updated_at '),
    line('CREATE TRIGGER update_mailing_lists_updated_at '),
    block(access, 'create table if not exists public.resource_permissions (', 'using (user_id = auth.uid() or granted_by = auth.uid());'),
    await read('20260616000100_team_authority_helpers.sql'),
    block(resources, 'drop policy if exists "Team members can view team mailing lists"',
      "or public.my_resource_permission('mailing_list', id::text, team_id) = 'edit');"),
    await read('20260616000600_resource_permission_wildcard.sql'),
  ].join('\n')
}
