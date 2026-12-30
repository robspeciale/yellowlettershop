-- Historical differences in the empty, disposable public schema only.
-- This reproduces observed policies for testing. It is never a production migration.
do $$ begin
  if current_database() <> 'yls_rehearsal' or current_setting('yls.fixture', true) is distinct from 'empty' then
    raise exception 'Disposable database required';
  end if;
end $$;
drop table public.user_designs;
alter table public.admin_audit_log enable row level security;
alter table public.pricing_change_log enable row level security;
alter table public.pricing_config enable row level security;
alter table public.proof_annotations enable row level security;
alter table public.user_credits enable row level security;
alter table public.user_notes enable row level security;
create type public.validation_status as enum ('pending','running','completed','failed');
alter table public.user_profiles add constraint user_profiles_user_id_key unique using index user_profiles_user_id_key;
create index idx_user_profiles_role on public.user_profiles(role);
create index idx_user_profiles_user_id on public.user_profiles(user_id);

drop policy "Users can delete own assets" on public.user_assets;
drop policy "Users can insert own assets" on public.user_assets;
drop policy "Users can update own assets" on public.user_assets;
drop policy "Users can view own and public assets" on public.user_assets;
drop policy "Users can view own profile" on public.user_profiles;
drop policy "Users can update own profile" on public.user_profiles;
drop policy "Users can insert own profile" on public.user_profiles;
create policy users_manage_own_profile on public.user_profiles for all
  using (auth.uid() = user_id) with check (auth.uid() = user_id);
-- Historical policy trusts mutable metadata. Flag this separately for remediation.
create policy admins_read_all_profiles on public.user_profiles for select using (
  auth.uid() = user_id or auth.jwt()->>'role' in ('admin','super_admin')
  or auth.jwt()->'user_metadata'->>'role' in ('admin','super_admin'));
create policy admins_manage_templates on public.design_templates for all using (
  exists (select 1 from public.user_profiles up where up.user_id = auth.uid()
    and up.role in ('admin','super_admin')));

create schema supabase_migrations;
create table supabase_migrations.schema_migrations (
  version text primary key, name text, statements text[], created_by text, idempotency_key text unique, rollback text[]
);
