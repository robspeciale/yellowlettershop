import { strict as assert } from 'node:assert'
import { describe, it } from 'mocha'
import { approvedRun, reviewer, supplierPacket } from './combined-invoice.fixture'
import { apportion, customerView, reviewCombined } from './combined-invoice'

function matched(packet=supplierPacket(),run=approvedRun()) {
  const result=reviewCombined(reviewer,packet,run)
  assert(result.status==='matched')
  return result
}

function held(packet:unknown,run=approvedRun()) {
  const result=reviewCombined(reviewer,packet,run)
  assert.equal(result.status,'review')
  assert.deepEqual(Object.keys(result).sort(),['reason','status'])
}

describe('One combined fictional Redstone invoice',()=>{
  it('balances every invoice line, correction, customer contribution and the loss inside the profitable run',()=>{
    const result=matched()
    assert.deepEqual(result.rows.map(r=>[
      r.id,r.pieces,r.printCents,r.handlingCents,r.postageCents,r.creditCents,r.otherCents,
      r.costCents,r.revenueCents,r.contributionCents,
    ]),[
      ['SIM-ORDER-A',101,1853,81,8282,0,0,10216,12500,2284],
      ['SIM-ORDER-B',125,2294,100,10377,127,0,12644,20000,7356],
      ['SIM-ORDER-C',275,5046,220,22550,0,608,28424,27000,-1424],
    ])
    assert.deepEqual([result.grossCents,result.creditCents,result.netCents,result.revenueCents,
      result.contributionCents,result.losses],[51411,127,51284,59500,8216,['SIM-ORDER-C']])
    assert.equal((100*result.contributionCents/result.revenueCents).toFixed(2),'13.81')
    for (const r of result.rows) assert.equal(r.postageCents-r.creditCents,r.pieces*82)
    assert.equal(result.rows.reduce((n,r)=>n+r.contributionCents,0),59500-51284)
  })

  it('allocates exact cents under ties, reverse input, unequal shares, zeros and large amounts',()=>{
    const parts=supplierPacket().breakdown.segments
    const tied=parts.map(p=>({...p,pieces:1}))
    assert.deepEqual(Object.fromEntries(apportion(1,[...tied].reverse())),
      {'SIM-P01':1,'SIM-P02':0,'SIM-P03':0})
    for (const input of [tied,parts,parts.map((p,i)=>({...p,pieces:i===0?999998:1}))]) {
      const count=input.reduce((n,p)=>n+p.pieces,0)
      for (const total of [0,1,2,3,17,401,9193,41082,999999999,1000000000]) {
        const shares=apportion(total,input)
        assert.deepEqual(apportion(total,[...input].reverse()),shares)
        assert.equal([...shares.values()].reduce((a,b)=>a+b,0),total)
        for (const {segment,pieces} of input) {
          const value=shares.get(segment)!
          assert(Number.isSafeInteger(value) && Math.abs(value*count-total*pieces)<count)
        }
      }
    }
    for (const amount of [-1,0.01,NaN,Infinity,1000000001]) assert.throws(()=>apportion(amount,parts))
    assert.throws(()=>apportion(1,[parts[0],parts[0]]))
    assert.throws(()=>apportion(1,[{...parts[0],pieces:0},parts[1]]))
  })

  it('counts one current invoice and one credit after replays, superseded versions and reordered segments',()=>{
    const packet=supplierPacket()
    const original=matched(packet)
    const invoice=packet.documents[0]
    assert(invoice.kind==='invoice')
    packet.documents.push(...packet.documents,{...invoice,version:1,postageCreditCents:0})
    packet.documents.reverse()
    packet.breakdown.credits.push({...packet.breakdown.credits[0]})
    packet.breakdown.segments.reverse()
    const replay=matched(packet)
    assert.deepEqual(replay,{...original,repeatedDocuments:3,repeatedCredits:1,superseded:1})
    assert.deepEqual(matched(JSON.parse(JSON.stringify(packet))),replay)
    const reordered=approvedRun()
    reordered.bookings.reverse()
    assert.deepEqual(matched(packet,reordered).rows.reverse(),original.rows)
  })

  it('rejects wrong or inflated credit evidence even when the aggregate total is unchanged',()=>{
    for (const change of [{id:'SIM-C99'},{invoiceId:'SIM-I999'},{version:1},{job:'SIM-J999'},
      {segment:'SIM-P03'},{line:'SIM-L99'},{cents:128},{cents:-127},{cents:127.5}]) {
      const p=supplierPacket()
      const credit={...p.breakdown.credits[0],...change}
      p.breakdown.credits.push(credit)
      held(p)
      p.breakdown.credits=[credit]
      held(p)
    }
    const missing=supplierPacket()
    missing.breakdown.credits=[]
    held(missing)
    const moved=supplierPacket()
    moved.breakdown.excess.segment=moved.breakdown.credits[0].segment='SIM-P01'
    held(moved)
    const extra=supplierPacket()
    extra.breakdown.other.segment='SIM-P02'
    held(extra)
  })

  it('holds missing, provisional, disputed, duplicate or stale documents without partial totals',()=>{
    const {documents,breakdown}=supplierPacket()
    for (const doc of documents) {
      held({breakdown,documents:documents.filter(d=>d!==doc)})
      for (const change of [{quantity:500},{order:'SIM-O999'},{revision:1},{job:'SIM-J999'},
        {tenant:'SIM-OTHER'},{mailClass:'standard'},{format:'4x6'}]) {
        held({breakdown,documents:documents.map(d=>d===doc?{...d,...change}:d)})
      }
    }
    const [invoice,statement,receipt]=documents
    for (const change of [{final:false},{version:1},{version:3},{printCents:9194,handlingCents:400},
      {id:'SIM-I888'},{postageCents:41210,postageCreditCents:128},{postageCreditCents:0}]) {
      held({breakdown,documents:[{...invoice,...change},statement,receipt]})
    }
    held({breakdown,documents:[...documents,{...invoice,printCents:9194}]})
    held({breakdown,documents:[...documents,{...invoice,id:'SIM-I702'}]})
    held({breakdown,documents:[invoice,statement,{...receipt,accepted:false}]})
    held({breakdown,documents:[invoice,statement,{...receipt,totalAdjustedCents:41081}]})
    held({breakdown,documents:[invoice,{...statement,postageCents:41083},receipt]})
    held({breakdown,documents:[...documents,{...statement,id:'SIM-S888',job:'SIM-J777',order:'SIM-O888'}]})
  })

  it('requires a complete independent mapping and unchanged approvals even with identical aggregate quantities',()=>{
    const {documents,breakdown}=supplierPacket()
    const [a,b,c]=breakdown.segments
    for (const change of [{totalCents:51283},{version:1},{invoiceId:'SIM-I999'},{revision:1},
      {job:'SIM-J999'},{segments:[a,b]},{segments:[a,a,c]},{segments:[a,b,{...c,revision:2}]},
      {segments:[{...a,pieces:102},{...b,pieces:124},c]},{segments:[{...a,segment:'SIM-P09'},b,c]},
      {revenueCents:1000000}]) held({documents,breakdown:{...breakdown,...change}})
    for (const change of [{mappingVerified:false},{proofApproved:false},{captureConfirmed:false},
      {approvedRevision:2},{quoteSignature:'old'},{envelope:'SIM-OTHER'}]) {
      const run=approvedRun()
      Object.assign(run.bookings[0].order,change)
      held(supplierPacket(),run)
    }
    for (const change of [{customer:'SIM-CLIENT-B'},{tenant:'SIM-TEAM-B'},{writtenApproved:false},
      {portalApproved:false},{revision:2},{id:'SIM-ORDER-C'}]) {
      const run=approvedRun()
      Object.assign(run.bookings[0].mailed,change)
      held(supplierPacket(),run)
    }
    const doubled=approvedRun()
    doubled.bookings[1].agreedCents+=5000
    held(supplierPacket(),doubled)
  })

  it('denies staff details on lost access, customer roles or a foreign workspace before parsing',()=>{
    for (const role of ['admin','super_admin']) {
      assert.equal(reviewCombined({...reviewer,role},supplierPacket()).status,'matched')
    }
    for (const change of [{verified:false},{workspace:'SIM-TEAM-A'},{role:'member'},{role:'owner'}]) {
      for (const input of [supplierPacket(),null]) {
        assert.deepEqual(reviewCombined({...reviewer,...change},input),{status:'denied'})
      }
    }
  })

  it('discloses only each customer’s own unchanged order, amount and tracking, never group economics',()=>{
    const {bookings}=approvedRun()
    const packet=supplierPacket()
    const documentText=JSON.stringify(packet)
    for (const {order,agreedCents} of bookings) {
      const scope={tenant:order.tenant,customer:order.customer,verified:true}
      const expected={id:order.id,quantity:order.selection.quantity,status:'mailed',
        tracking:'TRACK-'+order.id,agreedCents}
      assert.deepEqual(customerView(scope,order.id),expected)
      assert.equal(customerView({...scope,verified:false},order.id),null)
      for (const {order:other} of bookings.filter(b=>b.order.id!==order.id)) {
        assert.equal(customerView(scope,other.id),null)
        assert.equal(customerView({...scope,tenant:other.tenant},order.id),null)
        assert.equal(customerView({...scope,customer:other.customer},order.id),null)
      }
      for (const privateId of [order.tenant,order.customer,order.id]) assert(!documentText.includes(privateId))
      const report=matched(packet)
      report.rows[0].revenueCents=0
      assert.deepEqual(customerView(scope,order.id),expected)
    }
  })
})
