# Run from the project root with PowerShell 7 and the local YLS stack running.
# Existing databases supply only the platform DDL that the stock image lacks.
# Application SQL runs in one new, network-isolated container with no host mounts.
param([switch]$BatchSetup)
$ErrorActionPreference = 'Stop'
$image = 'public.ecr.aws/supabase/postgres:17.6.1.095'
if ($BatchSetup) {
  # Check the local context before reading any platform metadata or starting
  # the disposable database. Child processes inherit the pinned context.
  if ($env:DOCKER_HOST -or ($env:DOCKER_CONTEXT -and $env:DOCKER_CONTEXT -ne 'desktop-linux')) {
    throw 'Use the local Docker Desktop context without host overrides.'
  }
  $activeContext = docker context show
  if ($LASTEXITCODE -ne 0 -or $activeContext -ne 'desktop-linux') { throw 'Local Docker Desktop required.' }
  $endpoint = docker context inspect desktop-linux -f '{{.Endpoints.docker.Host}}'
  if ($LASTEXITCODE -ne 0 -or $endpoint -ne 'npipe:////./pipe/dockerDesktopLinuxEngine') {
    throw 'Verify the local Docker engine before running the batch rehearsal.'
  }
}
$mapping = docker port supabase_db_yls 5432/tcp
if ($LASTEXITCODE -ne 0 -or !($mapping -match ':42441$')) { throw 'Check the local YLS database mapping.' }
$sourceImage = docker inspect --type container --format '{{.Config.Image}}' supabase_db_yls
if ($LASTEXITCODE -ne 0 -or $sourceImage -ne $image) { throw 'Review the YLS platform fixture for this PostgreSQL version.' }

function Get-YlsPlatformDefinitions([ValidateSet('storage','auth')] [string]$Schema) {
  $lines = docker exec supabase_db_yls pg_dump --schema-only --schema=$Schema --no-owner --no-privileges `
    --no-comments --no-security-labels --section=pre-data --section=post-data -U postgres -d postgres
  if ($LASTEXITCODE -ne 0) { throw "Could not read the local $Schema definitions." }
  foreach ($section in (($lines -join [char]10) -split '(?m)^-- Name: ')) {
    $index = $section.IndexOf([char]10)
    if ($index -ge 0) {
      $section.Substring($index + 1) -replace '(?m)^\\unrestrict.*$', ''
    }
  }
}

# Whitelist only empty platform tables and supporting definitions. Do not import project policies.
$sql = @('set role supabase_storage_admin; set search_path = public, extensions;')
foreach ($statement in Get-YlsPlatformDefinitions storage) {
  if ($statement -match '(?m)^CREATE TYPE storage\.buckettype |^CREATE TABLE storage\.(buckets|objects) \(' -or
      $statement -match '(?m)^ALTER TABLE ONLY storage\.(buckets|objects)\s+ADD CONSTRAINT [a-z_]+ PRIMARY KEY' -or
      $statement -match '(?m)^ALTER TABLE storage\.(buckets|objects) ENABLE ROW LEVEL SECURITY;') {
    $sql += $statement
  }
}
# The installed Storage service supplies these baseline privileges on the two empty tables.
$sql += 'grant select, insert, update, delete, truncate, references, trigger on storage.buckets,storage.objects to postgres with grant option;'
$sql += 'grant select, insert, update, delete, truncate, references, trigger on storage.buckets,storage.objects to authenticated, anon, service_role;'
$sql += 'reset role; set role supabase_auth_admin;'
foreach ($statement in Get-YlsPlatformDefinitions auth) {
  if ($statement -match '(?m)^CREATE FUNCTION auth\.(role|uid)\(\) RETURNS ') {
    # The stock image only reads individual claims. Installed Auth also supports the combined claims object.
    $sql += 'reset role;'
    $sql += ($statement -replace '(?m)^CREATE FUNCTION auth\.', 'CREATE OR REPLACE FUNCTION auth.')
    $sql += 'set role supabase_auth_admin;'
  } elseif ($statement -match '(?m)^CREATE TYPE auth\.aal_level |^CREATE TABLE auth\.sessions \(|^CREATE FUNCTION auth\.jwt\(\) RETURNS ') {
    $sql += $statement
  }
}
$sql += 'reset role; set role postgres;'
$sql += @'
do $$ begin
  if to_regclass('auth.sessions') is null or to_regclass('storage.buckets') is null
    or to_regclass('storage.objects') is null or to_regclass('public.orders') is not null then
    raise exception 'Expected empty application database with Auth and Storage prerequisites';
  end if;
end $$;
'@

$ordered = Get-ChildItem -LiteralPath 'supabase/migrations' -Filter '*.sql' | Sort-Object Name
$rollbackStart = '20261215062508_protect_mailing_exclusions.sql'
$batchFile = '20261227203914_shared_batch_reservations.sql'
$chargeFile = '20261215190229_checkout_hold_charge.sql'
if ($ordered[-7].Name -ne $rollbackStart -or
    $ordered[-6].Name -ne '20261215062702_mailing_list_grant_boundaries.sql' -or
    $ordered[-5].Name -ne $chargeFile -or
    $ordered[-4].Name -ne $batchFile -or
    $ordered[-3].Name -ne '20261228180819_checkout_reviews.sql' -or
    $ordered[-2].Name -ne '20261228191426_protect_profile_access.sql' -or
    $ordered[-1].Name -ne '20261229155853_track_pending_order_uploads.sql') {
  throw 'Review the rollback boundary before testing a different migration chain.'
}
foreach ($file in $ordered) {
  if ($file.Name -eq $rollbackStart) { $sql += 'begin;' }
  $ddl = Get-Content -LiteralPath $file.FullName -Raw
  if ($file.Name -ge $rollbackStart -and $ddl -match '(?im)^\s*(begin|commit|rollback)\s*;') {
    throw 'A migration would escape the rollback boundary.'
  }
  $sql += "\echo Checking $($file.Name)"
  $sql += $ddl
}

$assertions = Get-ChildItem -LiteralPath 'supabase/tests' -Filter '*.sql' | Sort-Object Name
if (!$assertions) { throw 'No SQL assertions found.' }
foreach ($file in $assertions) {
  # Older DO blocks roll back the whole transaction. Isolate each file with a savepoint instead.
  $case = (Get-Content -LiteralPath $file.FullName -Raw) -replace '(?im)^[ \t]+rollback;[ \t]*\r?$', ''
  if ($case -match '(?im)^\s*(begin|commit|rollback)\s*;') { throw "Review transaction handling in $($file.Name)" }
  $sql += "\echo Verifying $($file.Name)"
  $sql += 'savepoint isolated_assertion;'
  $sql += $case
  $sql += 'rollback to savepoint isolated_assertion; release savepoint isolated_assertion;'
}
$sql += 'create temporary view charge_review as'
$sql += Get-Content -LiteralPath 'scripts/order-review.sql' -Raw
$sql += @'
do $$
declare
  buyer uuid := gen_random_uuid();
  item uuid := gen_random_uuid();
  attempt uuid := gen_random_uuid();
  intent text := 'pi_' || item;
  charge text := 'ch_' || item;
  revision text := repeat('a',64);
begin
  insert into auth.users(id) values (buyer);
  insert into public.orders(id,created_by,status,payment_status,stripe_payment_intent_id,total_cost,amount_authorized,metadata)
    values (item,buyer,'submitted','authorized',intent,10,10,jsonb_build_object(
      'attempt_id',attempt,'charge_id',charge,'pricing_inputs',jsonb_build_object('quoteRevision',revision),
      'order_state',jsonb_build_object('payment',jsonb_build_object(
        'paymentIntentId',intent,'livemode',false,'quoteRevision',revision))));
  insert into public.checkout_attempts(id,draft_id,owner_id,order_id,intent_id,charge_id,quote_revision,amount_cents,capture_before)
    values (attempt,gen_random_uuid(),buyer,item,intent,charge,revision,1000,now()+interval '1 day');
  if exists(select from charge_review where reference=item and issue='payment_match_unknown') then
    raise exception 'A matching charge was incorrectly flagged';
  end if;
  update public.orders set metadata=metadata || '{"charge_id":"ch_changed"}'::jsonb where id=item;
  if not exists(select from charge_review where reference=item and issue='payment_match_unknown' and severity='urgent') then
    raise exception 'A changed charge did not trigger urgent review';
  end if;
end $$;
rollback;
do $$ begin
  if to_regprocedure('public.guard_mailing_list_authority()') is not null
     or to_regprocedure('public.protect_mailing_exclusion()') is not null
     or to_regprocedure('public.confirm_order_upload_scope()') is not null
     or exists(select from pg_constraint where conrelid='public.mailing_lists'::regclass
       and conname='pending_order_upload_is_inactive')
     or exists(select from pg_attribute where attrelid='public.checkout_attempts'::regclass
       and attname='charge_id' and not attisdropped) then
    raise exception 'The local protection migrations did not roll back';
  end if;
  if to_regclass('public.checkout_reviews') is not null then raise exception 'Checkout reviews survived rollback'; end if;
  if to_regnamespace('yls_batch') is not null then raise exception 'Batch schema survived rollback'; end if;
  if to_regnamespace('yls_profile_access') is not null then raise exception 'Profile guard survived rollback'; end if;
end $$;
'@
if ($BatchSetup) {
  # Return SQL only. The caller owns a newly created disposable test instance.
  # Keep both list migrations rolled back. Install just the payment prerequisite and batch schema there.
  $sql
  Get-Content -LiteralPath (Join-Path 'supabase/migrations' $chargeFile) -Raw
  Get-Content -LiteralPath (Join-Path 'supabase/migrations' $batchFile) -Raw
  return
}
$entry=@'
set -eu
export POSTGRES_PASSWORD="$(cat /proc/sys/kernel/random/uuid)" POSTGRES_USER=supabase_admin POSTGRES_DB=postgres
export PGPASSWORD="$POSTGRES_PASSWORD"
docker-entrypoint.sh postgres -D /etc/postgresql >/tmp/startup.log 2>&1 </dev/null &
pid=$!
for n in $(seq 1 75); do
  if pg_isready -h 127.0.0.1 -U postgres -d postgres -q && grep -q 'init process complete' /tmp/startup.log; then break; fi
  if ! kill -0 "$pid" 2>/dev/null; then echo 'Temporary PostgreSQL startup failed'; exit 2; fi
  sleep 1
done
export PGOPTIONS="-c client_min_messages=warning -c statement_timeout=30000"
psql -X -qAt -h 127.0.0.1 -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -f -
'@
$sql | docker run --pull never --rm --network none --tmpfs /var/lib/postgresql/data:rw,size=512m --entrypoint /bin/sh -i $image -c ($entry.Replace([string][char]13, ''))
if ($LASTEXITCODE -ne 0) {throw 'Isolated DB check stopped'}
Write-Output "Passed $($ordered.Count) migrations and $($assertions.Count) assertions. Protection changes rolled back."
