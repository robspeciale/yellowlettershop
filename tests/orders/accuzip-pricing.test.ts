import { strict as assert } from 'node:assert'
import { describe, it } from 'mocha'
import { addressFile, BatchInputError } from '@/lib/api/accuzip/direct-mail'
import { MAX_ROWS, uploadSchema } from '@/lib/orders/accuzip-intake'
import { providerAvailable } from '@/lib/orders/accuzip-mode'
import { createSupplierPricing, standardRowLimit } from '@/lib/orders/accuzip-pricing'
import {
  estimateValidationCents, simulatePilotValidation, type PilotValidationEvent,
} from '@/lib/orders/pilot-validation'
import { parseRateTable, comparePricing } from '../../scripts/verify-accuzip-pricing'

// Only the three existing pilot estimates are used. Upper bands are deliberately fictional.
const ends=[199,1000,1257,2254,9078,11234,60011,159900,standardRowLimit]
const bands=ends.map((maxRows,index)=>({
  minRows:index===0?1:ends[index-1]+1,maxRows,costCents:[100,400,600][index]??(index*249+1),
}))
const pricing=createSupplierPricing(bands)
const table=['## Direct Mail rates','','| Uploaded rows | Estimated cost |','| --- | ---: |',
  ...bands.map(b=>'| '+b.minRows.toLocaleString('en-US')+'–'+b.maxRows.toLocaleString('en-US')+
    ' | $'+(b.costCents/100).toFixed(2)+' |'),'## Other notes','| unrelated | $0 |'].join('\r\n')

function check(id:string,submitted:number,mailed=submitted):PilotValidationEvent {
  return {type:'check',id,draftId:id,revision:1,submitted,mailed,genuine:true,eligibleReuse:false,
    costCents:estimateValidationCents(submitted),outcome:'completed'}
}

describe('AccuZIP provisional processing and independent YLS limits',()=>{
  it('parses nine inclusive ranges in integer cents and refuses broken schedules',()=>{
    const inputs=parseRateTable(table)
    assert.deepEqual(inputs,bands)
    const local=createSupplierPricing(inputs)
    inputs[4].costCents=1
    assert.equal(local.getSupplierTier(ends[4])?.costCents,bands[4].costCents)
    assert.throws(()=>parseRateTable(table+table))
    assert.throws(()=>parseRateTable(table+'\n'+table))
    assert.throws(()=>parseRateTable(table.replace('$1.00','$1.001')))
    assert.throws(()=>parseRateTable(table.replace('–199','–1,99')))
    for(const bad of [bands.slice(1),[...bands,bands[8]],bands.slice().reverse()]){
      assert.throws(()=>createSupplierPricing(bad))
    }
    for(const change of [{minRows:999},{minRows:1002},{maxRows:777},{costCents:3.5},
      {costCents:0},{costCents:Infinity},{costCents:Number.MAX_SAFE_INTEGER+1}]){
      assert.throws(()=>createSupplierPricing(bands.map((b,i)=>i===2?{...b,...change}:b)))
    }
    assert.throws(()=>createSupplierPricing(bands.map((b,i)=>i===8?{...b,maxRows:999999}:b)))
  })

  it('checks every lower and upper edge, on either side of each cutoff, with one header',()=>{
    const edges=new Set<number>()
    for(const {minRows,maxRows} of bands){
      for(const value of [minRows,maxRows])for(const offset of [-1,0,1])edges.add(value+offset)
    }
    assert.equal(edges.size,38)
    for(const total of edges){
      if(!total){assert.throws(()=>pricing.getSupplierTier(total));continue}
      const expected=bands.find(b=>b.minRows<=total && total<=b.maxRows)??null
      assert.deepEqual(pricing.getSupplierTier(total),expected)
      if(total===1){assert.throws(()=>pricing.estimateSupplierCost(0));continue}
      assert.deepEqual(pricing.estimateSupplierCost(total-1),{
        realAddresses:total-1,headerRows:1,paddingRows:0,totalRows:total,provisional:true,
        tier:expected,costCents:expected?.costCents??null,
      })
    }
    assert.equal(pricing.estimateSupplierCost(1_000_000).costCents,null)
    assert.equal(pricing.estimateSupplierCost(Number.MAX_SAFE_INTEGER-1).tier,null)
    for(const bad of [-1,0,0.5,NaN,Infinity,Number.MAX_SAFE_INTEGER,Number.MAX_SAFE_INTEGER+1]){
      assert.throws(()=>pricing.estimateSupplierCost(bad))
    }
    for(const padding of [-1,1,0.1,NaN,Infinity])assert.throws(()=>pricing.estimateSupplierCost(10,padding))
  })

  it('detects a changed per-job amount and a missing header independently of the rate source',()=>{
    const changed=createSupplierPricing(bands.map((b,i)=>i===2?{...b,costCents:b.costCents+1}:b))
    assert.throws(()=>comparePricing(bands,pricing,changed),/Tessaras supplier tier differs/)
    const missingHeader={...pricing,estimateSupplierCost:(n:number)=>({...pricing.estimateSupplierCost(n),totalRows:n})}
    assert.throws(()=>comparePricing(bands,missingHeader,pricing),/YLS estimate differs/)
  })

  it('prices the original CSV once before suppression, ignoring the trailing newline',()=>{
    for(const original of [2,3,197,198,199,200,998,999,1000,1001]){
      const rows=Array.from({length:original},(_,i)=>({id:String(i),address_line_1:(i+1)+' Example St',
        city:'Example',state:'NY',zip:'10001'}))
      const csv=addressFile(rows)
      const recordCount=csv.split('\r\n').filter(Boolean).length
      assert.equal(recordCount,original+1)
      const expected=pricing.getSupplierTier(recordCount)?.costCents
      assert.equal(estimateValidationCents(original),original<=1000?expected:null)
      const result=simulatePilotValidation([check('reduced',original,1)])
      assert.equal(result.spentCents,original<=1000?expected:0)
      assert.equal(result.results[0].feeCents,0)
      assert.equal(result.results[0].creditCents,0)
    }
    assert.throws(()=>addressFile([{id:'one'}]),BatchInputError)
    assert.throws(()=>addressFile(new Array(MAX_ROWS+1)),BatchInputError)
  })

  it('keeps the intake ceiling and pilot independent from supplier pricing and provider access',()=>{
    assert.equal(MAX_ROWS,100000)
    for(const count of [1,2,999,1000,1001,MAX_ROWS-1,MAX_ROWS,MAX_ROWS+1,999999,1000000]){
      const upload=uploadSchema.safeParse({
        columnMapping:{address:'street',city:'city',state:'state',zipCode:'zip'},
        listData:{source:'saved_list',mailingListId:'23b61514-2ff6-4b21-8fbe-e849748a8eba',expectedCount:count},
      })
      assert.equal(upload.success,count<=MAX_ROWS)
      assert.equal(estimateValidationCents(count)!==null,count>=2&&count<=1000)
      assert.equal(pricing.estimateSupplierCost(count).tier!==null,count<1000000)
      assert.equal(providerAvailable(count,{ACCUZIP_API_KEY:'fictional'}),false)
    }
  })

  it('checks one cent below, at and above the simulated budget without rebilling a retry',()=>{
    for(const delta of [-1,0,1]){
      const lost={...check('pending',2,0),outcome:'uncertain' as const}
      const resolve={type:'resolve' as const,id:'receipt',checkId:'pending',costCents:1900+delta}
      const second=check('next',10)
      const run=simulatePilotValidation([lost,resolve,resolve,second,second])
      assert.equal(run.results[2].status,'replay')
      assert.equal(run.results[3].status,delta>0?'blocked':'fresh')
      assert.equal(run.results[4].status,'replay')
      assert.equal(run.batches,delta>0?1:2)
      assert.equal(run.spentCents,delta>0?1901:2000+delta)
      assert.equal(run.remainingCents,2000-run.spentCents)
    }
  })
})
