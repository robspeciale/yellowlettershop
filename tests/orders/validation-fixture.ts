import { generateKeyPairSync, sign } from 'node:crypto'
import { approvedSelection, LocalMailingValidation, type MailingSnapshot } from '@/lib/orders/mailing-validation'
import { fictionalYlsJob, createPafLedger } from '@/lib/orders/paf-simulation'
import { readPafLedger } from '@/lib/orders/paf-ledger'
import { estimateValidationCents } from '@/lib/orders/pilot-validation'
import type { ExpectedSelection } from '@/lib/orders/validation-statement'

export const epoch = Date.parse('2026-12-20T08:00:00Z')
export const day = 86_400_000

export function statementFixture(count=2) {
  const context:ExpectedSelection = {
    link:'link-a',team:'team-a',owner:'owner-a',draft:'draft-a',revision:1,
    mailAt:epoch+60_000,challenge:'request-a',
    rows:Array.from({length:count},(_,i)=>({ref:'row-'+i,revision:2,zip4:true})),
  }
  const {privateKey,publicKey} = generateKeyPairSync('ed25519')
  const {rows,...scope} = context
  const proof = {
    v:1,issuer:'tessaras-simulation',audience:'yls-simulation',...scope,issuedAt:epoch,
    service:'CASS',source:'customer-owned',selection:rows.map(({ref,revision})=>({ref,revision})),rows:rows.map(row=>({
      ...row,validatedAt:epoch-5_000,validUntil:epoch+day-5_000,
    })),
  }
  function issue(payload:unknown=proof) {
    const signature = sign(null,Buffer.from(JSON.stringify(payload)),privateKey).toString('base64url')
    return {payload,signature}
  }
  return {context,proof,issue,publicKey}
}

export function scenario(covered=2,total=covered,ledger=createPafLedger(),linked=covered>0) {
  const {context,proof,issue,publicKey} = statementFixture(total)
  const rows = context.rows.map(({ref,revision},i)=>({
    ref,revision,address_line_1:String(100+i)+' Fictional Street',address_line_2:'Suite 2',
    city:'Example',state:'MA',zip:'02108-1234',excluded:false,
  }))
  const job = {...fictionalYlsJob(),service:'cass' as const,rows:total}
  const data:MailingSnapshot = {
    job,rows,mailAt:context.mailAt,historyComplete:true,originals:[],link:linked?context.link:null,
    linkActive:linked,linked:linked ? rows.map(row=>({...row})) : [],providerRights:true,approvedFresh:[],
  }
  proof.rows = proof.rows.slice(0,covered)
  const approve = (ids=rows.slice(covered).map(row=>row.ref))=>{
    data.approvedFresh = ids
    job.billingApproved = true
    job.costCents = estimateValidationCents(ids.length) ?? 1
  }
  job.billingApproved = false
  job.selection = approvedSelection(data)
  const current = ()=>data
  const clock = { now:epoch }
  const partner = {
    key:publicKey,statement:(challenge:string):unknown=>issue({...proof,issuedAt:clock.now,challenge}),
  }
  const open = ()=>new LocalMailingValidation({
    ledger,current,now:()=>clock.now,partner:linked?partner:undefined,
  })
  const original = (index:number):MailingSnapshot['originals'][number]=>({
    v:1,job:'original-job',team:job.team,owner:job.ownerRef,supplier:job.supplier,
    service:'CASS',purpose:'mailing',source:'customer-owned',verdict:'confirmed',reviewed:true,original:true,
    validatedAt:epoch-1000,validUntil:epoch+day-1000,row:{...rows[index]},
  })
  const summary = ()=>readPafLedger(ledger,[job.team,job.supplier,job.ownerRef]).billing.summary()
  return {data,job,clock,partner,approve,original,summary,open,issue,proof,ledger}
}
