import { strict as assert } from 'node:assert'
import { readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { mock } from 'node:test'
import { afterEach, beforeEach, describe, it } from 'mocha'
import { BillingBook, billingEvent } from '@/lib/orders/billing-reservation'
import { newRoot, store } from './rollover-store'
import { replayForCredit, runStage } from './rollover-review'
import { compareSupplierCredit, exerciseSupplierCredit } from './supplier-credit-review'
import december from './month-end.json'
import january from './rollover.json'
import credit from './supplier-credit.json'

const expected = {
  credit:'SIM-CN-001',statement:'SIM-2027-01',receipt:'SIM-003',creditedCents:100,
  netStatementCents:200,expenseDeltaCents:0,customerDeltaCents:0,blocked:['T2'],
  uniqueReceipts:5,cumulativeCents:500,cumulativeYlsCents:300,cumulativeTessarasCents:200,
}

function history() {
  const root = newRoot()
  runStage(root,'december')
  runStage(root,'january')
  return root
}

function files(root:string,includeCredit=true) {
  const journal = store(root).history
  return [root,journal,journal+'.checkpoints'].map(dir=>readdirSync(dir).sort()
    .filter(name=>includeCredit || !name.startsWith('supplier-credit.'))
    .map(name=>[name,readFileSync(join(dir,name))]))
}

describe('Supplier credit against the excluded January receipt',()=>{
  let env:NodeJS.ProcessEnv
  beforeEach(()=>{env=process.env;process.env={...env,NODE_ENV:'test'}})
  afterEach(()=>{process.env=env})

  it('nets only the duplicate, retains December Y2 and the T2 hold, and preserves every original file',()=>{
    const root = history()
    const before = files(root)
    assert.deepEqual(exerciseSupplierCredit(root,'credit'),{recorded:true,summary:expected})
    assert.deepEqual(files(root,false),before)
    const saved = files(root)
    for (const op of ['credit','credit-replay'] as const) {
      assert.deepEqual(exerciseSupplierCredit(root,op),{recorded:false,summary:expected})
      assert.deepEqual(files(root),saved)
    }
    assert.deepEqual(runStage(root,'replay').summary,january.expected)
  })

  it('reconstructs the same billing events and never applies a customer adjustment, settlement or extra claim',()=>{
    const root = history()
    const spy = mock.method(BillingBook.prototype,'apply')
    try {
      const state = replayForCredit(root)
      const events = ()=>spy.mock.calls.map(call=>call.arguments)
      const baseline = events()
      assert(baseline.length>0 && state.billing)
      assert.equal(state.billing.feeCents,0)
      assert.equal(state.billing.creditCents,0)
      assert.equal(state.billing.settlements,0)
      assert(!billingEvent.safeParse(credit).success)
      assert(!billingEvent.safeParse({type:'reconcile',binding:'a'.repeat(64),reason:'reviewed',cents:-100}).success)
      for (const op of ['credit','credit-replay'] as const) {
        spy.mock.resetCalls()
        exerciseSupplierCredit(root,op)
        assert.deepEqual(events(),[...baseline,...baseline])
      }
    } finally { spy.mock.restore() }
  })

  it('rejects incorrect targets, signs, amounts and extra fields before recording anything',()=>{
    const root = history()
    const before = files(root)
    for (const patch of [
      {credit:''},{credit:'SIM-CN-002'},{account:'SIM-B'},{currency:'CAD'},{statement:december.statement},
      {receipt:'SIM-004'},{receipt:'SIM-005'},{claim:'Y2'},{claim:'T3'},{reason:'refund'},
      {cents:-101},{cents:-99},{cents:0},{cents:100},{cents:-99.5},{cents:'-100'},{customer:'fictional'},
    ]) assert.throws(()=>exerciseSupplierCredit(root,'credit',{...credit,...patch}))
    assert.deepEqual(files(root),before)
  })

  it('rejects a reused ID with new details and a second credit ID against the same duplicate',()=>{
    const root = history()
    exerciseSupplierCredit(root,'credit')
    const before = files(root)
    for (const patch of [{credit:'SIM-CN-002'},{receipt:'SIM-004'},{cents:-50},{claim:'Y2'}]) {
      assert.throws(()=>exerciseSupplierCredit(root,'credit',{...credit,...patch}))
    }
    assert.deepEqual(files(root),before)
  })

  it('uses the actual lines and correction, independent of stated expectations and row order',()=>{
    const change = structuredClone(january)
    change.lines.reverse()
    change.claims.tessaras.reverse()
    change.expected.cumulativeCents=999
    assert.deepEqual(compareSupplierCredit(december,change,credit),expected)
    assert.throws(()=>compareSupplierCredit({...december,correction:undefined},january,credit))
    assert.throws(()=>compareSupplierCredit({...december,correction:{...december.correction,confirm:'T2'}},january,credit))
    for (const patch of [{cents:99},{id:'T4'},{receipt:'SIM-004'}]) {
      const next = structuredClone(january)
      Object.assign(next.claims.tessaras[0],patch)
      assert.throws(()=>compareSupplierCredit(december,next,credit))
    }
    const next = structuredClone(january)
    next.totalCents+=25
    next.lines[0].cents+=25
    next.claims.tessaras[0].cents+=25
    assert.throws(()=>compareSupplierCredit(december,next,{...credit,cents:-125}))
    next.claims.tessaras.shift()
    assert.throws(()=>compareSupplierCredit(december,next,credit))
  })

  it('refuses to issue a credit on missing or altered history and never backfills a missing replay',()=>{
    const root = newRoot()
    runStage(root,'december')
    assert.throws(()=>exerciseSupplierCredit(root,'credit'))
    runStage(root,'january')
    assert.throws(()=>exerciseSupplierCredit(root,'credit-replay'))
    assert(!store(root).hasCredit())
    for (const file of ['january.json','december.seal','supplier-credit.json','supplier-credit.seal']) {
      const path = history()
      exerciseSupplierCredit(path,'credit')
      const part = join(path,file)
      renameSync(part,part+'.saved')
      for (const op of ['credit','credit-replay'] as const) assert.throws(()=>exerciseSupplierCredit(path,op))
      writeFileSync(part,'{}',{flag:'wx'})
      assert.throws(()=>exerciseSupplierCredit(path,'credit'))
    }
  })

  it('holds a partial first write and rejects a credit copied from a different history',()=>{
    const root = history()
    writeFileSync(join(root,'supplier-credit.seal'),'interrupted',{flag:'wx'})
    assert.throws(()=>exerciseSupplierCredit(root,'credit'))
    const other = history()
    exerciseSupplierCredit(other,'credit')
    for (const suffix of ['.seal','.json']) {
      const name = 'supplier-credit'+suffix
      writeFileSync(join(root,name),readFileSync(join(other,name)))
    }
    assert.throws(()=>exerciseSupplierCredit(root,'credit-replay'))
  })

  it('does not recreate a missing January close when its later credit survives',()=>{
    const root = history()
    exerciseSupplierCredit(root,'credit')
    for (const file of ['january.json','january.seal']) {
      const path = join(root,file)
      renameSync(path,path+'.saved')
    }
    const before = files(root)
    assert.throws(()=>runStage(root,'january'))
    assert.throws(()=>exerciseSupplierCredit(root,'credit'))
    assert.deepEqual(files(root),before)
  })

  it('refuses to run outside the synthetic test environment',()=>{
    const root = history()
    process.env={...env,NODE_ENV:'production'}
    assert.throws(()=>exerciseSupplierCredit(root,'credit'))
    assert.throws(()=>compareSupplierCredit(december,january,credit))
  })
})
