import { createRoot } from 'react-dom/client'
import { useState } from 'react'
import { Button } from '@/components/ui/button'
import { OrderStatusBadge } from '@/components/orders/order-status-badge'
import { OrderDispatchPanel } from '@/components/admin/orders/order-dispatch-panel'
import { ProofDecision } from '@/components/orders/proof-decision'
import { summarizeOrderRow, type MailingReview, type OrderSummary } from '@/lib/orders/order-summary'

const scenarios = ['Unused hold', 'Payment uncertain', 'Paid order', 'Current proof', 'Staff exclusion', 'Staff lookup error', 'Staff verification', 'Printer review', 'Pilot closed'] as const
const id = '1a111111-0000-4000-8000-000000000001'
const staff = '1a111111-0000-4000-8000-000000000002'
type Scenario = typeof scenarios[number]
function owner(scenario: Scenario): OrderSummary {
  const paid = scenario === 'Paid order', usable = scenario === 'Unused hold'
  const pending = scenario === 'Payment uncertain'
  const order = summarizeOrderRow({
    id, status:paid ? 'processing':'submitted', payment_status:paid ? 'captured':'authorized',
    amount_authorized:15, record_count:1, proof_urls:['proof'], total_cost:15,
    proof_approved_at:pending || paid ? new Date().toISOString() : null,
  })
  order.proofApprovalDeadline = new Date(Date.now()+3600000).toISOString()
  order.proofRevision = 'a'.repeat(64)
  if (scenario !== 'Current proof') {
    order.mailingReview = pending ? 'unverified' : 'excluded'
    order.displayStatus = 'review'
    if (usable) order.canReleaseMailingHold = true
  }
  return order
}

let scenario: Scenario = 'Unused hold'
const indicators: Partial<Record<Scenario,MailingReview>> = {
  'Staff exclusion':'excluded', 'Staff verification':'unverified', 'Printer review':'production',
}
// Fail on any unexpected read or attempted action. No provider credentials
// enter the bundle. Simulate the server view, including a failed refresh.
window.fetch = async (url,options) => {
  if (String(url) !== '/api/admin/orders/'+id+'/dispatch' || (options?.method ?? 'GET') !== 'GET') {
    document.title = 'Unexpected request'
    throw Error('Read-only exercise')
  }
  const selected = scenario
  await new Promise(resolve=>setTimeout(resolve,250))
  if (selected === 'Staff lookup error') return new Response(null,{status:503})
  return Response.json({
    dispatch:null, orderStatus:'processing', submissionEnabled:false, mailingReview:indicators[selected],
  })
}
function Exercise() {
  const [selected,change] = useState<Scenario>(scenario)
  const [narrow,setNarrow] = useState(false)
  const order = owner(selected)
  const customer = scenarios.indexOf(selected) < 4
  const [attempted, setAttempted] = useState(false)
  return (
    <div className="mx-auto max-w-2xl p-4">
      <h1 className="mb-4 text-lg font-semibold">Fictional order · Local status check</h1>
      <nav aria-label="Examples" className="mb-6 flex flex-wrap gap-2">
        {scenarios.map(name=><Button key={name} variant="outline" aria-pressed={selected===name} size="sm"
          onClick={()=>{ scenario=name; change(name) }}>{name}</Button>)}
        <Button size="sm" onClick={()=>setNarrow(!narrow)}>{narrow ? 'Full width' : 'Narrow view'}</Button>
      </nav>
      <section aria-label={customer?'Customer view':'Staff view'} style={{maxWidth:narrow?328:'100%'}}>
        {customer ? <>
          <OrderStatusBadge status={order.displayStatus} className="mb-3" />
          <ProofDecision key={selected} order={order} proofReady retry={async()=>{ setAttempted(true) }}>
            <div>Fictional proof</div>
          </ProofDecision>
        </> : <OrderDispatchPanel key={selected} orderId={id} viewer={staff} />}
        {attempted && <p role="alert">Unexpected action</p>}
      </section>
    </div>
  )
}
createRoot(document.querySelector('main')!).render(<Exercise />)
