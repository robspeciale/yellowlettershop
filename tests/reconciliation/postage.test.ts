import { strict as assert } from 'node:assert'
import { describe, it } from 'mocha'
import { readPostageBatch } from '@/lib/reconciliation/postage-source'
import { readFictionalFiles, type PostageDocument } from '@/lib/reconciliation/postage-contract'
import { reconcilePostage } from '@/lib/reconciliation/postage-match'

const sample = readPostageBatch()
function mailing(job='SIM-J102') {
  const order = sample.orders.find(r=>r.job===job)!
  const docs = sample.documents.filter(d=>d.job===job)
  const statement = docs.find((d):d is Extract<PostageDocument,{kind:'statement'}>=>d.kind==='statement')!
  const receipt = docs.find((d):d is Extract<PostageDocument,{kind:'receipt'}>=>d.kind==='receipt')!
  const invoice = docs.find((d):d is Extract<PostageDocument,{kind:'invoice'}>=>d.kind==='invoice')!
  return {order,statement,receipt,invoice}
}
const {order,statement,receipt,invoice} = mailing()
const run = (docs:unknown[],approval:unknown=order)=>reconcilePostage({orders:[approval],documents:docs})
const base = [statement,invoice,receipt]
const file = (raw:string,size=raw.length,name='sim.json')=>({
  size,name,arrayBuffer:async()=>new TextEncoder().encode(raw).buffer,
} as File)

describe('Private postage reconciliation',()=>{
  it('counts only unique, accepted matches and reports the reasons for every exception',()=>{
    const result=reconcilePostage(sample)
    assert.deepEqual(result.rows.map(r=>r.status),['matched','matched','review','waiting','review'])
    assert.deepEqual([result.matched,result.cents,result.pieces,result.replays],[2,79412,1400,1])
    const [letter,card,disputed,pending,stale]=result.rows
    assert.equal(letter.budget?.maxCents,65600)
    assert.equal(card.superseded,1)
    assert.equal(card.budget?.maxCents,29700)
    assert.equal(disputed.difference,125)
    assert.match(disputed.issues.join(),/differs/)
    assert.equal(pending.difference,0)
    assert.equal(pending.totals?.calculatedCents,9113)
    assert.match(pending.issues.join(),/receipt/)
    assert.equal(stale.invoice,null)
    assert.match(stale.issues.join(),/revision/)
  })

  it('uses the original alias once and separates credits, printing, handling, discounts and affixed postage',()=>{
    const [r]=run([receipt,statement,{...invoice,printCents:123456,handlingCents:341,otherCents:200}]).rows
    assert.equal(r.status,'matched')
    assert.equal(r.invoice?.format,'4.25x6')
    assert.equal(r.net,27552)
    assert.deepEqual(r.totals,{gross:2785200,discount:30000,calculatedCents:27552})
    assert.equal(run([statement,invoice,{...receipt,totalAdjustedCents:receipt.totalAdjustedCents-receipt.affixedCents}]).cents,0)
    assert.equal(run([statement,invoice,{...receipt,affixedCents:receipt.totalAdjustedCents+1}]).cents,0)
    assert.equal(run([statement,receipt,{...invoice,postageCreditCents:101}]).rows[0].difference,-1)
  })

  it('replays and reorders documents safely, retaining only the latest final version',()=>{
    const before=reconcilePostage(sample)
    assert.deepEqual(reconcilePostage({...sample,documents:[...sample.documents].reverse()}),before)
    const result=run([...base,...base])
    assert.deepEqual([result.matched,result.replays,result.cents],[1,3,27552])
    assert.equal(run([...base,{...invoice,version:3,final:false}]).matched,0)
    assert.equal(run([...base,{...invoice,id:'SIM-I222',version:3}]).matched,0)
    assert.equal(run([...base,{...invoice,postageCents:999}]).matched,0)
    assert.equal(run([...base,{...receipt,id:'SIM-R001'}]).matched,0)
    assert.equal(run([...base,{...statement,id:'SIM-S222'}]).matched,0)
  })

  it('quarantines cross-job reuse and never pairs on amount or quantity alone',()=>{
    const unknown={...receipt,job:'SIM-J999',order:'SIM-O999'}
    const result=run([...base,unknown])
    assert.equal(result.matched,0)
    assert.deepEqual(result.unassigned,[unknown])
    assert.equal(run([statement,invoice,unknown]).matched,0)
    assert.equal(run([statement,invoice,{...receipt,statementId:'SIM-S999'}]).matched,0)
    assert.equal(run([statement,invoice,{...receipt,accepted:false}]).matched,0)
    for (const d of base) {
      assert.equal(run(base.filter(x=>x!==d)).matched,0)
      for (const change of [{order:'SIM-O999'},{revision:1},{format:'6x11'},{mailClass:'standard'},
        {quantity:601},{mailDate:'2027-02-09'},{ratePeriod:'2026-12-22'}]) {
        assert.equal(run(base.map(x=>x===d?{...x,...change}:x)).matched,0)
      }
    }
  })

  it('holds both sides of a disputed order or acceptance even if the extra job is unknown',()=>{
    for (const doc of [
      {...receipt,id:'SIM-R998',job:'SIM-J999',order:'SIM-O999'},
      {...invoice,id:'SIM-I998',job:'SIM-J999'},
    ]) {
      for (const docs of [[doc,...base],[...base,doc]]) {
        assert.equal(run(docs).matched,0)
        assert.equal(run(docs).unassigned.length,1)
      }
    }
    const duplicate={...receipt,id:'SIM-R777',job:'SIM-J101',order:'SIM-O101'}
    assert.equal(reconcilePostage({...sample,documents:[...sample.documents,duplicate]}).matched,0)
  })

  it('checks each gross rate even when net totals agree and allows an evidenced discount below the range',()=>{
    function check(a:number,b:number) {
      const postageCents=3*(a+b)-300
      return run([{...statement,postageCents,bands:[{pieces:300,unitTenThousandths:a},{pieces:300,unitTenThousandths:b}]},
        {...invoice,postageCents:postageCents+100},{...receipt,totalAdjustedCents:postageCents}])
    }
    assert.equal(check(4530,4530).matched,1)
    assert.equal(check(3000,3000).matched,0)
    assert.equal(check(4530,4960).matched,0)
    assert.equal(check(4520,4950).matched,0)
    const unexpected=run([{...statement,discountPerPieceTenThousandths:100,postageCents:27252},
      {...invoice,postageCents:27352},{...receipt,totalAdjustedCents:27252}])
    assert.match(unexpected.rows[0].issues.join(),/discount/)
    assert.equal(unexpected.matched,0)
  })

  it('holds unsupported eligibility, stale prebilling, excessive cost and invalid band arithmetic',()=>{
    for (const change of [{preparation:'unknown'},{preparation:'full_rate'},{fullServicePieces:601},
      {discountPerPieceTenThousandths:0},{bands:[{pieces:300,unitTenThousandths:9184}]},
      {bands:[{pieces:600,unitTenThousandths:4530}]}]) {
      assert.equal(run([{...statement,...change},invoice,receipt]).matched,0)
    }
    for(const change of [{eligibility:'unknown'},{eligibility:'full_rate'},{estimatedOn:order.mailDate},
      {estimatedOn:'2026-01-01'},{preparedAs:'unknown'}]) assert.equal(run(base,{...order,...change}).matched,0)
    const overpriced=run([{...statement,bands:[{pieces:600,unitTenThousandths:5100}],postageCents:30300},
      {...invoice,postageCents:30400},{...receipt,totalAdjustedCents:30300}])
    assert.match(overpriced.rows[0].issues.join(),/exceeds/)
    assert.equal(overpriced.cents,0)
  })

  it('rejects mixed tenants, invalid values, unexpected fields and untrusted replacement orders',()=>{
    for(const change of [{tenant:'SIM-OTHER'},{quantity:0},{quantity:1.5},{postageCents:-1},
      {postageCents:Number.MAX_SAFE_INTEGER},{mailDate:'2027-02-30'},{id:'record'},{privateField:'forbidden'}]) {
      assert.throws(()=>run([...base,{...invoice,...change}]))
    }
    assert.throws(()=>reconcilePostage({...sample,orders:[order,order]}))
    assert.throws(()=>reconcilePostage({...sample,orders:[order,{...order,job:'SIM-J199'}]}))
    assert.equal(run([]).rows[0].status,'waiting')
  })

  it('imports separate fictional files atomically and blocks malformed, oversized and mixed batches',async()=>{
    const files=base.map(d=>file(JSON.stringify([d])))
    assert.equal(run(await readFictionalFiles(files)).matched,1)
    for(const inputs of [[],[...files,file('bad')],[file('[]')],[file('{}')],[file('[]',300000)],
      [file(JSON.stringify(base),1,'bad.pdf')],[...files,file(JSON.stringify([order]))],
      Array(13).fill(files[0]),[file(JSON.stringify(Array(301).fill(invoice)))]]) {
      await assert.rejects(readFictionalFiles(inputs))
    }
  })
})
