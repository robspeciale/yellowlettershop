// Run locally under NODE_ENV=test using tests/setup/register.js. Neither checkout needs credentials.
import { strict as assert } from 'node:assert'
import { readFileSync, readdirSync } from 'node:fs'
import { join, resolve } from 'node:path'
import { z } from 'zod'
import { runApp } from './rollover-app'
import { peerRoot } from './rollover-tessaras'
import { compareRollover, decemberClose, januarySource } from '../tests/reconciliation/rollover-review'
import { newRoot, store } from '../tests/reconciliation/rollover-store'
import december from '../tests/reconciliation/month-end.json'
import january from '../tests/reconciliation/rollover.json'

async function compare() {
  const peer=resolve(__dirname,'../../../data-management/tessaras')
  for (const name of ['month-end.json','rollover.json']) {
    const local=readFileSync(resolve(__dirname,'../tests/reconciliation',name))
    const other=readFileSync(join(peer,'tests/unit/validation',name))
    assert(local.equals(other),'Mismatched '+name)
  }
  const {compareRollover:checkPeer}:{compareRollover:(close:unknown,source:unknown)=>unknown} =
    await import(join(peer,'src/lib/validation/billing/reconciliation/rollover.ts'))
  const close=decemberClose()
  const verify=(input:unknown)=>{
    const {summary}=compareRollover(close,input)
    assert.deepEqual(checkPeer(december,input),summary)
    return summary
  }
  const result=verify(januarySource())
  assert.deepEqual(result,january.expected)
  const reversed=januarySource()
  reversed.lines.reverse()
  reversed.claims.tessaras.reverse()
  assert.deepEqual(verify(reversed),result)

  const changed=januarySource()
  changed.totalCents+=25
  changed.lines[0].cents+=25
  changed.claims.tessaras[0].cents+=25
  assert.deepEqual(verify(changed),{...result,duplicateCents:125})
  // The same old receipt is still blocked when presented by its original app.
  const own=januarySource()
  const duplicate=own.claims.tessaras.shift()
  assert(duplicate)
  own.claims.yls.push({...duplicate,id:'Y2'})
  assert.deepEqual(verify(own),{...result,blocked:['T2','Y2']})
  const partial=januarySource()
  partial.claims.tessaras.shift()
  assert.throws(()=>checkPeer(december,partial))
  assert.throws(()=>compareRollover(close,partial))
  assert.throws(()=>checkPeer({...december,correction:null},januarySource()))
  assert.throws(()=>compareRollover({...close,correction:null},januarySource()))
  return result
}

function snapshot(...dirs:string[]) {
  return dirs.map(path=>readdirSync(path).sort().filter(name=>name!=='key')
    .map(name=>({name,bytes:readFileSync(join(path,name))})))
}

async function main() {
  assert.equal(process.env.NODE_ENV,'test')
  const summary=await compare()
  console.log('Both statement copies and joint calculations agree',JSON.stringify(summary))
  if (process.argv[2]==='--compare-only') return
  assert.equal(process.argv.length,2)
  const peer=peerRoot()
  const root=newRoot()
  const digest=z.string().regex(/^[0-9a-f]{64}$/)
  const pids=new Set<number>()
  async function launch(stage:'december'|'january'|'replay',app:'yls'|'tessaras'='yls') {
    const {pid,result}=await runApp(app==='yls'?root:peer,stage,app)
    assert(pid!==process.pid && !pids.has(pid))
    pids.add(pid)
    console.log(app,'application exited',stage,pid)
    return result
  }
  const peerFirst=z.object({statement:z.literal(december.statement),recorded:z.literal(true),
    blocked:z.array(z.string()),summary:z.object({uniqueReceipts:z.literal(3),cumulativeCents:z.literal(300)})})
    .parse(await launch('december','tessaras'))
  assert.deepEqual(peerFirst.blocked,['T2'])
  const peerOutcome=z.object({statement:z.literal(january.statement),recorded:z.boolean(),
    totalCents:z.literal(january.totalCents),summary:z.unknown(),added:z.array(z.string())})
  const posted=peerOutcome.parse(await launch('january','tessaras'))
  assert.deepEqual(posted.summary,summary)
  assert(posted.recorded)
  assert.deepEqual(posted.added,['Y3','T3'])
  const peerDirs=[join(peer,'ledger'),join(peer,'witness')]
  const peerBefore=snapshot(...peerDirs)
  assert.deepEqual(peerBefore[0].map(file=>file.name),[december.statement,january.statement])
  const peerReplay=peerOutcome.parse(await launch('replay','tessaras'))
  assert.deepEqual(peerReplay,{...posted,recorded:false,added:[]})
  assert.deepEqual(snapshot(...peerDirs),peerBefore)
  console.log('Tessaras ledger and checkpoints unchanged on replay')

  const first=z.object({stage:z.literal('december'),anchor:digest,totals:z.unknown(),
    uniqueReceipts:z.literal(3)}).strict().parse(await launch('december'))
  assert.deepEqual(first.totals,december.expected.corrected)
  const outcome=z.object({stage:z.enum(['january','replay']),anchor:z.literal(first.anchor),
    decision:digest,posted:z.array(z.string()),summary:z.unknown()}).strict()
  const januaryRun=outcome.parse(await launch('january'))
  assert.equal(januaryRun.stage,'january')
  assert.deepEqual(januaryRun.summary,summary)
  assert.deepEqual(januaryRun.posted,['Y3','T3'])
  const archive=store(root)
  const ylsDirs=[root,archive.history,archive.history+'.checkpoints']
  const before=snapshot(...ylsDirs)
  const saved=()=>z.object({added:z.array(z.object({receipt:z.string()}))})
    .parse(archive.load('january')).added.map(row=>row.receipt)
  const receipts=saved()
  assert.deepEqual(receipts,['SIM-004','SIM-005'])
  const last=outcome.parse(await launch('replay'))
  assert.deepEqual(last,{...januaryRun,stage:'replay',posted:[]})
  assert.deepEqual(snapshot(...ylsDirs),before)
  assert.deepEqual(saved(),receipts)
  assert.equal(pids.size,6)
  console.log('Two restarts per application. YLS additional expenses',saved().length-receipts.length,
    'Tessaras additional expenses',peerReplay.added.length)
}

main().catch(error=>{ console.error(error);process.exitCode=1 })
