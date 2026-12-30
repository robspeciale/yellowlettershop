// Run only inside the postcard simulation. Use the same requests as the wizard
// and owner page. No direct database edit repairs the lost checkout link.
import {strict as assert} from 'node:assert'
import {NextRequest} from 'next/server'
import {submitWithRecovery} from '@/lib/orders/submission'
import {proofReview} from '@/lib/orders/proof-review'
import type {OrderState} from '@/types/orders'

type Row=Record<string,unknown>

export async function recoverThroughOrder(state:Row,tables:Record<string,Row[]>,owner:string,calls:string[]) {
  const submit=await import('@/app/api/orders/submit/route')
  const draft=await import('@/app/api/orders/drafts/[id]/route')
  const detail=await import('@/app/api/orders/[orderId]/route')
  const proof=await import('@/app/api/orders/[orderId]/proof/route')
  const base='http://localhost'
  const requests:string[]=[]
  const previous=calls.slice()
  const id=await submitWithRecovery(state as Partial<OrderState>,async(path,opts)=>{
    requests.push(path)
    const req=new NextRequest(base+path,opts as ConstructorParameters<typeof NextRequest>[1])
    if (path==='/api/orders/submit') {
      assert.equal(opts?.method,'POST')
      const response=await submit.POST(req,{})
      assert.equal(response.status,500)
      assert.equal(tables.orders.length,1)
      assert.equal(tables.checkout_attempts[0].order_id,null)
      return response
    }
    assert.equal(path,'/api/orders/drafts/'+state.orderId)
    assert.equal(opts?.cache,'no-store')
    return draft.GET(req,{})
  })
  assert.deepEqual(requests,['/api/orders/submit','/api/orders/drafts/'+state.orderId])
  assert.deepEqual(calls,[...previous,'read'])
  assert.equal(id,tables.orders[0].id)
  const original=structuredClone(tables.orders[0])
  const attempt=tables.checkout_attempts[0]
  const before=structuredClone(attempt)
  const afterInsert=[...calls]
  const url=base+'/api/orders/'+id
  const headers={'X-YLS-Viewer':owner,'Content-Type':'application/json'}
  const read=async()=>{
    const response=await detail.GET(new NextRequest(url,{headers}),{})
    assert.equal(response.headers.get('X-YLS-Viewer'),'matched')
    assert.equal(response.headers.get('Cache-Control'),'private, no-store')
    assert.equal(response.status,200)
    return (await response.json()).order
  }
  const stopped=await read()
  assert.equal(stopped.paymentReview,'restore_link')
  assert.equal(proofReview(stopped).canRelease,false)
  assert.equal(proofReview(stopped).canRetryProof,false)
  assert.equal(tables.order_drafts[0].status,'active')
  assert.deepEqual(attempt,before)
  const retry=()=>proof.POST(new NextRequest(url+'/proof',{method:'POST',headers}),{})
  assert.equal((await retry()).status,409)
  const restore=()=>detail.POST(new NextRequest(url,{method:'POST',headers,body:JSON.stringify({action:'restore_link'})}),{})
  const replies=await Promise.all([restore(),restore()])
  for(const response of replies) {
    assert.equal(response.status,200)
    assert.equal(response.headers.get('X-YLS-Viewer'),'matched')
    assert.deepEqual(await response.json(),{linked:true})
  }
  const repaired=await read()
  assert.equal(repaired.paymentReview,undefined)
  assert.equal(proofReview(repaired).canApprove,false)
  assert.equal(proofReview(repaired).canRetryProof,true)
  assert.equal(proofReview(repaired).canRelease,true)
  assert.deepEqual(attempt,{...before,order_id:id,closed_draft_revision:before.review_draft_revision,pending_draft_id:null})
  assert.equal(tables.order_drafts[0].status,'submitted')
  assert.deepEqual(tables.orders,[original])
  assert.deepEqual(calls,afterInsert)
  // Preserve the pre-existing interrupted-render case, now reached by owner retry.
  assert.equal((await retry()).status,409)
  assert.deepEqual(calls,afterInsert)
  assert.equal(tables.orders[0].proof_urls,undefined)
  console.log('Verified saved order through draft recovery, explicit owner link and independent proof retry')
  return {orderId:id}
}
