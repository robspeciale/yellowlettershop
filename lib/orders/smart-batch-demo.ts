import { demoBatchOrder } from './batch-planner'
import { smartOrder, type SmartOrder } from './smart-ready'
import { qualification } from './smart-cost'
import type { SmartInput } from './smart-batch'

const now='2027-01-22T15:00:00Z'

export function demoQueue(scenario:'standard'|'pending'|'validated'|'first'):SmartInput {
  const first=scenario==='first'
  const pieces=first?[1,2113]:scenario==='standard'?[80,140,1200]:[110,60,95,1500]
  const orders=pieces.map(quantity=>{
    const order=demoBatchOrder('SIM-'+quantity,{
      format:'4x6',quantity,mailClass:first?'first_class':'standard',method:'indicia',
      stock:'100# dull',finishing:'4/4',tracking:'none',service:quantity<250?'economy':null,
    })
    if(quantity===95 && scenario==='pending') order.proofApproved=order.captureConfirmed=false
    if(quantity>=250) order.latestReleaseAt='2027-01-22T19:00:00Z'
    const item=smartOrder(order,quantity>=250 || quantity===95 ? '2027-01-22T14:00:00Z':'2027-01-01T15:00:00Z')
    // Preserve the original wait and capture. A new fictional validation
    // covers the proposed mailing, independent of the old authorization.
    item.validatedAt=now
    if(quantity===95) {
      item.submitted=100
      if(scenario==='pending') {
        item.validated=item.final=null
        item.validatedAt=null
      }
    }
    return item
  })
  // Explicit fictional mailing evidence for these exact runs. Never generate
  // qualification from a planner result, a ZIP count or the number of pieces.
  const examples=first?[[2113],[1,2113]]:scenario==='standard'?
    [[80,140],[1200],[80,1200],[140,1200],[80,140,1200]]:
    [[1500],[110,1500],[60,1500],[60,110,1500],...(scenario==='validated'?
      [[60,110,95],[110,95],[95,1500],[110,95,1500],[60,95,1500],[60,110,95,1500]]:[])]
  const byId=new Map(orders.map(item=>[item.order.id,item]))
  const group=(refs:number[]):SmartOrder[]=>refs.map(ref=>byId.get('SIM-'+ref)!)
  return {now,orders,costs:{setupCents:400,extraTemplateCents:700,
    qualifications:examples.map(counts=>qualification(group(counts),now))}}
}
