import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import { readFile } from 'node:fs/promises'
import { executePhase, historySQL, inspect, loadFiles, plan, project } from '../../scripts/migrations/yls-plan.mjs'

const files = await loadFiles()
const ledger = files.filter(f => !f.phase).map(f => ({
  version: f.hostedVersion ?? f.version, name: f.name, digest: f.hostedDigest ?? null,
}))
const aliases = ledger.filter(r => r.digest)
assert.equal(ledger.length, 38)
assert.equal(aliases.length, 4)
const calls = []
const dry = await inspect(async query => {
  calls.push(query)
  return ledger
})
assert.deepEqual(calls, [historySQL])
assert.match(historySQL, /^select /)
assert.doesNotMatch(historySQL, /;|create|insert|update|delete|alter|drop/i)
assert.equal(dry.next, 'profile')
assert.deepEqual(dry.versions, ['20261228191426'])
assert.equal(dry.pending.length, 11)
const deferred = ['20261227203914', '20261229155853', '20261229185816']
assert.deepEqual(files.filter(file => file.phase === 6).map(file => file.version), deferred)
const lastUpgrade = plan(files, files.filter(file => file.phase !== 6).map(file =>
  file.phase ? file : ledger.find(row => row.name === file.name)))
assert.equal(lastUpgrade.next, undefined)
assert.deepEqual(lastUpgrade.versions, [])
assert.deepEqual(lastUpgrade.pending, deferred)
for (const item of files.filter(file => file.phase === 6)) {
  assert.throws(() => plan(files, [...lastUpgrade.before, item]), /deferred/)
}
assert.notEqual(plan(files.slice(0, -1), ledger).planHash, dry.planHash)
const profile = files.find(f => f.phase === 'profile')
const protectedLedger = [...ledger, profile]
const payments = plan(files, protectedLedger)
assert.equal(payments.next, 3)
assert.deepEqual(payments.versions, ['20261213042809', '20261214173805', '20261214180733', '20261215190229'])
assert.notEqual(payments.planHash, dry.planHash)
assert.deepEqual(plan(files, [...ledger].reverse()), dry)
for (const alias of aliases) {
  const original = files.find(f => f.hostedVersion === alias.version)
  for (const change of [{ name: 'other' }, { digest: null }, { digest: '0'.repeat(64) },
    { version: original.version }, { version: '20990101000000' }]) {
    assert.throws(() => plan(files, ledger.map(r => r === alias ? { ...r, ...change } : r)), /Unexpected/)
  }
}
for (const extra of [ledger[0], ...files.filter(f => f.phase && f.phase !== 'profile')]) {
  assert.throws(() => plan(files, [...ledger, extra]), /Unexpected|Partial/)
  assert.throws(() => plan(files, [...protectedLedger, extra]), /Unexpected|Partial/)
}
assert.throws(() => plan(files, [...protectedLedger, profile]), /Unexpected/)
assert.throws(() => plan(files, [...ledger, { ...profile, digest: null }]), /Unexpected/)
assert.throws(() => plan(files, ledger.slice(1)), /Incomplete/)
assert.throws(() => plan(files, []), /Incomplete/)
assert.throws(() => plan(files, null), /Missing/)

const exact = { project, versions: dry.versions, planHash: dry.planHash }
let writes = 0
const readOnly = async sql => {
  if (sql !== historySQL) writes++
  return ledger
}
for (const invalid of [undefined, {}, { ...exact, project: 'other' }, { ...exact, planHash: 'expired' },
  { ...exact, versions: [] }, { ...exact, versions: payments.versions },
  { ...exact, versions: dry.versions.slice(1) }, { ...exact, versions: dry.pending }]) {
  await assert.rejects(executePhase(readOnly, invalid), /Require/)
}
assert.equal(writes, 0)
for (const versions of [payments.versions.slice(1), [...payments.versions].reverse(), dry.versions]) {
  await assert.rejects(executePhase(async sql => {
    assert.equal(sql, historySQL)
    return protectedLedger
  }, { project, planHash: payments.planHash, versions }), /Require/)
}
let reads = 0
await assert.rejects(executePhase(async sql => {
  if (sql === historySQL) {
    if (++reads === 1) return ledger
    throw Error('private details')
  }
  writes++
  assert.match(sql, /^begin;/)
  assert.match(sql, /lock table supabase_migrations\.schema_migrations/)
  assert.match(sql, /commit;$/)
  throw Error('private details')
}, exact), /Outcome uncertain/)
assert.equal(writes, 1)
assert.equal(reads, 2)

// A fake transport in a clean child process cannot make network calls.
const cli = './scripts/apply-prod-migrations.mjs'
function run(args, ref = project) {
  const script = 'globalThis.fetch=async (url,options)=>{const {query,read_only}=JSON.parse(options.body);' +
    'if(query!==' + JSON.stringify(historySQL) + '||!read_only||options.redirect!=="error"||url!==' +
    JSON.stringify('https://api.supabase.com/v1/projects/' + project + '/database/query') +
    ') throw Error(); console.log("inspected");return {ok:true,json:async()=>'+JSON.stringify(ledger)+'}};' +
    'process.argv=' + JSON.stringify(['node',cli,...args]) + ';await import("' + cli + '")'
  return spawnSync(process.execPath, ['--input-type=module', '-e', script], {
    encoding:'utf8', env: { SUPABASE_PROJECT_REF:ref, SUPABASE_ACCESS_TOKEN:'synthetic-only' },
  })
}
for (const args of [[], ['--dry-run']]) {
  const result = run(args)
  assert.equal(result.status, 0, result.stderr)
  assert.equal(result.stdout.match(/inspected/g)?.length, 1)
  assert.ok(result.stdout.includes(dry.planHash))
}
for (const failed of [run([], 'wrong'), run(['--apply']), run(['--backfill']), run(['--dry-run','--apply']), run(['--typo'])]) {
  assert.equal(failed.status, 1)
  assert.equal(failed.stdout, '')
  assert.doesNotMatch(failed.stderr, /synthetic-only/)
}
const workflow = await readFile('.github/workflows/db-migrate-prod.yml','utf8')
assert.doesNotMatch(workflow, /push:|--apply|--backfill|pull_request:|inputs\./)
assert.match(workflow, /apply-prod-migrations\.mjs --dry-run/)
console.log('PASS migration identity, read-only inspection, exact selection, uncertain response and workflow')
