import { strict as assert } from 'node:assert'
import { describe, it } from 'mocha'
import { groupPostage, type PostageAuthority, type PostageList } from '@/lib/orders/postage-distribution'
import { reviewPostage } from '@/lib/orders/postage-review'
import { simulatePresortEvidence, type PresortEvidence } from '@/lib/orders/postage-presort'
import type { PostageOptions } from '@/lib/orders/postage-estimate'

const scope = {tenant:'simulation',order:'mailing',revision:'r1'}
const now = Date.UTC(2026,11,21)
const staff:PostageAuthority = {...scope,purpose:'postage',canReview:true,consent:true,now,mailAt:now+10000}
const first:PostageOptions & {job:string} = {job:'job1',format:'postcard_4x6',mailClass:'first_class',eligibility:'full_rate'}
const standard:PostageOptions = {...first,mailClass:'standard',eligibility:'standard'}
const presort:PostageOptions = {...first,eligibility:'presort'}

function fixture(count:number,revision=scope.revision):PostageList {
  const list:PostageList = {...scope,revision,approved:true,source:'fictional',rows:[],results:[]}
  for (let i=0;i<count;i++) {
    const key = {recordId:'row'+i,version:'a'}
    list.rows.push({kind:'piece',...key,decision:'mail'})
    list.results.push({...scope,revision,...key,valid:true,validatedAt:now-50,validUntil:now+60000,
      standardized:{zip:'00123',plus4:String(i%2).padStart(4,'0')}})
  }
  return list
}
function qualify(list:PostageList, options:PostageOptions):PresortEvidence[] {
  const result = groupPostage(staff,list)
  assert(result.status==='ready')
  assert(options.eligibility==='presort'||options.eligibility==='standard')
  return [simulatePresortEvidence({...scope,job:first.job,format:options.format,mailClass:options.mailClass,
    service:options.eligibility,reference:'qual1',outcome:'qualified',quantity:result.grouped,
    fingerprint:result.fingerprint,checkedAt:now,validUntil:now+60000})]
}
function budget(list:PostageList, options:PostageOptions, proof?:PresortEvidence[]) {
  const report = reviewPostage(staff,list,options,proof)
  assert(report.status==='estimate')
  return report
}

describe('Private final mailing estimate',()=>{
  it('keeps print thresholds separate from the two eligibility thresholds after exclusions',()=>{
    for (const [size,options,why] of [
      [200,standard,'standard-below-200'],[500,presort,'presort-below-500'],
    ] as const) {
      const list=fixture(size)
      const proof=qualify(list,options)
      const before=budget(list,options,proof)
      assert.equal(before.estimate.combinedCents,size===200?14340:31500)
      const last=list.rows[size-1]
      assert(last.kind==='piece')
      last.decision='exclude'
      const held=reviewPostage(staff,list,options,proof)
      assert(held.status==='held')
      assert.equal(held.reason,why)
      assert.equal(held.distribution.grouped,size-1)
      assert(!('estimate' in held))
    }
    const list=fixture(250)
    assert.equal(budget(list,first).estimate.combinedCents,19625)
    const row=list.rows[0]
    assert(row.kind==='piece')
    row.decision='duplicate'
    const next=budget(list,first).estimate
    assert.equal(next.quantity,249)
    assert.equal(next.print?.totalCents,5000)
    assert.equal(next.combinedCents,21185)
    assert.equal(budget(fixture(200),first).estimate.combinedCents,18000)
  })

  it('rejects old eligibility after a correction, new approval, format or class change',()=>{
    const list=fixture(500)
    const proof=qualify(list,presort)
    const initial=budget(list,presort,proof)
    list.rows.reverse()
    list.results.reverse()
    list.results.push({...list.results[0]})
    assert.deepEqual(budget(list,presort,proof),initial)
    for (const choice of [standard,{...presort,format:'postcard_6x9'}]) {
      assert.equal(reviewPostage(staff,list,choice,proof).status,'held')
      assert.notEqual(budget(list,choice,qualify(list,choice)).reviewId,initial.reviewId)
    }
    assert.equal(reviewPostage(staff,list,presort).status,'held')
    assert.equal(reviewPostage({...staff,revision:'r2'},fixture(500,'r2'),presort,proof).status,'held')
    list.results[1].standardized={zip:'00123',plus4:'0008'}
    assert.equal(reviewPostage(staff,list,presort,proof).status,'held')
    assert.notEqual(budget(list,presort,qualify(list,presort)).reviewId,initial.reviewId)
  })

  it('withholds the entire estimate on partial evidence and all details on unauthorized access',()=>{
    const list=fixture(500)
    const proof=qualify(list,presort)
    list.results.pop()
    const partial=reviewPostage(staff,list,presort,proof)
    assert(partial.status==='held' && !('estimate' in partial))
    assert.equal(partial.distribution.unresolved,1)
    for (const change of [{tenant:'other'},{order:'other'},{consent:false},{canReview:false}]) {
      assert.deepEqual(reviewPostage({...staff,...change},list,presort,proof),{status:'denied'})
    }
  })
})
