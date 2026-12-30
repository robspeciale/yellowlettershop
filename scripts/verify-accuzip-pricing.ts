import { readFileSync } from 'node:fs'
import { createRequire } from 'node:module'
import { resolve } from 'node:path'
import {
  createSupplierPricing, standardRowLimit, type SupplierTier,
} from '../lib/orders/accuzip-pricing'
import { estimateValidationCents, pilotValidationPolicy } from '../lib/orders/pilot-validation'
import { simulateAccuzipBilling, type BillingJob } from '../lib/orders/accuzip-billing-evidence'

type Calculator = ReturnType<typeof createSupplierPricing>
type Peer = Pick<Calculator,'getSupplierTier'> & {
  estimateSupplierCost:(addresses:number,padding?:number)=>Pick<
    ReturnType<Calculator['estimateSupplierCost']>,'realAddresses'|'headerRows'|'paddingRows'|'totalRows'|'costCents'|'tier'|'provisional'>
}

function check(condition:unknown,message:string):asserts condition {
  if(!condition)throw new Error(message)
}

// Read only the private table. Do not include raw rows, prices or notebook excerpts in errors.
export function parseRateTable(markdown:string):SupplierTier[] {
  const sections=markdown.replace(/\r\n/g,'\n').split(/^## Direct Mail rates[ \t]*$/m)
  check(sections.length===2 && markdown.split('## Direct Mail rates').length===2,
    'Expected one Direct Mail section.')
  const rows=sections[1].split(/^## /m)[0].split('\n').filter(line=>line.trimStart().startsWith('|'))
  check(rows.length===11 && rows[0].trim()==='| Uploaded rows | Estimated cost |' &&
    /^\| *-+ *\| *-+:? *\|$/.test(rows[1].trim()),'Check the local rate table.')
  return rows.slice(2).map(line=>{
    const fields=/^\|\s*([1-9]\d{0,2}(?:,\d{3})*)–([1-9]\d{0,2}(?:,\d{3})*)\s*\|\s*\$(\d+)(?:\.(\d{2}))?\s*\|$/.exec(line.trim())
    check(fields,'Invalid supplier range or USD amount.')
    const [,lo,hi,dollars,fraction]=fields
    return {
      minRows:Number(lo.replaceAll(',','')),maxRows:Number(hi.replaceAll(',','')),
      costCents:Number(dollars)*100+Number(fraction??0),
    }
  })
}

export function localSupplierPricing() {
  const file=resolve(__dirname,'../docs/private/accuzip/supplier-reference.md')
  const bands=parseRateTable(readFileSync(file,'utf8'))
  return {bands,calculator:createSupplierPricing(bands)}
}

function sameTier(actual:SupplierTier|null,expected:SupplierTier|null){
  return actual===expected || (!!actual && !!expected && actual.minRows===expected.minRows &&
    actual.maxRows===expected.maxRows && actual.costCents===expected.costCents)
}

export function comparePricing(bands:readonly SupplierTier[], yls:Calculator, tessaras:Peer) {
  const checks:[string,Peer][]=[['YLS',yls],['Tessaras',tessaras]]
  const edges=new Set<number>()
  for(const tier of bands){
    for(const value of [tier.minRows,tier.maxRows]){
      for(const offset of [-1,0,1])edges.add(value+offset)
    }
  }
  let pilotCounts=0
  let index=0
  // Walk the evidence by inclusive lower bounds, independently of either implementation.
  for(let total=1;total<=standardRowLimit+1;total++){
    if(total>bands[index].maxRows && index+1<bands.length)index++
    const expected=total<=standardRowLimit?bands[index]:null
    const real=total-1
    for(const [name,calculator] of checks){
      if(!sameTier(calculator.getSupplierTier(total),expected)){
        throw new Error(name+' supplier tier differs at uploaded row count '+total)
      }
      if(real===0)continue
      const cost=calculator.estimateSupplierCost(real)
      if(cost.totalRows!==total || cost.headerRows!==1 || cost.realAddresses!==real ||
        cost.paddingRows!==0 || cost.provisional!==true || !sameTier(cost.tier,expected) ||
        cost.costCents!==(expected?.costCents??null)){
        throw new Error(name+' estimate differs at original address count '+real)
      }
    }
    const allowed=real>=2 && real<=1000
    if(allowed)pilotCounts++
    if(estimateValidationCents(real)!==(allowed?expected?.costCents:null)) {
      throw new Error('YLS pilot decision differs at address count '+real)
    }
  }
  for(const [name,calculator] of checks){
    for(const input of [0,-1,1.5,NaN,Infinity,Number.MAX_SAFE_INTEGER+1]){
      for(const operation of [calculator.getSupplierTier,calculator.estimateSupplierCost]){
        let rejected=false
        try{operation(input)}catch(error){if(!(error instanceof RangeError))throw error;rejected=true}
        check(rejected,name+' accepted an invalid count.')
      }
    }
    check(calculator.getSupplierTier(Number.MAX_SAFE_INTEGER)===null,name+' extrapolated a price.')
    const overflow=calculator.estimateSupplierCost(Number.MAX_SAFE_INTEGER-1)
    check(overflow.costCents===null && overflow.tier===null,name+' inferred an overflow fee.')
  }
  check(!pilotValidationPolicy.pilotOpen && !pilotValidationPolicy.freeMonthStarted &&
    !pilotValidationPolicy.paidValidation && !pilotValidationPolicy.standalone &&
    !pilotValidationPolicy.feeCents && !pilotValidationPolicy.creditCents,'YLS pilot guard changed.')
  return {tiers:bands.length,uniqueEdges:edges.size,uploadedCounts:standardRowLimit,
    addressCountsIncludingOverflow:standardRowLimit,pilotCounts}
}

type Transfer = NonNullable<BillingJob['receipts']>[number]
type PeerReport = {
  comparison:string
  distinctJobs:number
  qualifyingJobs:number
  unresolvedJobs:number
  possibleFullResultJobs:number
  reviewRequired:boolean
  jobs:Array<{
    qualified:boolean|null
    cutoffMs:number
    window:string
    failedCalls:number
    repeatFullDownloads:number|null
    advancedQuoteReview:boolean
  }>
}

/** Exercise both offline implementations with the same fictional receipt history. */
function compareDownloads(assess:(rows:unknown[],asOf:number)=>PeerReport) {
  const createdAtMs = Date.UTC(2028,1,1,18,15)
  const cutoff = Date.UTC(2028,2,17,18,15)
  const kinds = {
    list:'list', zip:'complete-zip', document:'documentation', json:'json',
    quote:'quote', 'advanced-quote':'advanced-quote', preview:'preview',
  } as const
  const sample = (id:string,kind:Transfer['kind']):Transfer =>
    ({id,kind,outcome:'success',atMs:createdAtMs,rowsVerified:true})
  let cases = 0
  function verify(at:number, sets:Transfer[][]) {
    const jobs = sets.map((receipts,i)=>({
      guid:'00000000-0000-4000-a000-'+String(i).padStart(12,'0'),createdAtMs,estimatedCents:137,receipts,
    }))
    const peer = jobs.map(({guid,receipts})=>({
      guid,createdAtMs,
      events:receipts.map(({id,kind,atMs,outcome})=>({eventId:id,kind:kinds[kind],atMs,outcome})),
    }))
    const a = simulateAccuzipBilling([...jobs,...jobs],at)
    const b = assess([...peer,...peer],at)
    const label = 'Download comparison failed at fictional case '+(++cases)
    const ratio = a.ratio==='no_jobs'?'empty':a.ratio.replace('_','-')
    check(a.jobs===b.distinctJobs && a.downloaded===b.qualifyingJobs && a.unresolved===b.unresolvedJobs &&
      ratio===b.comparison && a.budgetedFirstFullCents===137*b.possibleFullResultJobs,label)
    if(ratio!=='above-half')check(a.review && b.reviewRequired,label)
    for(const [i,job] of a.results.entries()) {
      const other = b.jobs[i]
      check(job.deadlineMs===cutoff && other.cutoffMs===cutoff &&
        job.retrievalHold===(other.window!=='within') && job.retrievalHold===(at>=cutoff) &&
        (job.qualificationUnknown?null:job.downloaded)===other.qualified &&
        job.failedCalls===other.failedCalls && job.repeatDownloads===other.repeatFullDownloads &&
        job.advancedQuoteReview===other.advancedQuoteReview,label)
    }
  }
  const list = sample('original','list')
  for(const kind of Object.keys(kinds) as Transfer['kind'][]){
    for(const outcome of ['success','failed','partial','unknown'] as const){
      for(const offset of [-1,0,1]){
        const atMs = cutoff+offset
        const event = {...sample('next',kind),atMs,outcome}
        verify(atMs,[[event,event]])
        verify(atMs,[[event,list],[],[list]])
      }
    }
  }
  for(let total=0;total<=10;total++){
    for(let count=0;count<=total;count++){
      verify(createdAtMs,Array.from({length:total},(_,i)=>i<count?[list]:[]))
    }
  }
  return cases
}

if(require.main===module){
  if(process.env.NODE_ENV==='production')throw new Error('Local simulation only.')
  const {bands,calculator}=localSupplierPricing()
  // Both peer modules are offline. Neither imports an application or supplier client.
  const load=createRequire(__filename)
  const directory=resolve(__dirname,'../../../data-management/tessaras/src/lib/accuzip')
  const peer=load(resolve(directory,'supplier-pricing.ts')) as Peer
  const downloads=load(resolve(directory,'download-billing.ts'))
  console.log('Verified provisional supplier pricing',{
    ...comparePricing(bands,calculator,peer),
    downloadCases:compareDownloads(downloads.assessDownloadBilling),
  })
}
