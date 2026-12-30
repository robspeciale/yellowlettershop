-- A mailing exclusion is currently represented by the original non-active row.
-- Keep that evidence in place across imports, undo, status edits and cascading
-- deletes. Reconciliation requires operator review and a corrective migration.
create or replace function public.protect_mailing_exclusion()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
declare
  field text;
begin
  if tg_op = 'DELETE' then
    if old.status is distinct from 'active' then
      raise exception using errcode = '23514', message = 'Review the mailing exclusion before deleting this record or its list.';
    end if;
    return old;
  end if;

  if tg_op = 'UPDATE' then
    if old.status = 'active' and new.status = 'active' then return new; end if;
    if old.status is distinct from 'active' and new.status is distinct from old.status then
      raise exception using errcode = '23514', message = 'Review the mailing exclusion before changing its status.';
    end if;
    if row(new.id, new.mailing_list_id, new.address_line1, new.address_line2, new.city, new.state, new.zip_code)
       is distinct from
       row(old.id, old.mailing_list_id, old.address_line1, old.address_line2, old.city, old.state, old.zip_code) then
      raise exception using errcode = '23514', message = 'A mailing exclusion must keep its original address and list.';
    end if;
    -- Include the fallback keys used by dbRecordToAccuzip, while allowing changes
    -- to unrelated imported fields, contact names, notes and tags.
    foreach field in array array['address_line_1','address','address_line_2','city','state','zip','zipcode'] loop
      if new.additional_data -> field is distinct from old.additional_data -> field then
        raise exception using errcode = '23514', message = 'A mailing exclusion must keep its original address.';
      end if;
    end loop;
    if old.status is distinct from 'active' then return new; end if;
  end if;

  if new.status is distinct from 'active' then
    -- Serialize a new exclusion with changes to the owning list. A foreign key
    -- alone would allow a concurrent non-key update to created_by.
    perform 1 from public.mailing_lists
      where id = new.mailing_list_id and created_by is not null for share;
    if not found then
      raise exception using errcode = '23514', message = 'A mailing exclusion needs a list with an owner.';
    end if;
  end if;
  return new;
end
$$;

-- Look past row visibility to protect the full list, including for bulk imports.
create or replace function public.protect_mailing_exclusion_owner()
returns trigger
language plpgsql
security definer
set search_path = ''
as $$
begin
  if tg_op = 'TRUNCATE' then
    if exists (select 1 from public.mailing_list_records where status is distinct from 'active') then
      raise exception using errcode = '23514', message = 'Mailing exclusions require review before bulk removal.';
    end if;
    return null;
  end if;
  if exists (select 1 from public.mailing_list_records
             where mailing_list_id = old.id and status is distinct from 'active') then
    raise exception using errcode = '23514', message = 'Keep the original owner of a list with mailing exclusions.';
  end if;
  return new;
end
$$;

revoke all on function public.protect_mailing_exclusion() from public, anon, authenticated, service_role;
revoke all on function public.protect_mailing_exclusion_owner() from public, anon, authenticated, service_role;

create trigger protect_mailing_exclusion
before insert or update or delete on public.mailing_list_records
for each row execute function public.protect_mailing_exclusion();

create trigger protect_mailing_exclusion_owner
before update of created_by on public.mailing_lists
for each row when (old.created_by is distinct from new.created_by)
execute function public.protect_mailing_exclusion_owner();

create trigger protect_mailing_exclusion_truncate
before truncate on public.mailing_list_records
for each statement execute function public.protect_mailing_exclusion_owner();
