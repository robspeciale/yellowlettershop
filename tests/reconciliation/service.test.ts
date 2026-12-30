import { strict as assert } from 'node:assert'
import { randomBytes } from 'node:crypto'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { readFileSync, renameSync, readdirSync, writeFileSync } from 'node:fs'
import { describe, it, beforeEach, afterEach } from 'mocha'
import { review, ReviewConflict } from '@/lib/reconciliation/service'
import { journal } from '@/lib/reconciliation/journal'
import { commandSchema, type ReviewCommand } from '@/lib/reconciliation/contract'
import { pilotValidationPolicy } from '@/lib/orders/pilot-validation'
import { providerAvailable } from '@/lib/orders/accuzip-mode'

const actor = 'staff-demo'
const other = 'staff-0123456789abcdef'
const root = () => join(tmpdir(),'yls-review-'+randomBytes(12).toString('hex'))
const accept:ReviewCommand = {caseId:'YLS-1042',version:1,action:'accept',lineId:'SL-402',reason:'variance_verified'}
const match:ReviewCommand = {caseId:'YLS-1043',version:1,action:'match',lineId:'SL-403',reason:'receipt_verified'}
const flag:ReviewCommand = {...accept,action:'flag',reason:'check_amount',lineId:null}

describe('Fictional supplier statement reconciliation',()=>{
  const original = process.env
  beforeEach(()=>{process.env = {...original,NODE_ENV:'test'}})
  afterEach(()=>{process.env = original})

  it('matches a unique receipt and records a verified difference without a second effect',()=>{
    const path = root()
    const first = review(actor,undefined,path)
    assert.deepEqual(first.rows.map(r=>r.issue),['variance','exact','missing','duplicate','scope','incomplete','orphan','exact'])
    assert.equal(first.rows[0].retained,400)
    const result = review(actor,accept,path)
    const closed = result.rows[0]
    assert.equal(closed.status,'resolved')
    assert.equal(closed.recorded,475)
    assert.equal(closed.retained,475)
    assert.equal(closed.audit[0].actor,actor)
    assert.equal(closed.version,2)
    assert.throws(()=>review(actor,accept,path),ReviewConflict)
    assert.throws(()=>review(other,{...flag,version:2},path),ReviewConflict)
    const reload = review(other,match,path)
    assert.deepEqual(reload.rows[0],closed)
    assert.equal(reload.rows[1].recorded,100)
    assert.equal(reload.rows[1].retained,100)
    assert.equal(readdirSync(path).length,2)
    assert.equal(providerAvailable(126,{ACCUZIP_API_KEY:'synthetic'}),false)
    assert(!pilotValidationPolicy.freeMonthStarted && !pilotValidationPolicy.pilotOpen && !pilotValidationPolicy.paidValidation)
    assert.doesNotMatch(JSON.stringify(reload),/00000000-0000-|@|secret|token|authorization/i)
  })

  it('requires a fresh review after a hold, keeps both actors and rejects stale writes',()=>{
    const path = root()
    assert.throws(()=>review(actor,{...flag,reason:'check_owner'},path),ReviewConflict)
    const held = review(actor,flag,path).rows[0]
    assert.equal(held.status,'held')
    assert.equal(held.recorded,null)
    assert.equal(held.retained,400)
    assert.throws(()=>review(other,accept,path),ReviewConflict)
    assert.throws(()=>review(actor,{...flag,version:2},path),ReviewConflict)
    const row = review(other,{...accept,version:2},path).rows[0]
    assert.deepEqual(row.audit.map(item=>item.actor),[actor,other])
    assert.deepEqual(review(actor,undefined,path).rows[0],row)
  })

  it('blocks missing, duplicate, mismatched, partial, unmatched and already used receipts',()=>{
    const path = root()
    for (const row of review(actor,undefined,path).rows.slice(2)) {
      for (const lineId of [...row.lineIds,null,match.lineId]) {
        for (const decision of [accept,match]) {
          assert.throws(()=>review(actor,{...decision,version:row.version,caseId:row.id,lineId},path),ReviewConflict)
        }
      }
    }
    for (const change of [{lineId:'SL-401'},{lineId:match.lineId},{version:8},{caseId:'YLS-9999'},
      {action:'match' as const},{reason:'await_evidence' as const}]) {
      assert.throws(()=>review(actor,{...accept,...change},path),ReviewConflict)
    }
    assert.equal(readdirSync(path).length,0)
    for (const change of [{amount:1},{actor:other},{action:'charge'},{action:'resubmit'},{action:'refund'}]) {
      assert(!commandSchema.safeParse({...accept,...change}).success)
    }
  })

  it('retains the first winner when two reviewers open the same slot before writing',()=>{
    const path = root()
    const a = journal(path,'source')
    const b = journal(path,'source')
    const at = new Date().toISOString()
    a.append({actor,at,command:accept})
    assert.throws(()=>b.append({actor:other,at,command:flag}),ReviewConflict)
    assert.deepEqual(journal(path,'source').records,[{actor,at,command:accept}])
    assert.throws(()=>journal(path,'changed-price'))
  })

  it('holds missing tails, incomplete writes and changed decision history across restart',()=>{
    for (const kind of ['truncated','interrupted','altered']) {
      const path = root()
      review(actor,accept,path)
      const event = join(path,'000001.event')
      if (kind==='truncated') renameSync(event,path+'.saved')
      if (kind==='interrupted') writeFileSync(join(path+'.checkpoints','000002.seal'),'partial',{flag:'wx'})
      if (kind==='altered') {
        const text = readFileSync(event,'utf8')
        renameSync(event,path+'.original')
        writeFileSync(event,text.replace('staff-demo','staff-sample'),{flag:'wx'})
      }
      assert.throws(()=>review(actor,undefined,path))
      assert.throws(()=>review(actor,match,path))
    }
  })

  it('denies production and invalid reviewer identities before accepting a decision',()=>{
    const path = root()
    assert.throws(()=>review('client',accept,path))
    process.env = {...original,NODE_ENV:'production'}
    assert.throws(()=>review(actor,accept,path))
  })
})
