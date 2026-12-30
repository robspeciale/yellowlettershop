import { strict as assert } from 'node:assert'
import { existsSync, mkdtempSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, it } from 'mocha'
import { creditRegister, registerPath } from './credit-register'
import { replayForCredit, runStage } from './rollover-review'
import { newRoot, store } from './rollover-store'
import { exerciseSupplierCredit } from './supplier-credit-review'
import credit from './supplier-credit.json'

function start() {
  const root = newRoot()
  const {anchor} = runStage(root,'december')
  runStage(root,'january')
  return {root,anchor,dir:registerPath(root)}
}

function snapshot(...dirs:string[]) {
  return dirs.map(dir=>readdirSync(dir).sort().map(name=>[name,readFileSync(join(dir,name))]))
}

// Move only files produced by this test out of the application namespace.
function lose(dir:string,...names:string[]) {
  const offline = mkdtempSync(join(tmpdir(),'yls-credit-offline-'))
  for (const name of names) renameSync(join(dir,name),join(offline,name))
}

function rolledBack() {
  const source = start()
  const {root} = source
  const before = snapshot(root)
  const result = exerciseSupplierCredit(root,'credit')
  assert(result.recorded)
  lose(root,'supplier-credit.json','supplier-credit.seal')
  assert.deepEqual(snapshot(root),before)
  return {...source,summary:result.summary}
}

function held(root:string) {
  const before = snapshot(root)
  for (const op of ['credit','credit-replay'] as const) {
    assert.throws(()=>exerciseSupplierCredit(root,op))
  }
  assert.deepEqual(snapshot(root),before)
}

describe('Independent supplier credit acceptance after rollback',()=>{
  let previous:NodeJS.ProcessEnv
  beforeEach(()=>{previous=process.env;process.env={...process.env,NODE_ENV:'test'}})
  afterEach(()=>{process.env=previous})

  it('recognizes an ordinary retry without rebuilding either local file or changing billing',()=>{
    const {root,dir,summary} = rolledBack()
    assert(!store(root).hasCredit())
    const journal = store(root).history
    const dirs = [root,journal,journal+'.checkpoints',dir]
    const before = snapshot(...dirs)
    const billing = replayForCredit(root)
    for (const op of ['credit','credit-replay','credit'] as const) {
      assert.deepEqual(exerciseSupplierCredit(root,op),{recorded:false,summary})
      assert.deepEqual(snapshot(...dirs),before)
      assert.deepEqual(replayForCredit(root),billing)
    }
    assert.equal(summary.netStatementCents,200)
    assert.equal(summary.cumulativeCents,500)
    assert.equal(summary.customerDeltaCents,0)
    assert.deepEqual(summary.blocked,['T2'])
  })

  it('holds on missing acceptance, consumed permission, or all independent evidence',()=>{
    for (const names of [['accepted'],['consumed'],['accepted','consumed']]) {
      const {root,dir} = rolledBack()
      lose(dir,...names)
      held(root)
      assert(!existsSync(join(dir,'ready')))
    }
  })

  it('cannot reset a lost register or issue a credit from an older, incomplete backup',()=>{
    const {root,dir} = rolledBack()
    lose(root,'january.json','january.seal')
    assert.throws(()=>runStage(root,'january'))
    assert(!existsSync(join(root,'january.json')))
    const second = start()
    lose(second.dir,'ready')
    held(second.root)
    assert.deepEqual(readdirSync(second.dir),[])
    assert.deepEqual(readdirSync(dir).sort(),['accepted','consumed'])
  })

  it('refuses a changed decision, another history’s receipt or a restored unused permission',()=>{
    const {root,dir} = rolledBack()
    const original = snapshot(dir)
    for (const patch of [{credit:'SIM-CN-002'},{claim:'Y2'},{cents:-50},{receipt:'SIM-004'}]) {
      assert.throws(()=>exerciseSupplierCredit(root,'credit',{...credit,...patch}))
    }
    assert.deepEqual(snapshot(dir),original)
    const other = rolledBack()
    writeFileSync(join(dir,'accepted'),readFileSync(join(other.dir,'accepted')))
    held(root)
    writeFileSync(join(dir,'accepted'),'interrupted')
    held(root)
    writeFileSync(join(other.dir,'ready'),readFileSync(join(other.dir,'consumed')),{flag:'wx'})
    held(other.root)
  })

  it('keeps an interrupted first write on hold even after all local credit evidence is lost',()=>{
    const {root,dir,anchor} = start()
    const register = creditRegister(root,anchor)
    assert.throws(()=>register.recordOnce({},()=>{throw Error('simulated interruption')}),/interruption/)
    assert.deepEqual(readdirSync(dir),['consumed'])
    held(root)
    let retried = false
    assert.throws(()=>register.recordOnce({},()=>{retried=true}))
    assert.equal(retried,false)
  })

  it('requires the matching acceptance even if the local credit pair still exists',()=>{
    const {root,dir} = start()
    exerciseSupplierCredit(root,'credit')
    lose(dir,'accepted')
    held(root)
    assert(store(root).hasCredit())
  })

  it('prevents a competing writer from entering between the claim and the receipt',()=>{
    const {root,anchor} = start()
    const first = creditRegister(root,anchor)
    const other = creditRegister(root,anchor)
    let writes = 0
    first.recordOnce({attempt:1},()=>{
      writes++
      assert.throws(()=>other.recordOnce({attempt:2},()=>{writes++}))
    })
    assert(first.alreadyAccepted({attempt:1}))
    assert.throws(()=>other.alreadyAccepted({attempt:2}))
    assert.equal(writes,1)
  })
})
