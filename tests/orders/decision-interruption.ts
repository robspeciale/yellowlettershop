// These branches each start with their own copy of an unchanged, published
// fictional proof. Keep the untouched order for the ordinary payment exercise.
import {strict as assert} from 'node:assert'
import {mock} from 'node:test'
import {NextRequest} from 'next/server'
import {proofReview} from '@/lib/orders/proof-review'
import {proofDeadline} from '@/lib/payments/proof-deadline'

type Row=Record<string,unknown>
type Interruption={afterReservation?:()=>void}
type Post=(path:string,body:Row,status:number)=>Promise<unknown>

export async function interruptDecision(tables:Record<string,Row[]>,fault:Interruption,
  post:Post,calls:string[]) {
  const {GET}=await import('@/app/api/orders/[orderId]/route')
  const orders=tables.orders, attempts=tables.checkout_attempts
  const [original]=orders
  const metadata=original.metadata as Row
  const deadline=proofDeadline(metadata.capture_before)
  assert.ok(deadline && original.proof_urls && !original.proof_approved_at && !attempts[0].decision)
  const owner=String(original.created_by)
  const url='http://localhost/api/orders/'+original.id
  const headers={'X-YLS-Viewer':owner}
  const path='orders/[orderId]/approve'
  const accept={action:'approve',proofRevision:metadata.proof_sha256}
  const effects=()=>calls.filter(value=>value!=='read')
  const before=effects()
  for (const scenario of ['lost reply','cutoff']) {
    tables.orders=structuredClone(orders)
    tables.checkout_attempts=structuredClone(attempts)
    const [attempt]=tables.checkout_attempts
    const now=Date.now()
    const clock=mock.method(Date,'now',()=>now)
    try {
      // The reservation has committed. Simulate losing its reply or reaching
      // the four-hour cutoff before the separate approval write can start.
      fault.afterReservation=()=>{
        assert.equal(attempt.decision,'capture')
        delete fault.afterReservation
        if(scenario==='lost reply')throw Error('Fictional lost reservation receipt')
        clock.mock.mockImplementation(()=>Date.parse(deadline))
      }
      await post(path,accept,scenario==='cutoff'?409:500)
      assert.ok(!fault.afterReservation)
      assert.equal(attempt.decision,'capture')
      const frozen=structuredClone(attempt)
      assert.ok(frozen.decided_at)
      assert.deepEqual(tables.orders,orders)
      for (const tick of [now,Date.parse(deadline),Date.parse(deadline)+1]) {
        clock.mock.mockImplementation(()=>tick)
        const result=await GET(new NextRequest(url,{headers}),{})
        assert.equal(result.status,200)
        const {order}=await result.json()
        assert.equal(order.paymentReview,'capture_interrupted')
        assert.equal(order.proofRevision,metadata.proof_sha256)
        assert.equal(order.proofApprovalDeadline,null)
        const review=proofReview(order)
        assert.ok(!review.canApprove && !review.canRelease && !review.canRetryProof && !review.canReconcile && !review.canRestore)
        await post(path,accept,409)
        await post(path,{action:'reject'},409)
        await post(path,{...accept,action:'reconcile'},409)
        await post('orders/[orderId]/proof',{},409)
        assert.deepEqual(tables.orders,orders)
        assert.deepEqual(tables.checkout_attempts,[frozen])
        assert.deepEqual(effects(),before)
      }
    } finally {
      clock.mock.restore()
      delete fault.afterReservation
      tables.orders=orders
      tables.checkout_attempts=attempts
    }
  }
  console.log('Verified interrupted capture reservation and cutoff without approval, payment, release or handoff')
}
