-- Temporary PostgreSQL 17 cluster only. Do not apply to Supabase or a shared server.
\getenv service_password PAF_LOCAL_SECRET
begin;
do $$
begin
  if current_user <> 'paf_initializer' or current_database() <> 'postgres'
    or current_setting('cluster_name') <> 'yls_paf_fictional'
    or inet_server_addr() <> '127.0.0.1'::inet then
    raise exception 'Expected an isolated PAF simulation';
  end if;
end $$;
create role paf_service login password :'service_password' nosuperuser nocreatedb nocreaterole;
create schema paf_local;
revoke all on schema paf_local from public;
grant usage on schema paf_local to paf_service;
create table paf_local.snapshots (
  name text primary key check (name ~ '^[a-zA-Z0-9_.:-]{1,80}$'),
  revision bigint not null check (revision between 1 and 9007199254740991),
  sealed text not null check (length(sealed) >= 40 and sealed ~ '^[A-Za-z0-9+/]+={0,2}$')
);
-- Only the YLS service connects. App identities and teams have no SQL credentials.
grant select, insert, update (revision, sealed) on paf_local.snapshots to paf_service;
commit;
