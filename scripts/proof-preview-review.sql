-- Operator-only snapshot. Never expose names or emit the result to logs.
-- The final check takes short SHARE locks on the public tables named below.
with candidates as materialized (
  select f.name, split_part(f.name,'/',1) as account,
         replace(left(reverse(split_part(reverse(f.name),'/',1)),36),'-','') as marker,
         encode(sha256(convert_to(to_jsonb(f)::text,'UTF8')),'hex') as fingerprint
  from storage.objects f
  join storage.buckets b on b.id=f.bucket_id and b.public is false
  where b.id='design-previews'
    -- UUID uploads never overwrite. Stop if a browser role could gain any
    -- access outside the separately reviewed assets bucket policies.
    and (select relrowsecurity from pg_class where oid='storage.objects'::regclass)
    and not exists (
      select from pg_policies p where p.schemaname='storage' and p.tablename='objects'
        and (
          p.cmd='ALL'
          or (p.cmd<>'INSERT' and coalesce(p.qual,'') not in
            ('(bucket_id = ''assets''::text)','((bucket_id = ''assets''::text) AND (owner = auth.uid()))'))
          or (p.cmd in ('INSERT','UPDATE') and coalesce(p.with_check,'') not in
            ('(bucket_id = ''assets''::text)','((bucket_id = ''assets''::text) AND (owner = auth.uid()))'))
        )
    )
    and f.created_at >= timestamptz '2026-12-27 23:15:00Z'
    and f.updated_at >= f.created_at
    and greatest(f.created_at,f.updated_at,f.last_accessed_at) <= now() - interval '720 hours'
    and f.name ~ '^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}/(proofs/)?[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}\.pdf$'
    and f.user_metadata->>'yls_preview'='temporary-v1'
    and f.owner is null and nullif(f.owner_id,'') is null
    and f.id is not null and nullif(f.version,'') is not null
    and f.metadata->>'mimetype'='application/pdf'
    and nullif(f.metadata->>'eTag','') is not null
    and f.metadata->>'size' ~ '^[1-9][0-9]*$'
    and to_jsonb(f)->>'archived_at' is null
    and coalesce(to_jsonb(f)->>'is_delete_marker','false')='false'
    and coalesce(to_jsonb(f)->>'is_versioned','false')='false'
), protected_documents as (
  select to_jsonb(r)::text as body from public.orders r
  union all
  select to_jsonb(r)::text as body from public.order_drafts r
  union all
  select to_jsonb(r)::text as body from public.order_dispatches r
  union all
  select to_jsonb(r)::text as body from public.saved_designs r
  union all
  select to_jsonb(r)::text as body from public.system_templates r
  union all
  select to_jsonb(r)::text as body from public.design_templates r
  union all
  select to_jsonb(r)::text as body from public.user_assets r
  union all
  select to_jsonb(r)::text as body from public.short_link_tracking r
  union all
  select to_jsonb(r)::text as body from public.change_history r
  union all
  select to_jsonb(r)::text as body from public.data_snapshots r
  union all
  select to_jsonb(r)::text as body from public.mail_pieces r
  union all
  select to_jsonb(r)::text as body from public.campaigns r
  union all
  select to_jsonb(r)::text as body from public.vendor_status_callbacks r
  union all
  select to_jsonb(r)::text as body from public.proof_annotations r
  union all
  select to_jsonb(r)::text as body from public.asset_share_links r
  union all
  select to_jsonb(r)::text as body from public.background_jobs r
  union all
  select to_jsonb(r)::text as body from public.webhook_dead_letters r
  union all
  select to_jsonb(r)::text as body from public.webhook_events r
  union all
  select to_jsonb(r)::text as body from public.webhook_deliveries r
)
select c.name,c.fingerprint
from candidates c
where not exists (
  -- Unsaved references may still be in an active wizard. Ambiguous expiry holds.
  select from public.order_drafts d
  where (d.user_id is null or d.user_id::text=c.account)
    and (d.expires_at is null or d.expires_at > now())
)
and not exists (
  -- Search across owners and revisions, including old URLs, bare IDs and nested JSON.
  select from protected_documents p
  where strpos(replace(replace(lower(p.body),'%2d',''),'-',''),c.marker)>0
)
