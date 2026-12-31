export function buildProfileFixture(readMigration: (name: string) => string, consolidated: string): string {
  const extractTable = (source: string, name: string): string => {
    const escapedName = name.replace(/\./g, '\\.')
    const table = source.match(new RegExp(`create table if not exists ${escapedName} \\([\\s\\S]*?\\n\\);`))?.[0]
    if (!table) throw new Error(`Missing fixture table: ${name}`)
    return table
  }
  const accessSchema = readMigration('20260614150000_access_control_schema.sql')
  return `
    ${readMigration('20260101000000_baseline_user_profiles.sql')}
    ${readMigration('20260328000004_user_management_tables.sql')}
    ${readMigration('20260613050000_user_profiles_stripe_customer.sql')}
    ${readMigration('20260615000000_user_profiles_full_name_bio.sql')}
    alter table public.user_profiles add column team_id uuid;
    -- Synthetic hosted/future fields prove the allowlist fails closed.
    alter table public.user_profiles add column roles text[];
    alter table public.user_profiles add column stripe_subscription_id text;
    alter table public.user_profiles add column subscription_plan text;
    alter table public.user_profiles add column subscription_status text;
    alter table public.user_profiles add column credit_balance numeric;
    ${readMigration('20260614120000_handle_new_user_profile.sql')}
    grant all on public.user_profiles to public, anon, authenticated;
    grant insert (role, team_id, stripe_customer_id), update (role, team_id, stripe_customer_id)
      on public.user_profiles to public, anon, authenticated;
    create extension if not exists "uuid-ossp";
    ${extractTable(consolidated, 'public.teams')}
    alter table public.teams add primary key (id);
    ${extractTable(accessSchema, 'public.resource_permissions')}
    ${extractTable(accessSchema, 'public.team_activity_log')}
    ${readMigration('20260616000000_team_members_invitations.sql')}
    ${readMigration('20260616000100_team_authority_helpers.sql')}
    ${readMigration('20260616000300_membership_rpcs.sql')}
    ${readMigration('20260616000350_team_tables_rls.sql')}
    grant select on public.team_members, public.team_invitations to authenticated;
  `
}
