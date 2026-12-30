-- Separate profile privacy correction. Apply as a single transaction with its receipt.
-- Never rewrite old migrations. Accept the known historical and fresh-install policies.
alter table public.user_profiles enable row level security;
do $guard$
begin
  if exists (
    select 1 from pg_catalog.pg_policies
    where schemaname = 'public' and tablename = 'user_profiles'
      and policyname not in ('admins_read_all_profiles', 'users_manage_own_profile',
        'Users can view own profile', 'Users can insert own profile', 'Users can update own profile')
  ) then
    raise exception 'Review unexpected profile policies before proceeding';
  end if;
end $guard$;

-- User-managed fields only. An owner cannot assign a role, transfer a profile,
-- reactivate an account, set billing/team links or delete and recreate a privileged row.
revoke all on public.user_profiles from public, anon, authenticated;
grant select on public.user_profiles to authenticated;
grant insert (user_id, first_name, last_name, full_name, phone, avatar_url, bio, timezone, settings,
  company_name, job_title, street_address, city, state, zip_code, country,
  email_notifications, sms_notifications, marketing_emails)
  on public.user_profiles to authenticated;
grant update (first_name, last_name, full_name, phone, avatar_url, bio, timezone, settings,
  company_name, job_title, street_address, city, state, zip_code, country,
  email_notifications, sms_notifications, marketing_emails)
  on public.user_profiles to authenticated;

-- A private, caller-bound lookup avoids recursive profile policies. The unique
-- user_id index covers it. Only an active platform role permits cross-user reads.
create schema yls_profile_access;
revoke all on schema yls_profile_access from public, anon, authenticated, service_role;
grant usage on schema yls_profile_access to authenticated;
create function yls_profile_access.can_read_profiles()
returns boolean language sql stable security definer set search_path = '' as $fn$
  select exists (
    select 1 from public.user_profiles p
    where p.user_id = auth.uid() and p.account_status = 'active'
      and p.role in ('admin', 'super_admin')
  );
$fn$;
revoke all on function yls_profile_access.can_read_profiles() from public, anon, authenticated, service_role;
grant execute on function yls_profile_access.can_read_profiles() to authenticated;

drop policy if exists admins_read_all_profiles on public.user_profiles;
drop policy if exists users_manage_own_profile on public.user_profiles;
drop policy if exists "Users can view own profile" on public.user_profiles;
drop policy if exists "Users can insert own profile" on public.user_profiles;
drop policy if exists "Users can update own profile" on public.user_profiles;

create policy profile_read on public.user_profiles for select to authenticated
  using (user_id = (select auth.uid()) or (select yls_profile_access.can_read_profiles()));
create policy profile_insert on public.user_profiles for insert to authenticated
  with check (user_id = (select auth.uid()) and role = 'user' and account_status = 'active'
    and team_id is null and stripe_customer_id is null);
create policy profile_update on public.user_profiles for update to authenticated
  using (user_id = (select auth.uid())) with check (user_id = (select auth.uid()));
