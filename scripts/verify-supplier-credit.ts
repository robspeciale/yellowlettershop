// Run locally under NODE_ENV=test. Only the two repositories' synthetic exports participate.
import { strict as assert } from 'node:assert'
import { spawnSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import { constants, copyFileSync, lstatSync, mkdirSync, mkdtempSync, readFileSync,
  readdirSync, realpathSync, renameSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, join, relative, sep } from 'node:path'
import { runApp, type Stage } from './rollover-app'
import { peerProject, peerRoot } from './rollover-tessaras'
import { newRoot, store } from '../tests/reconciliation/rollover-store'
import { guardPath, registerPath, staffPath } from '../tests/reconciliation/credit-register'
import { compareSupplierCredit } from '../tests/reconciliation/supplier-credit-review'
import december from '../tests/reconciliation/month-end.json'
import january from '../tests/reconciliation/rollover.json'
import credit from '../tests/reconciliation/supplier-credit.json'

const expected = {
  credit:'SIM-CN-001',statement:'SIM-2027-01',receipt:'SIM-003',creditedCents:100,
  netStatementCents:200,expenseDeltaCents:0,customerDeltaCents:0,blocked:['T2'],
  uniqueReceipts:5,cumulativeCents:500,cumulativeYlsCents:300,cumulativeTessarasCents:200,
}

async function compare(resolution:boolean,interruption:boolean) {
  const names = ['month-end.json','rollover.json','supplier-credit.json']
  if (resolution) names.push('credit-evidence.json')
  if (interruption) names.push('credit-recheck.json')
  for (const name of names) {
    const source = readFileSync(join(__dirname,'../tests/reconciliation',name))
    const peer = readFileSync(join(peerProject,'tests/unit/validation',name))
    assert(source.equals(peer),'Mismatched '+name)
  }
  const path = join(peerProject,'src/lib/validation/billing/reconciliation/supplier-credit.ts')
  const other:{compareSupplierCredit:typeof compareSupplierCredit} = await import(path)
  for (const review of [compareSupplierCredit,other.compareSupplierCredit]) {
    const next = structuredClone(january)
    next.lines.reverse()
    next.claims.tessaras.reverse()
    next.expected.cumulativeCents = 1
    assert.deepEqual(review(december,next,credit),expected)
    assert.deepEqual(review(december,january,credit),expected)
    for (const change of [
      {credit:'SIM-CN-002'},{statement:december.statement},{currency:'CAD'},{account:'SIM-B'},
      {receipt:'SIM-004'},{receipt:'SIM-005'},{claim:'Y2'},{claim:'T3'},{reason:'refund'},
      {cents:100},{cents:0},{cents:-99},{cents:-101},{cents:-99.5},{cents:'-100'},{customer:'fictional'},
    ]) assert.throws(()=>review(december,january,{...credit,...change}))
    assert.throws(()=>review({...december,correction:null},january,credit))
    const altered = structuredClone(january)
    altered.claims.tessaras[0].cents += 25
    assert.throws(()=>review(december,altered,credit))
    altered.lines[0].cents += 25
    altered.totalCents += 25
    assert.throws(()=>review(december,altered,{...credit,cents:-125}))
    const missing = structuredClone(january)
    missing.claims.tessaras.shift()
    assert.throws(()=>review(december,missing,credit))
  }
  console.log('Both decisions and rejection checks agree.',JSON.stringify(expected))
}

function snapshot(dirs:string[]) {
  return dirs.flatMap((dir,index)=>readdirSync(dir).sort()
    .map(name=>({file:index+'/'+name,hash:createHash('sha256').update(readFileSync(join(dir,name))).digest('hex')})))
}

type ReviewStage = 'incomplete'|'unauthorized'|'resolve'|'reuse'
type RecoveryStage = 'interrupt'|'same-reviewer'|'stale-evidence'|'reuse-first'|'recover'|'reuse-second'

function staffCheck(root:string,yls:boolean,stage:ReviewStage|RecoveryStage) {
  const env:NodeJS.ProcessEnv = {
    NODE_ENV:'test',ROLLOVER_CASE:basename(root),ROLLOVER_FIXTURE:'synthetic-only',
    NEXT_TELEMETRY_DISABLED:'1',NPM_CONFIG_OFFLINE:'true',
  }
  for (const key of ['PATH','SystemRoot','ComSpec','PATHEXT','SYSTEMDRIVE','TEMP','TMP','WINDIR','TMPDIR']) {
    if (process.env[key]) env[key]=process.env[key]
  }
  const driver = ['incomplete','unauthorized','resolve','reuse'].includes(stage)
    ? 'credit-resolution-driver.ts' : 'credit-interruption-driver.ts'
  const args = yls ? ['--require','./tests/setup/register.js','tests/reconciliation/'+driver] :
    ['--import','tsx','tests/unit/validation/'+driver]
  const child = spawnSync(process.execPath,[...args,stage],{
    cwd:yls ? join(__dirname,'..') : peerProject,env,windowsHide:true,encoding:'utf8',timeout:stage==='interrupt'?120000:60000,
  })
  if (child.error) throw child.error
  assert.equal(child.status,0,(yls?'YLS':'Tessaras')+' staff driver failed at '+stage)
  const outcome = stage==='interrupt' ? 'interrupted' :
    stage==='resolve'||stage==='recover' ? 'confirmed-existing' : 'blocked'
  assert.deepEqual(JSON.parse(child.stdout),{stage,outcome})
}

// Only the disposable app directories participate. Keep the original files offline,
// then restore all pre-credit files at their original paths, including the test key.
function takeBackup(dirs:string[]) {
  const temp = realpathSync(tmpdir())
  const backup = mkdtempSync(join(temp,'credit-restore-'))
  function validate(dir:string) {
    const path = relative(temp,realpathSync(dir)).split(sep).join('/')
    assert(/^(?:yls-rollover-[a-f0-9]{24}|yls-review-[a-f0-9]{24}(?:\.checkpoints)?|yls-credit-[a-f0-9]{24}|tessaras-rollover-[a-zA-Z0-9]{6}\/(?:ledger|witness|acceptance))$/.test(path))
    assert(lstatSync(dir).isDirectory())
    for (const name of readdirSync(dir)) {
      const stat = lstatSync(join(dir,name))
      assert(stat.isFile() && stat.nlink===1)
    }
  }
  const copies = dirs.map((dir,index)=>{
    validate(dir)
    const copy = join(backup,'before-'+index)
    const offline = join(backup,'offline-'+index)
    mkdirSync(copy,{mode:0o700})
    mkdirSync(offline,{mode:0o700})
    for (const file of readdirSync(dir)) {
      copyFileSync(join(dir,file),join(copy,file),constants.COPYFILE_EXCL)
    }
    return {dir,copy,offline}
  })
  return ()=>{
    for (const {dir,copy,offline} of copies) {
      validate(dir)
      assert.equal(realpathSync(offline),offline)
      assert.equal(realpathSync(copy),copy)
      for (const file of readdirSync(dir)) renameSync(join(dir,file),join(offline,file))
      for (const file of readdirSync(copy)) {
        const from = join(copy,file)
        assert(lstatSync(from).isFile())
        copyFileSync(from,join(dir,file),constants.COPYFILE_EXCL)
        assert(readFileSync(from).equals(readFileSync(join(dir,file))))
      }
    }
  }
}

async function restart(app:'yls'|'tessaras',pids:Set<number>,restore:boolean,rollback:boolean) {
  const yls = app==='yls'
  const root = yls ? newRoot() : peerRoot()
  async function launch(stage:Stage) {
    const {pid,result} = await runApp(root,stage,app)
    assert(pid!==process.pid && !pids.has(pid))
    pids.add(pid)
    console.log(app,stage,'exited',pid)
    return result
  }
  await launch('december')
  const posting = await launch('january')
  assert(posting && typeof posting==='object' && 'summary' in posting)
  assert.deepEqual(posting.summary,january.expected)
  const journal = yls ? store(root).history : ''
  const dirs = yls ? [root,journal,journal+'.checkpoints'] : [join(root,'ledger'),join(root,'witness')]
  const original = snapshot(dirs)
  assert(original.length>=4)
  const independent = [yls ? registerPath(root) : join(root,'acceptance')]
  const guards = yls ? [guardPath(root),staffPath(root),staffPath(root)+'.second'] :
    [join(root,'credit-guard'),join(root,'credit-review')]
  const initial = snapshot(independent)
  const restoreBackup = restore ? takeBackup(dirs) : undefined
  const restoreAcceptance = rollback ? takeBackup(independent) : undefined
  const beforeCredit = rollback ? snapshot(guards) : []
  const applied = await launch('credit')
  assert.deepEqual(applied,{recorded:true,summary:expected})
  const accepted = snapshot(independent)
  assert.notDeepEqual(accepted,initial)
  const saved = snapshot(dirs)
  const oldNames = new Set(original.map(row=>row.file))
  assert.deepEqual(saved.filter(row=>oldNames.has(row.file)),original)
  assert.equal(saved.length,original.length+2,'Expected exactly one new supplier note and its checkpoint')
  assert.deepEqual(await launch('credit-replay'),{recorded:false,summary:expected})
  assert.deepEqual(snapshot(dirs),saved)
  assert.deepEqual(snapshot(independent),accepted)
  const restoreCurrent = rollback ? takeBackup([...dirs,...independent]) : undefined
  const posted = rollback ? snapshot(guards) : []
  if (rollback) assert.notDeepEqual(posted,beforeCredit)
  let held:ReturnType<typeof snapshot>|undefined
  console.log(app,'retained both closes and recorded one credit. No changes on replay.')
  function verifyRestore() {
    assert.deepEqual(snapshot(dirs),original)
    assert.deepEqual(snapshot(independent),accepted)
  }
  return {
    restore() {
      assert(restoreBackup)
      restoreBackup()
      verifyRestore()
      console.log(app,'restored the pre-credit backup. Both local credit files are absent.')
    },
    async retry(stage:'credit'|'credit-replay') {
      verifyRestore()
      assert.deepEqual(await launch(stage),{recorded:false,summary:expected})
      verifyRestore()
      console.log(app,stage,'recognized the independent receipt. No new posting or file changes.')
    },
    rollbackAcceptance() {
      assert(restoreAcceptance)
      verifyRestore()
      restoreAcceptance()
      assert.deepEqual(snapshot(dirs),original)
      assert.deepEqual(snapshot(independent),initial)
      assert.deepEqual(snapshot(guards),posted)
      console.log(app,'both pre-credit backups restored. Latest guard remains separate.')
    },
    async confirmExisting(interruption:boolean) {
      assert(held)
      function unchanged() {
        assert.deepEqual(snapshot(dirs),saved)
        assert.deepEqual(snapshot(independent),accepted)
      }
      unchanged()
      if (interruption) {
        staffCheck(root,yls,'interrupt')
        unchanged()
        const stopped = snapshot(guards)
        assert.notDeepEqual(stopped,held)
        for (const stage of ['credit','credit-replay'] as const) {
          assert.deepEqual(await launch(stage),{code:'SUPPLIER_CREDIT_REVIEW_REQUIRED'})
          unchanged()
          assert.deepEqual(snapshot(guards),stopped)
        }
        for (const stage of ['same-reviewer','stale-evidence','reuse-first'] as const) {
          staffCheck(root,yls,stage)
          unchanged()
          assert.deepEqual(snapshot(guards),stopped)
        }
        staffCheck(root,yls,'recover')
        assert.notDeepEqual(snapshot(guards),stopped)
        console.log(app,'verified the stop, denied reuse and required fresh evidence and a second reviewer.')
      } else {
        for (const stage of ['incomplete','unauthorized'] as const) {
          staffCheck(root,yls,stage)
          unchanged()
          assert.deepEqual(snapshot(guards),held)
        }
        staffCheck(root,yls,'resolve')
      }
      unchanged()
      const resolved = snapshot(guards)
      assert.notDeepEqual(resolved,held)
      assert.notDeepEqual(resolved,posted)
      const retries = interruption ? ['reuse-first','reuse-second'] as const : ['reuse'] as const
      for (const stage of retries) {
        staffCheck(root,yls,stage)
        unchanged()
        assert.deepEqual(snapshot(guards),resolved)
      }
      for (const stage of ['credit','credit-replay'] as const) {
        assert.deepEqual(await launch(stage),{recorded:false,summary:expected})
        unchanged()
        assert.deepEqual(snapshot(guards),resolved)
      }
      console.log(app,'blocked invalid evidence, unauthorized staff and reuse. Confirmed one existing credit only.')
    },
    async requireReview(stage:'credit'|'credit-replay',current=false) {
      if (current) {
        assert(held && restoreCurrent)
        restoreCurrent()
      }
      const verifyEvidence = ()=>{
        assert.deepEqual(snapshot(dirs),current ? saved : original)
        assert.deepEqual(snapshot(independent),current ? accepted : initial)
      }
      verifyEvidence()
      assert.deepEqual(snapshot(guards),held ?? posted)
      assert.deepEqual(await launch(stage),{code:'SUPPLIER_CREDIT_REVIEW_REQUIRED'})
      verifyEvidence()
      const after = snapshot(guards)
      if (held) assert.deepEqual(after,held)
      else {
        assert.notDeepEqual(after,posted)
        assert.notDeepEqual(after,beforeCredit)
        held = after
      }
      console.log(app,stage,current ? 'current files returned' : 'stale files','staff review required. No new posting.')
    },
  }
}

async function main() {
  assert.equal(process.env.NODE_ENV,'test')
  const interruption = process.argv[2]==='--interruption'
  const resolution = interruption || process.argv[2]==='--resolution'
  await compare(resolution,interruption)
  if (process.argv[2]==='--compare-only') return
  const rollback = resolution || process.argv[2]==='--rollback'
  const restore = rollback || process.argv[2]==='--restore'
  assert.equal(process.argv.length,restore ? 3 : 2)
  const pids = new Set<number>()
  const yls = await restart('yls',pids,restore,rollback)
  const tessaras = await restart('tessaras',pids,restore,rollback)
  assert.equal(pids.size,8)
  if (restore) {
    yls.restore()
    tessaras.restore()
    // Start with the ordinary write-capable operation. A replay-only check could
    // miss a second posting made by a worker resuming an uncertain request.
    for (const stage of ['credit','credit-replay'] as const) {
      await yls.retry(stage)
      await tessaras.retry(stage)
    }
    assert.equal(pids.size,12)
  }
  if (rollback) {
    yls.rollbackAcceptance()
    tessaras.rollbackAcceptance()
    for (const stage of ['credit','credit-replay'] as const) {
      await yls.requireReview(stage)
      await tessaras.requireReview(stage)
    }
    await yls.requireReview('credit',true)
    await tessaras.requireReview('credit',true)
    assert.equal(pids.size,18)
    if (resolution) {
      await yls.confirmExisting(interruption)
      await tessaras.confirmExisting(interruption)
      assert.equal(pids.size,interruption?26:22)
    }
  }
}

main().catch(error=>{console.error(error);process.exitCode=1})
