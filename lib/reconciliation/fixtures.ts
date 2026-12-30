import { BillingBook, billingClaim, transferEvent } from '@/lib/orders/billing-reservation'
import { fictionalYlsJob } from '@/lib/orders/paf-simulation'
import { estimateValidationCents } from '@/lib/orders/pilot-validation'
import type { StatementLine } from './contract'

// Separate server fixtures. A statement line is never produced by copying a reservation.
export const statement:StatementLine[] = [
  {id:'SL-402',job:'YLS-1042',receipt:'RC-82416',owner:'Juniper',rows:240,cents:475,detail:'Statement includes a verified 75¢ adjustment.'},
  {id:'SL-403',job:'YLS-1043',receipt:'RC-82419',owner:'Alder',rows:126,cents:100,detail:'Final processing cost confirmed.'},
  {id:'SL-405',job:'YLS-1045',receipt:'RC-82431',owner:'Sumac',rows:87,cents:100,detail:'First appearance of this receipt.'},
  {id:'SL-406',job:'YLS-1045',receipt:'RC-82431',owner:'Sumac',rows:87,cents:100,detail:'Same receipt on a second line.'},
  {id:'SL-407',job:'YLS-1046',receipt:'RC-82438',owner:'Willow',rows:355,cents:400,detail:'Owner differs from the approved reservation.'},
  {id:'SL-408',job:'YLS-1047',receipt:'RC-82440',owner:'Marigold',rows:198,cents:100,detail:'Processing reported. Full results remain unverified.'},
  {id:'SL-409',job:'YLS-1048',receipt:'RC-82442',owner:'Linden',rows:300,cents:400,detail:'No local reservation for this line.'},
  {id:'SL-401',job:'YLS-1041',receipt:'RC-82402',owner:'Magnolia',rows:108,cents:100,detail:'Final processing cost confirmed.'},
]

export const jobs = [
  ['YLS-1042','Juniper','North Park',240,'RC-82416','cost','2026-12-18T15:35:00Z'],
  ['YLS-1043','Alder','Willow Lane',126,'RC-82419','lost','2026-12-18T16:18:00Z'],
  ['YLS-1044','Clover','Meadow Court',420,null,'unknown','2026-12-18T16:48:00Z'],
  ['YLS-1045','Sumac','Bay Street',87,'RC-82431','lost','2026-12-18T18:02:00Z'],
  ['YLS-1046','Fir','Lake Terrace',355,'RC-82438','lost','2026-12-18T18:10:00Z'],
  ['YLS-1047','Marigold','Stonebridge',198,'RC-82440','partial','2026-12-18T19:45:00Z'],
  ['YLS-1048','Linden','Unmatched entry',null,null,'orphan','2026-12-18T19:50:00Z'],
  ['YLS-1041','Magnolia','Cedar Grove',108,'RC-82402','lost','2026-12-17T16:05:00Z'],
] as const

const incidents = {
  cost:['Cost review','The supplier reported a different cost after processing.'],
  lost:['Interrupted download','The download response was lost. No results were applied.'],
  unknown:['Interrupted upload','The upload response was lost before a receipt was saved.'],
  partial:['Incomplete download','Some selected rows were missing from the returned results.'],
  orphan:['Statement only','The statement refers to a job absent from this local review.'],
} as const

export function prepare([id,owner,title,rows,receipt,state,occurredAt]:typeof jobs[number]) {
  const [stage,incident] = incidents[state]
  const base = {id,owner,title,rows,receipt,state,stage,incident,occurredAt}
  if (rows===null) return {...base,expected:null,book:null,resolve:null}
  const expected = estimateValidationCents(rows)
  if (expected===null) throw Error('Invalid fictional reservation')
  // Each interrupted case is a separate rehearsal, never eight concurrent pilot allowances.
  const book = new BillingBook()
  const job = {...fictionalYlsJob(owner),job:id,draft:id,attempt:id,rows,costCents:expected,service:'cass' as const}
  const claim = billingClaim(job,Array.from({length:rows},(_,i)=>'row-'+i),Date.parse(occurredAt))
  book.apply(claim,owner)
  let transfer:string|undefined
  if (receipt) {
    const guid = '00000000-0000-4000-a000-'+receipt.slice(3).padStart(12,'0')
    for (const step of ['uploaded','requested','confirmed','downloading'] as const) {
      const event = transferEvent(claim,step,guid)
      transfer = event.transfer
      book.apply(event,owner)
    }
  }
  return {...base,expected,book,resolve(cents:number) {
    book.apply({type:'reconcile',reason:'reviewed',binding:claim.binding,transfer,cents},owner)
    const after = book.summary()
    if (after.settlements || after.feeCents || after.creditCents || after.attempts!==1 ||
        after.reservations!==1 || after.downloadClaims!==1 || after.unresolved) throw Error('Invalid cost decision')
    return after.spentCents
  }}
}
