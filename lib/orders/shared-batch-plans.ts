import {createHash, randomUUID} from 'node:crypto'
import {planQueue, reviewQueue} from './smart-batch'
import {demoQueue} from './smart-batch-demo'

// One synthetic customer per order. A selection is rebuilt on the server.
// The partial choice exercises contention with a different overlapping plan.
export function reviewedFixtures() {
  const orders:{id:string;buyer:string;attempt:string;label:string;quantity:number;cents:number;service:string}[]=[]
  const plans:{id:string;label:string;snapshot:string;choice:string;runs:{orders:string[];pieces:number}[];cents:number}[]=[]
  for(const scenario of ['standard','validated','first'] as const) {
    const input=demoQueue(scenario)
    const queue=planQueue(input)
    const ids=new Map<string,string>()
    for(const {order,revenueCents,final} of input.orders) {
      if(!final || !revenueCents || final!==order.selection.quantity) throw Error('Check validated count')
      const id=randomUUID()
      ids.set(order.id,id)
      orders.push({id,buyer:randomUUID(),attempt:randomUUID(),label:order.id,
        quantity:final,cents:revenueCents,service:order.selection.mailClass})
    }
    const label={standard:'Standard · all three orders',validated:'Standard · two runs',first:'First Class · two orders'}
    const choices=[queue.recommended]
    if(scenario==='standard') choices.push(queue.alternatives.find(x=>x.stranded===1 && x.selectable)!)
    for(const option of choices) {
      if(!option || option.servedCents===null ||
        !reviewQueue(input,queue.snapshot,option.key,'select','Fictional review',[]).ok) {
        throw Error('Unconfirmed planner selection')
      }
      const runs=option.runs.map(run=>({orders:run.ids.map(id=>ids.get(id)!),pieces:run.quantity}))
      if(runs.some(run=>run.orders.some(id=>!id))) throw Error('Missing order mapping')
      plans.push({id:randomUUID(),label:option.stranded?'Standard · two orders, one waiting':label[scenario],
        snapshot:createHash('sha256').update(queue.snapshot).digest('hex'),choice:option.key,
        runs,cents:option.servedCents})
    }
  }
  return {orders,plans}
}
