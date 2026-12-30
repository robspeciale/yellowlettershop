# PowerShell 7. No host mounts, network or real database connection.
$ErrorActionPreference = 'Stop'
if ($env:DOCKER_HOST -or ($env:DOCKER_CONTEXT -and $env:DOCKER_CONTEXT -ne 'desktop-linux')) {
  throw 'Use local Docker Desktop without host overrides.'
}
$endpoint = docker context inspect desktop-linux -f '{{.Endpoints.docker.Host}}'
if ($LASTEXITCODE -ne 0 -or $endpoint -ne 'npipe:////./pipe/dockerDesktopLinuxEngine') {
  throw 'Check local Docker Desktop.'
}
$review = Get-Content -Raw -LiteralPath "$PSScriptRoot/../../scripts/proof-preview-review.sql"
$fixture = Get-Content -Raw -LiteralPath "$PSScriptRoot/preview-retention.sql"
$now = "timestamptz '2027-05-01T00:00:00Z'"
$sql = $fixture.Replace('-- INCLUDE REVIEW QUERY',$review.Replace('now()', $now))
# Exercise the same final transaction that the maintenance client sends. This
# second session would otherwise have no application tables after rollback.
$guard = node -r ./tests/setup/register.js -e "const {snapshotQuery}=require('./scripts/proof-preview-session');console.log(snapshotQuery(require('fs').readFileSync('scripts/proof-preview-review.sql','utf8'),true))"
if ($LASTEXITCODE -ne 0) {throw 'Could not build the guarded scan.'}
$setup = $sql.Substring(0,$sql.IndexOf('create temporary view preview_report'))
$sql += [Environment]::NewLine + $setup + @'
grant select,update on all tables in schema public to postgres;
grant select on storage.buckets,storage.objects to postgres;
commit;
set role postgres;
'@
$sql += [Environment]::NewLine + (($guard -join [char]10).Replace('now()', $now)) + [Environment]::NewLine
$sql += @'
do $$
begin
  if (select count(*) from pg_locks l join pg_class c on c.oid=l.relation
        where l.pid=pg_backend_pid() and l.mode='ShareLock' and l.granted
          and c.relnamespace='public'::regnamespace) <> 19 then
    raise exception 'Reference tables are not all locked';
  end if;
end $$;
rollback;
'@
$run = @'
set -eu
export POSTGRES_PASSWORD="$(cat /proc/sys/kernel/random/uuid)" POSTGRES_USER=supabase_admin POSTGRES_DB=postgres
export PGPASSWORD="$POSTGRES_PASSWORD"
docker-entrypoint.sh postgres -D /etc/postgresql >/tmp/boot.log 2>&1 </dev/null &
pid=$!
for n in $(seq 1 75); do
  if pg_isready -h 127.0.0.1 -U supabase_admin -d postgres -q && grep -q 'init process complete' /tmp/boot.log; then break; fi
  if ! kill -0 "$pid" 2>/dev/null; then echo 'Disposable database startup failed'; exit 2; fi
  sleep 1
done
psql -X -qAt -h 127.0.0.1 -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -f -
'@
$image='public.ecr.aws/supabase/postgres:17.6.1.095'
$output = @($sql | docker --context desktop-linux run --pull never --rm --network none --tmpfs /var/lib/postgresql/data:rw,size=512m --entrypoint /bin/sh -i $image -c ($run.Replace([string][char]13,'')))
if ($LASTEXITCODE -ne 0) {throw 'Preview checks failed.'}
if ($output.Count -ne 2 -or $output[1] -ne 'END_SCAN' -or
    ($output[0] | ConvertFrom-Json).candidates.Count -ne 2) {throw 'Unexpected scan response.'}
Write-Output 'Preview checks passed. Fictional database removed.'
