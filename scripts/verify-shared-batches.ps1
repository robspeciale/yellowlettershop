# No host volumes, remote service, published database port or existing application records.
param([switch]$Preview,[switch]$SetupOnly,[switch]$IsolatedPair)
if ($IsolatedPair -and ($Preview -or $SetupOnly)) {throw 'Use one rehearsal mode at a time.'}
$ErrorActionPreference = 'Stop'
if ((Resolve-Path .).Path -ne (Split-Path $PSScriptRoot -Parent)) {throw 'Run from the YLS root.'}
# The installer checks the current local connection before any engine request.
# Pin it for the whole child process without changing the caller's Docker settings.
$oldContext = $env:DOCKER_CONTEXT
if ($env:DOCKER_HOST -or ($oldContext -and $oldContext -ne 'desktop-linux')) {
  throw 'Use the local Docker Desktop context without host overrides.'
}
try {
$env:DOCKER_CONTEXT='desktop-linux'
$ddl = & ./tests/orders/phase0-install.ps1 -BatchSetup
$image = 'public.ecr.aws/supabase/postgres:17.6.1.095'
$name = 'yls-batch-' + [guid]::NewGuid().ToString('N').Substring(0,16)
$start = @'
set -eu
export POSTGRES_PASSWORD="$(cat /proc/sys/kernel/random/uuid)" POSTGRES_USER=supabase_admin POSTGRES_DB=postgres
umask 077
printf '*:*:*:*:%s\n' "$POSTGRES_PASSWORD" >/tmp/batch-pass
umask 022
exec docker-entrypoint.sh postgres -D /etc/postgresql
'@
$prepare = @'
set -eu
for n in $(seq 1 75); do
  if pg_isready -h 127.0.0.1 -U postgres -d postgres -q; then break; fi
  sleep 1
done
export PGOPTIONS='-c client_min_messages=warning -c statement_timeout=60000'
psql -X -qAtw -U supabase_admin -d postgres -v ON_ERROR_STOP=1 -f -
'@
$container = docker run -d --pull never --rm --name $name --network none --tmpfs /var/lib/postgresql/data:rw,size=768m --env PGPASSFILE=/tmp/batch-pass --entrypoint /bin/sh $image -c ($start.Replace([string][char]13,''))
if ($LASTEXITCODE -ne 0 -or $container -notmatch '^[0-9a-f]{64}$') {throw 'Isolated database not created'}
try {
  @("alter database postgres set yls.batch_container = '$name';") + $ddl | docker exec -i $container /bin/sh -c ($prepare.Replace([string][char]13,''))
  if ($LASTEXITCODE -ne 0) {throw 'Disposable installation or SQL checks failed'}
  $check = docker exec $container psql -X -qAtw -U postgres -h /var/run/postgresql -d postgres -c "select current_setting('yls.batch_container')"
  if ($LASTEXITCODE -ne 0 -or $check -ne $name) {throw 'Local connection unavailable'}
  Write-Output 'Verified isolated PostgreSQL installation and rollback boundary.'
  if (!$SetupOnly) {
    $env:NODE_ENV='test'
    $entry = if ($IsolatedPair) {'scripts/verify-batch-pair.ts'} elseif ($Preview) {'scripts/shared-batch-preview.ts'} else {'scripts/verify-shared-batches.ts'}
    node -r ./tests/setup/register.js $entry $name
    if ($LASTEXITCODE -ne 0) {throw 'Shared batch verification failed'}
  }
} finally {
  # Use the exact new container ID, never a project container or user-provided name.
  docker stop --timeout 5 $container | Out-Null
  if ($LASTEXITCODE -ne 0) {throw 'Check test container cleanup'}
  for ($i=0; $i -lt 10; $i++) {
    $left = docker ps -aq --no-trunc --filter "id=$container"
    if (!$left -or $LASTEXITCODE -ne 0) {break}
    Start-Sleep -Milliseconds 300
  }
  if ($LASTEXITCODE -ne 0 -or $left) {throw 'Check disposal of the temporary database'}
  Write-Output 'Verified temporary database removed.'
}
} finally {
  $env:DOCKER_CONTEXT=$oldContext
}
