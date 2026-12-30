// Child process only. Test the actual owner and order handlers against fictional rows.
import {strict as assert} from 'node:assert'
import {createHash,randomUUID} from 'node:crypto'
import {NextRequest} from 'next/server'
import {proofReview} from '@/lib/orders/proof-review'

type Row=Record<string,unknown>
const owner=randomUUID(),id=randomUUID(),draft=randomUUID(),attemptId=randomUUID()
const intent='pi_example',charge='ch_example',quote='a'.repeat(64),digest='b'.repeat(64)
const when=(delta:number)=>new Date(epoch+delta).toISOString()
const epoch=Date.now()
const before=when(8*3600_000)
const review={draftRevision:when(-4_000_000),approvedAt:when(-3_100_000),expiresAt:when(-1_400_000),
  amountCents:1250,previewId:randomUUID(),pdfHash:digest}
const approval={approvedAt:review.approvedAt,approvedBy:owner,designLocked:true,termsAccepted:true,quoteRevision:quote}
const payment={paymentIntentId:intent,livemode:false,quoteRevision:quote,amount:12.5,currency:'usd',status:'authorized'}
const metadata={attempt_id:attemptId,capture_before:before,charge_id:charge,checkout_draft_id:draft,
  checkout_review:review,pricing_inputs:{quoteRevision:quote},order_state:{approval,payment}}
const order={id,created_by:owner,status:'submitted',submitted_at:when(-3_000_000),created_at:when(-3_000_000),
  payment_status:'authorized',stripe_payment_intent_id:intent,total_cost:12.5,amount_authorized:12.5,
  amount_captured:null,amount_refunded:null,captured_at:null,refunded_at:null,proof_approved_at:null,
  proof_approved_by:null,proof_urls:null,record_count:10,metadata}
const attempt={id:attemptId,draft_id:draft,owner_id:owner,intent_id:intent,charge_id:charge,
  capture_before:before,quote_revision:quote,amount_cents:1250,order_id:null,decision:null,decided_at:null}
const saved={id:draft,user_id:owner,updated_at:review.draftRevision,status:'active',
  order_state:{size:'small',count:10},expires_at:when(8*3600_000)}
const draftHash=createHash('sha256').update('{"count":10,"size":"small"}').digest('hex')
const record={draft_hash:draftHash,owner_id:owner,draft_id:draft,preview_id:review.previewId,pdf_hash:digest,
  draft_revision:review.draftRevision,amount_cents:1250,quote_revision:quote,approval_id:randomUUID(),
  issued_at:when(-3_200_000),approved_at:review.approvedAt,expires_at:review.expiresAt}
const original={orders:order,checkout_attempts:attempt,checkout_reviews:record,order_drafts:saved}
let tables:Record<string,Row>=structuredClone(original)
let viewer:string|null=owner
let lost=false,offline=false,unreadable=false
let duringReview:(()=>void)|undefined
let onWrite:(()=>void)|undefined
let reads=0,links=0,closed=0,external=0
function stub(name:string,exports:unknown){
  const filename=require.resolve(name)
  require.cache[filename]={id:filename,filename,loaded:true,exports} as NodeModule
}
const db={from(table:string) {
  assert.ok(Object.hasOwn(original,table),table)
  const filters:Row={}
  let patch:Row|undefined,lower=0
  const read=()=>{
    reads++
    if (table==='checkout_reviews') duringReview?.()
    if (table==='orders') assert.deepEqual(filters,{id,created_by:viewer})
    const row=tables[table]
    if (table==='checkout_attempts' && unreadable) throw Error('private failure')
    if (patch && table==='checkout_attempts') {
      onWrite?.()
      if(offline)return {error:{message:'private failure'},data:null}
      assert.deepEqual(patch,{order_id:id})
      assert.deepEqual(filters,{...attempt})
    }
    if (!row || (lower && Date.parse(String(row.capture_before))<=lower) ||
        Object.entries(filters).some(([k,v])=>(row[k]??null)!==v))return {data:null,error:null}
    if (patch) {
      if (table==='checkout_attempts') {
        Object.assign(row,patch)
        links++
        if (lost) { lost=false; throw Error('private interruption') }
      } else {
        assert.equal(table,'order_drafts')
        assert.deepEqual(patch,{status:'submitted'})
        assert.deepEqual(filters,{id:draft,user_id:owner,status:'active',updated_at:review.draftRevision})
        Object.assign(row,patch)
        closed++
      }
    }
    return {data:structuredClone(row),error:null}
  }
  return {
    select(){return this},
    eq(k:string,v:unknown){filters[k]=v;return this},
    gt(k:string,v:string){assert.equal(k,'capture_before');lower=Date.parse(v);return this},
    is(k:string,v:null){filters[k]=v;return this},
    match(values:Row){Object.assign(filters,values);return this},
    update(value:Row){patch=value;return this},
    single:read,maybeSingle:read,then(fn:(v:unknown)=>unknown){return fn(read())},
  }
}}
async function run(){
  global.fetch=async()=>{external++;throw Error('Offline')}
  process.env.STRIPE_SECRET_KEY='sk_test_offline'
  stub('@/utils/supabase/server',{createClient:()=>({auth:{getUser:()=>({data:{user:viewer?{id:viewer}:null}})}})})
  stub('@/utils/supabase/service',{createClient:()=>db})
  // This fixture isolates checkout. The full postcard rehearsal rechecks the mailing separately.
  const actual=await import('@/lib/orders/customer-fulfillment')
  stub('@/lib/orders/customer-fulfillment',{...actual,checkCustomerShipments:async (_owner:string,rows:unknown[])=>rows})
  const api=await import('@/app/api/orders/[orderId]/route')
  const url='http://localhost/api/orders/'+id
  const inspect=async()=>{
    const res=await api.GET(new NextRequest(url),{})
    assert.equal(res.status,200)
    assert.equal(res.headers.get('Cache-Control'),'private, no-store')
    const json=await res.json()
    for(const token of [owner,draft,intent,charge,attemptId,record.approval_id,digest,quote,review.previewId,draftHash])
      assert.ok(!JSON.stringify(json).includes(token))
    return json.order
  }
  const recover=async(status:number,body:unknown={action:'restore_link'},expected=viewer,address=url)=>{
    const headers:Record<string,string>={'Content-Type':'application/json'}
    if (expected) headers['X-YLS-Viewer']=expected
    const res=await api.POST(new NextRequest(address,{method:'POST',headers,body:JSON.stringify(body)}),{})
    const json=await res.json()
    assert.equal(res.status,status,JSON.stringify(Object.keys(json)))
    if(status!==401)assert.equal(res.headers.get('Cache-Control'),'private, no-store')
    if(status===200)assert.deepEqual(json,{linked:true})
    else assert.ok(json.error && !JSON.stringify(json).includes('private'))
  }
  const first=await inspect()
  assert.equal(first.paymentReview,'restore_link')
  assert.equal(first.proofApprovalDeadline,null)
  assert.ok(!proofReview(first).canRelease && !proofReview(first).canApprove)
  assert.deepEqual(tables,original)
  const count=reads
  viewer=null
  await recover(401)
  viewer=owner
  await recover(409,undefined,randomUUID())
  await recover(409,undefined,null)
  for (const body of [{},{action:'restore_link',orderId:id},{action:'approve'},{action:'restore_link',draft}])
    await recover(400,body)
  await recover(400,undefined,owner,url+'?owner=example')
  await recover(400,undefined,owner,'http://localhost/api/orders/invalid')
  assert.equal(reads,count)
  viewer=randomUUID()
  await recover(404)
  viewer=owner
  for(const [table,changes] of Object.entries({
    checkout_attempts:{id:randomUUID(),owner_id:randomUUID(),intent_id:intent+'2',draft_id:randomUUID(),order_id:randomUUID(),
      charge_id:charge+'2',quote_revision:'c'.repeat(64),capture_before:when(7*3600_000),decision:'capture',decided_at:when(-1),amount_cents:1249},
    orders:{amount_authorized:11,total_cost:12.501,amount_captured:1,amount_refunded:1,captured_at:when(-1),
      refunded_at:when(-1),payment_status:'canceled',status:'failed',proof_urls:['private'],proof_approved_by:owner,
      proof_approved_at:when(-1),submitted_at:when(-500)},
    checkout_reviews:{draft_hash:'f'.repeat(64),draft_id:randomUUID(),preview_id:randomUUID(),approval_id:null,owner_id:randomUUID(),
      draft_revision:when(-10),quote_revision:'c'.repeat(64),pdf_hash:'d'.repeat(64),amount_cents:1,
      approved_at:when(-2_000_000),expires_at:when(30_000)},
    order_drafts:{user_id:randomUUID(),status:'abandoned',updated_at:when(-100),
      expires_at:when(-5),order_state:{count:11,size:'small'}},
  })) {
    for(const [k,v] of Object.entries(changes)){
      tables=structuredClone(original)
      tables[table][k]=v
      await recover(409)
      assert.equal(links,0,table+'.'+k)
    }
  }
  for(const change of [{checkout_draft_id:undefined},{checkout_draft_id:randomUUID()},{proof_sha256:digest},
    ...[{currency:'eur'},{amount:12.501},{paymentIntentId:'pi_other'},{livemode:true}].map(p=>({
      order_state:{approval,payment:{...payment,...p}},
    })),
  ]){
    tables=structuredClone(original)
    Object.assign(tables.orders.metadata as Row,change)
    await recover(409)
  }
  tables=structuredClone(original)
  for(const mutate of [
    ()=>{tables.order_drafts.order_state={count:9,size:'small'}},
    ()=>{tables.order_drafts.expires_at=when(-1)},
    ()=>{tables.checkout_reviews.approval_id=randomUUID()},
  ]){
    tables=structuredClone(original)
    let lookups=0
    duringReview=()=>{if(++lookups===2)mutate()}
    await recover(409)
    assert.equal(lookups,2)
    assert.equal(links+closed,0)
  }
  duringReview=undefined
  tables=structuredClone(original)
  const past=when(-1000)
  tables.checkout_attempts.capture_before=past
  ;(tables.orders.metadata as Row).capture_before=past
  await recover(409)
  tables=structuredClone(original)
  unreadable=true
  assert.equal((await inspect()).paymentReview,'unverified')
  unreadable=false
  offline=true
  await recover(503)
  offline=false
  assert.deepEqual(tables,original)
  for(const change of [{decision:'release'},{order_id:randomUUID()},{charge_id:'ch_other'}]){
    tables=structuredClone(original)
    onWrite=()=>Object.assign(tables.checkout_attempts,change)
    await recover(409)
  }
  onWrite=undefined
  tables=structuredClone(original)
  assert.equal(links+closed,0)
  lost=true
  await recover(200)
  await recover(200)
  assert.equal(links,1)
  assert.equal(closed,1)
  assert.deepEqual(tables.orders,order)
  assert.deepEqual(tables.checkout_attempts,{...attempt,order_id:id})
  const restored=await inspect()
  assert.equal(restored.paymentReview,undefined)
  assert.ok(proofReview(restored).canRelease)
  assert.equal(restored.proofApprovalDeadline,when(4*3600_000))
  tables=structuredClone(original)
  await Promise.all([recover(200),recover(200)])
  assert.equal(links,2)
  assert.equal(closed,2)
  tables=structuredClone(original)
  const warnings:unknown[][]=[]
  const error=console.error
  try {
    console.error=(...items)=>{warnings.push(items)}
    onWrite=()=>{tables.order_drafts.updated_at=when(-1)}
    await recover(200)
    assert.equal(links,3)
    assert.equal(closed,2)
    assert.equal(tables.order_drafts.status,'active')
    assert.deepEqual(warnings,[['Submitted draft needs review']])
  } finally { console.error=error }
  assert.equal(external,0)
  console.log('Verified passive lookup, explicit owner recovery, lost result and competing requests')
}
run().catch(error=>{console.error(error);process.exitCode=1})
