-- Keep deparsed auth.uid() calls and auth.users references schema qualified.
set search_path = public, extensions;
with rel as (select relname,oid,relrowsecurity from pg_class where relnamespace='public'::regnamespace and relkind in ('r','p')), items as (
 select 'tables' as k, relname::text as item, relrowsecurity::text as def from rel
 union all select 'columns', r.relname||'.'||a.attname, concat(format_type(a.atttypid,a.atttypmod),':',a.attnotnull,':',pg_get_expr(d.adbin,d.adrelid)) from rel r join pg_attribute a on r.oid=a.attrelid and a.attnum>0 and not a.attisdropped left join pg_attrdef d on r.oid=d.adrelid and a.attnum=d.adnum
 union all select 'policies', tablename||'.'||policyname,concat(permissive,roles::text,cmd,qual,with_check) from pg_policies where schemaname='public'
 union all select 'triggers',relname||'.'||tgname,pg_get_triggerdef(t.oid,true) from rel r join pg_trigger t on t.tgrelid=r.oid and not t.tgisinternal
 union all select 'grants',table_name::text,string_agg(grantee||':'||privilege_type,',' order by grantee,privilege_type) from information_schema.table_privileges where table_schema='public' and grantee in ('PUBLIC','anon','authenticated','service_role') group by table_name
 union all select 'functions',p.proname||'('||oidvectortypes(p.proargtypes)||')',pg_get_functiondef(p.oid) from pg_proc p where p.pronamespace='public'::regnamespace and p.prokind='f' and p.proname <> 'rls_auto_enable' and not exists(select 1 from pg_depend d where d.classid='pg_proc'::regclass and d.objid=p.oid and d.deptype='e')
 union all select 'constraints',relname||'.'||conname,pg_get_constraintdef(co.oid) from rel r join pg_constraint co on co.conrelid=r.oid
 union all select 'indexes',tablename||'.'||indexname,indexdef from pg_indexes where schemaname='public'
 union all select 'enums',t.typname::text,string_agg(e.enumlabel,',' order by e.enumsortorder) from pg_type t join pg_enum e on e.enumtypid=t.oid where t.typnamespace='public'::regnamespace group by t.typname
), agg as (select k,jsonb_object_agg(item,substr(encode(sha256(convert_to(replace(def,chr(13),''),'utf8')),'hex'),1,24)) as pairs from items group by k) select jsonb_object_agg(k,pairs) as meta from agg;
