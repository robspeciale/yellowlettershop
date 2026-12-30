import { strict as assert } from 'node:assert'
import { describe, it } from 'mocha'
import { demoBatchOrder, planBatches } from '@/lib/orders/batch-planner'
import { type BatchSelection } from '@/lib/orders/batch-policy'
import { demoQueue } from '@/lib/orders/smart-batch-demo'
import { planQueue, reviewQueue, type SmartInput } from '@/lib/orders/smart-batch'
import { qualification } from '@/lib/orders/smart-cost'
import { smartOrder } from '@/lib/orders/smart-ready'

const now='2027-01-22T15:00:00Z'
function piece(ref:string,quantity:number,options:Partial<BatchSelection>={}) {
  return smartOrder(demoBatchOrder('SIM-'+ref,{
    format:'4x6',quantity,mailClass:'standard',method:'indicia',tracking:'none',
    stock:'100# dull',finishing:'4/4',service:quantity<250?'economy':null,...options,
  }),'2027-01-22T14:00:00Z')
}
function queue(orders:SmartInput['orders'],qualified:number[][]=[]):SmartInput {
  return {now,orders,costs:{setupCents:400,extraTemplateCents:700,
    qualifications:qualified.map(group=>qualification(group.map(i=>orders[i]),now))}}
}
const options=(input:SmartInput)=>{
  const {recommended,baseline,alternatives}=planQueue(input)
  return [recommended,baseline,...alternatives]
}

describe('Smart Batch Planner · comparing whole fictional queues',()=>{
  it('prices every order, including the two smaller orders and the effect of stranding either one',()=>{
    const input=demoQueue('standard')
    const {recommended,baseline,alternatives,liveRelease}=planQueue(input)
    assert.equal(liveRelease,false)
    assert.deepEqual(baseline.runs.map(r=>r.ids),planBatches(input.orders.map(o=>o.order),now).groups.map(g=>g.ids))
    assert.equal(recommended.runs[0].quantity,1420)
    assert.equal(recommended.contributionCents,88716)
    const separate=alternatives.find(o=>o.runs.some(r=>r.quantity===220))!
    const small=separate.runs.find(r=>r.quantity===220)!
    assert.deepEqual([small.printShort,small.postalShort,small.printCents,small.adjustmentCents],[30,0,5000,2030])
    assert.equal(separate.savingsCents,-1730)
    assert.equal(separate.selectable,false)
    const stranded=alternatives.find(o=>o.runs.some(r=>r.quantity===1280) && o.waiting.length)!
    assert.deepEqual(stranded.waiting,['SIM-140'])
    assert.equal(stranded.waitingDays,21)
    assert.equal(stranded.savingsCents,null)
    assert.equal(stranded.contributionCents,null)
    assert.equal(recommended.stranded,0)
    assert.equal(recommended.misses,0)
  })

  it('keeps 95 out of a 170-piece pool until the validation, proof and capture are current',()=>{
    const pending=demoQueue('pending')
    const first=planQueue(pending)
    assert.deepEqual(first.forecast.map(o=>[o.id,o.min,o.max]),[['SIM-95',85,95]])
    assert.equal(first.recommended.contributionCents,104916)
    const small=first.alternatives.flatMap(o=>o.runs).find(r=>r.quantity===170)!
    assert.deepEqual([small.printShort,small.postalShort,small.postageCents],[80,30,null])
    for (const option of options(pending)) {
      assert.ok(option.runs.some(run=>run.ids.includes('SIM-1500')))
      assert.ok(!option.runs.some(run=>run.ids.includes('SIM-95')))
    }
    const paid=demoQueue('validated')
    const next=planQueue(paid)
    assert.deepEqual(next.recommended.runs.map(r=>r.quantity).sort((a,b)=>a-b),[265,1500])
    assert.equal(next.recommended.contributionCents,110172)
    assert.equal(next.recommended.savingsCents,300)
    assert.equal(next.baseline.contributionCents,109872)
    assert.equal(next.recommended.runs.reduce((n,r)=>n+r.setupCents!,0),800)
    assert.equal(next.baseline.runs[0].setupCents,400)
    assert.equal(next.ready.find(r=>r.id==='SIM-95')!.submitted,100)
    assert.equal(reviewQueue(paid,first.snapshot,first.recommended.key,'select','Old forecast',[]).ok,false)
    pending.orders[2].cancelled=true
    assert.equal(planQueue(pending).recommended.contributionCents,first.recommended.contributionCents)
  })

  it('prefers two economical small groups plus the large order and ignores input ordering',()=>{
    const input=queue([piece('A',120),piece('B',130),piece('C',140),piece('D',110),piece('E',1200)],
      [[0,1],[2,3],[4],[0,1,2,3,4]])
    const result=planQueue(input)
    assert.deepEqual(result.recommended.runs.map(run=>run.quantity),[250,250,1200])
    assert.equal(result.recommended.savingsCents,600)
    const reversed=planQueue({...input,orders:[...input.orders].reverse()})
    assert.equal(reversed.snapshot,result.snapshot)
    assert.equal(reversed.recommended.key,result.recommended.key)
    input.costs.extraTemplateCents=100
    assert.equal(planQueue(input).recommended.runs.length,1)
  })

  it('checks boundaries after exclusions and keeps the print target independent of presort',()=>{
    for(const count of [199,200,249,250,499,500]) {
      for(const mailClass of ['standard','first_class'] as const) {
        const input=queue([piece('X',count,{mailClass,service:'guaranteed'})])
        input.orders[0].submitted=count+1
        input.orders[0].validated=count+1
        input.costs.qualifications=[qualification(input.orders,now)]
        const run=planQueue(input).baseline.runs[0]
        assert.equal(run.quantity,count)
        assert.equal(run.printShort,Math.max(0,250-count))
        assert.equal(run.postalShort,Math.max(0,(mailClass==='standard'?200:500)-count))
        assert.equal(run.qualified,run.postalShort===0)
        assert.equal(run.printCents,count<250?5000:Math.round(count*13.5))
      }
    }
  })

  it('permits a compatible 1 + 2113, preserves individual restrictions and never double assigns',()=>{
    const first=demoQueue('first')
    assert.equal(planQueue(first).recommended.contributionCents,128968)
    assert.equal(planQueue(first).recommended.runs[0].quantity,2114)
    const mixed=queue([...first.orders,piece('FOREVER',100,{method:'forever',mailClass:'first_class'}),
      piece('PRIVATE',100,{tracking:'isolated',mailClass:'first_class'}),
      piece('GLOSS',500,{stock:'100# gloss',mailClass:'first_class'}),piece('STD',700)])
    for (const option of options(mixed)) {
      for(const run of option.runs.filter(r=>r.ids.length>1)) assert.deepEqual(run.ids,['SIM-1','SIM-2113'])
      const refs=option.runs.flatMap(r=>r.ids).concat(option.waiting)
      assert.equal(new Set(refs).size,mixed.orders.length)
      assert.equal(refs.length,mixed.orders.length)
    }
  })

  it('keeps unmatched Economy waiting, protects Priority and makes no unsupported savings claim',()=>{
    const waiting=queue([piece('E',80),piece('F',140)],[[0,1]])
    assert.equal(planQueue(waiting).recommended.stranded,2)
    const rush=piece('URGENT',110,{service:'guaranteed',mailClass:'first_class'})
    const input=queue([rush])
    const plan=planQueue(input)
    assert.ok(plan.recommended.runs[0].cutoff)
    assert.equal(plan.recommended.runs[0].revenueCents,18750)
    assert.equal(plan.recommended.misses,0)
    const after={...input,now:new Date(Date.parse(rush.order.latestReleaseAt!)+1).toISOString()}
    assert.equal(planQueue(after).held.length,1)
    assert.equal(planQueue(after).recommended.misses,1)
    assert.equal(planQueue(after).recommended.savingsCents,null)
    const unknown=demoQueue('validated')
    unknown.costs.setupCents=null
    assert.equal(planQueue(unknown).recommended.selectable,false)
    assert.equal(planQueue(unknown).recommended.savingsCents,null)
  })

  it('records reviewed local decisions, blocks stale or duplicate selections and protects the tenant',()=>{
    const input=demoQueue('standard')
    const {snapshot,recommended:{key}}=planQueue(input)
    const choose=(next:SmartInput)=>reviewQueue(next,snapshot,key,'select','Confirmed the example',[])
    for(const change of ['reserved','cancelled','payment','approval','cost','time','revision','validation'] as const) {
      const next=structuredClone(input)
      const item=next.orders[0]
      if(change==='approval') item.order.proofApproved=false
      else if(change==='payment') item.payment='uncertain'
      else if(change==='cost') next.costs.setupCents=300
      else if(change==='time') next.now='2027-01-22T19:05:00Z'
      else if(change==='revision') item.order.revision++
      else if(change==='validation') item.final=79
      else item[change]=true
      assert.equal(choose(next).ok,false,change)
    }
    assert.equal(reviewQueue(input,snapshot,key,'select',' ',[]).ok,false)
    assert.equal(reviewQueue(input,snapshot,'unlisted','select','Test',[]).ok,false)
    const deferred=reviewQueue(input,snapshot,key,'defer','Check again',[])
    assert.ok(deferred.ok)
    const selected=reviewQueue(input,snapshot,key,'select','Keep all three',deferred.history)
    assert.ok(selected.ok)
    assert.equal(selected.history.length,2)
    assert.equal(selected.history[1].ids.length,3)
    assert.equal(reviewQueue(input,snapshot,key,'select','Replay',selected.history).ok,false)
    input.orders.push(structuredClone(input.orders[0]))
    assert.equal(planQueue(input).ready.length,3)
    input.orders[0].order.tenant='SIM-FOREIGN'
    assert.throws(()=>planQueue(input),/fictional YLS/)
  })

  it('bounds larger pools and discloses a partial comparison',()=>{
    const input=queue(Array.from({length:28},(_,i)=>piece(String(i),125,{mailClass:'first_class'})))
    const plan=planQueue(input)
    assert.equal(plan.partial,true)
    assert.ok(plan.compared<=4)
    assert.ok(plan.alerts.some(text=>text.includes('manually')))
  })
})
