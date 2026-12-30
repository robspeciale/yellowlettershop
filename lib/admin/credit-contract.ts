import { z } from 'zod'

// The current table uses decimal(10,2). Limit a verified read to one API
// snapshot. Multiple independent pages cannot establish a consistent balance.
export const creditReadLimit = 1000
export const creditDisplayLimit = 50
export const cents = (amount:number)=>Math.round(amount*100)
export const creditMoney = z.number().finite()
  .refine(n => Math.abs(cents(n)) < 10_000_000_000 && cents(n)/100===n)
const kind=z.enum(['credit','debit','refund_credit','promotional','adjustment'])
const signed=z.object({
  type:kind, amount:creditMoney.refine(n=>n!==0),
})
function correctSign(row:z.infer<typeof signed>) {
  if (row.type==='credit') return row.amount>0
  if (row.type==='debit') return row.amount<0
  return true
}
const id=z.string().uuid()
const revision=z.string().regex(/^[0-9a-f]{64}$/)
export const entryRequest=signed.extend({
  description:z.string().trim().min(1).max(500),revision,
  referenceId:z.string().trim().min(1).max(255).optional(),
  referenceType:z.string().trim().min(1).max(255).optional(),
}).strict().refine(correctSign)
export type RequestedEntry=z.infer<typeof entryRequest>

const instant=z.string().max(40).datetime({offset:true}).refine(value=>
  /^\d{4}-\d\d-\d\dT\d\d:\d\d:\d\d(?:\.\d{1,6})?(?:Z|[+-]\d\d:\d\d)$/.test(value) &&
  Number.isFinite(Date.parse(value)))
export const creditRow=signed.extend({
  id,created_at:instant,balance_after:creditMoney,description:z.string().refine(value=>!!value.trim()),
}).strict().refine(correctSign)
type Entry=z.infer<typeof creditRow>

// Date.parse alone discards PostgreSQL's last three fractional digits.
function microseconds(value:string) {
  const fraction=value.match(/\.(\d+)/)?.[1] ?? ''
  return BigInt(Date.parse(value))*BigInt(1000)+BigInt(fraction.padEnd(6,'0').slice(3))
}

export function consistentEntries(rows:Entry[],complete:boolean) {
  const seen=new Set<string>()
  let later:bigint|undefined, newerOpening:number|undefined
  for(const row of rows) {
    if(!Number.isFinite(Date.parse(row.created_at)))return false
    const key=row.id.toLowerCase()
    const time=microseconds(row.created_at)
    if(seen.has(key) || (later!==undefined && time>=later))return false
    seen.add(key)
    if(newerOpening!==undefined && cents(row.balance_after)!==newerOpening)return false
    newerOpening=cents(row.balance_after)-cents(row.amount)
    later=time
  }
  return !complete || !rows.length || newerOpening===0
}

export const creditResult=z.object({
  hold:z.enum(['limit','receipt']).nullable(),userId:id, revision, total:z.number().int().min(0).max(creditReadLimit),
  balance:creditMoney,history:z.array(creditRow).max(creditDisplayLimit),
}).strict().refine(({history,total,balance,hold})=>
  (hold==='receipt' || (hold==='limit')===(total===creditReadLimit)) &&
  history.length===Math.min(total,creditDisplayLimit) &&
  balance===(history[0]?.balance_after ?? 0) && consistentEntries(history,history.length===total))
export type CreditHistory=z.infer<typeof creditResult>

export const creditReceipt=z.object({
  id,user_id:id,amount:creditMoney,balance_after:creditMoney,revision,
}).strict()
