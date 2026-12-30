import { strict as assert } from 'node:assert'
import { describe, it } from 'mocha'
import { groupPostage, type PostageAuthority, type PostageList } from '@/lib/orders/postage-distribution'
import { simulatePresortEvidence } from '@/lib/orders/postage-presort'
import { reviewPostage } from '@/lib/orders/postage-review'

const scope = { tenant:'sim-tenant', order:'sim-mailing', revision:'r1' }
const now = Date.UTC(2026,11,21,14)
const staff:PostageAuthority = { ...scope, purpose:'postage', canReview:true, consent:true, now, mailAt:now+10000 }
const first = { job:'J1', format:'4x6', mailClass:'first_class' } as const
const standard = { ...first, mailClass:'standard' } as const
type RecordInput = Parameters<typeof simulatePresortEvidence>[0]
type Report = ReturnType<typeof reviewPostage>

function mailing(count:number, dispersed=false):PostageList {
  const list:PostageList = { ...scope, approved:true, source:'fictional', rows:[], results:[] }
  for (let i=0;i<count;i++) {
    const ref = { recordId:'piece-'+i, version:'v1' }
    list.rows.push({ ...ref, kind:'piece', decision:'mail' })
    list.results.push({
      ...scope, ...ref, valid:true, validatedAt:now-2000, validUntil:staff.mailAt+60000,
      standardized:{ zip:dispersed ? String(100+i).padStart(5,'0') : '00100', plus4:'0001' },
    })
  }
  list.rows.push({kind:'header'},{kind:'padding'})
  return list
}

function receipt(list:PostageList, change:Partial<RecordInput>={}):RecordInput {
  const result = groupPostage(staff,list)
  assert(result.status==='ready')
  return {
    ...scope, ...first, format:'postcard_4x6', fingerprint:result.fingerprint, quantity:result.grouped,
    checkedAt:now-1, validUntil:staff.mailAt+1000, reference:'Q1', outcome:'qualified', service:'presort',
    ...change,
  }
}

function decision(report:Report, expected:'eligible'|'ineligible'|'review') {
  assert(report.status!=='denied')
  assert.equal(report.presort.status,expected)
  assert(report.presort.reasons.length>0)
  assert(report.presort.sources.length>0)
  return report
}

function estimate(report:Report, expected:Parameters<typeof decision>[1], maximum:number) {
  const result = decision(report,expected)
  assert(result.status==='estimate')
  assert.equal(result.estimate.postage.maxUnitTenThousandths,maximum)
  return result.estimate
}

describe('Automatic private presort review of an approved fictional mailing',()=>{
  it('checks eligibility again at 200, 250 and 500 after duplicate removal or exclusions',()=>{
    for (const count of [200,250,500]) {
      const list = mailing(count)
      const options = count===500 ? first : standard
      const evidence = () => simulatePresortEvidence(receipt(list,count===500 ? {} : {
        mailClass:'standard', service:'standard',
      }))
      const original = evidence()
      const before = estimate(reviewPostage(staff,list,options,[original]),'eligible',count===500 ? 4950 : 4670)
      assert.equal(before.quantity,count)
      assert.equal(before.print?.totalCents,count===200 ? 5000 : count===250 ? 3375 : 6750)
      const last = list.rows[count-1]
      assert(last.kind==='piece')
      last.decision = count===250 ? 'duplicate' : 'exclude'
      const after = reviewPostage(staff,list,options)
      assert(after.status!=='denied')
      assert.equal(after.distribution.grouped,count-1)
      assert.equal(after.distribution.excluded,1)
      if (count===200) {
        assert.equal(decision(after,'ineligible').status,'held')
        const contradicted = decision(reviewPostage(staff,list,options,[evidence()]),'review')
        assert.equal(contradicted.status,'held')
        assert.deepEqual(contradicted.presort.reasons,['conflicting-qualification'])
      } else if (count===250) {
        assert.equal(decision(after,'review').status,'held')
        assert.equal(reviewPostage(staff,list,options,[original]).status,'held')
        const renewed = estimate(reviewPostage(staff,list,options,[evidence()]),'eligible',4670)
        assert.equal(renewed.print?.totalCents,5000)
        assert.equal(renewed.postage.maxCents,11628)
      } else {
        assert.equal(estimate(after,'ineligible',6500).postage.maxCents,32435)
      }
    }
  })

  it('gives no weight to ZIP concentration or a caller discount flag and accepts verified aliases',()=>{
    for (const dispersed of [false,true]) {
      const list = mailing(500,dispersed)
      const unverified = reviewPostage(staff,list,first)
      assert(unverified.status==='estimate')
      assert.deepEqual(unverified.presort.reasons,['missing-independent-qualification'])
      assert(unverified.presort.sources.some(source=>source.includes('Redstone')))
      assert.equal(unverified.distribution.groups.length,dispersed ? 500 : 1)
      assert.deepEqual(unverified.distribution.groups[0],{zip9:'001000001',pieces:dispersed ? 1 : 500})
      assert.equal(estimate(unverified,'review',6500).combinedCents,39250)
      assert.equal(reviewPostage(staff,list,{ ...first, eligibility:'presort' }).status,'held')
      assert.equal(reviewPostage(staff,list,standard).status,'held')
      const proof = simulatePresortEvidence(receipt(list))
      for (const format of ['4x6','4.25 × 6']) {
        const budget = estimate(reviewPostage(staff,list,{ ...first, format },[proof]),'eligible',4950)
        assert.equal(budget.format,'postcard_4x6')
        assert.equal(budget.postage.maxCents,24750)
        assert.equal(budget.combinedCents,31500)
      }
    }
  })

  it('binds proof to the exact scope, latest selection, class, format, count and validity window',()=>{
    const list = mailing(500)
    const record = receipt(list)
    const proof = simulatePresortEvidence(record)
    const changes:Partial<RecordInput>[] = [
      {tenant:'other'},{order:'other'},{job:'J2'},{revision:'r2'},{format:'postcard_6x9'},
      {quantity:501},{checkedAt:now+1},{checkedAt:now-2001},{validUntil:staff.mailAt},
      {mailClass:'standard',service:'standard'},
    ]
    for (const change of changes) {
      const other = simulatePresortEvidence({...record,...change})
      const review = decision(reviewPostage(staff,list,first,[other]),'review')
      assert.equal(review.presort.reference,null)
      assert.deepEqual(review.presort.reasons,[
        change.checkedAt || change.validUntil ? 'stale-qualification' : 'qualification-mismatch',
      ])
      estimate(review,'review',6500)
    }
    estimate(reviewPostage(staff,list,{...first,job:'J2'},[proof]),'review',6500)
    assert.equal(reviewPostage(staff,list,standard,[proof]).status,'held')
    estimate(reviewPostage({...staff,mailAt:staff.mailAt+1},list,first,[proof]),'review',6500)
    list.results[0].standardized={zip:'00100',plus4:'0002'}
    estimate(reviewPostage(staff,list,first,[proof]),'review',6500)
    estimate(reviewPostage(staff,list,first,[simulatePresortEvidence(receipt(list))]),'eligible',4950)
  })

  it('ignores exact repeats but holds conflicting evidence in either order and rejects imitations',()=>{
    const list = mailing(500)
    const record = receipt(list)
    const approval = simulatePresortEvidence(record)
    const denial = simulatePresortEvidence({...record,outcome:'declined',reference:'Q2'})
    list.rows.reverse()
    list.results.reverse()
    list.results.push({...list.results[0]})
    estimate(reviewPostage(staff,list,first,[approval,approval]),'eligible',4950)
    estimate(reviewPostage(staff,list,first,[denial]),'ineligible',6500)
    for (const records of [[approval,denial],[denial,approval]]) {
      estimate(reviewPostage(staff,list,first,records),'review',6500)
    }
    const copy = {...approval}
    estimate(reviewPostage(staff,list,first,[copy]),'review',6500)
    estimate(reviewPostage(staff,list,first,[approval,copy]),'review',6500)
  })

  it('blocks missing, invalid, repeated or conflicting source evidence before selecting a rate',()=>{
    const list = mailing(500)
    const proof = simulatePresortEvidence(receipt(list))
    const [initial,...rest] = list.results
    for (const changed of [
      {...list,results:rest},
      {...list,results:[{...initial,valid:false},...rest]},
      {...list,results:[{...initial,standardized:{zip:'00100',plus4:'00X1'}},...rest]},
      {...list,results:[{...initial,valid:false},...list.results]},
      {...list,rows:[...list.rows,list.rows[0]]},
      mailing(0),
    ]) {
      const report = decision(reviewPostage(staff,changed,first,[proof]),'review')
      assert.equal(report.status,'held')
      assert(!('estimate' in report))
    }
    for (const invalid of [{approved:false},{tenant:'other'},{source:'melissa'}]) {
      assert.deepEqual(reviewPostage(staff,{...list,...invalid} as PostageList,first,[proof]),{status:'denied'})
    }
    assert.deepEqual(reviewPostage({...staff,consent:false},list,first,[proof]),{status:'denied'})
  })

  it('selects only the supported card service and keeps unknown letter thresholds open',()=>{
    const list = mailing(500)
    for (const format of ['postcard_3.5x5','postcard_5x7','postcard_6x9'] as const) {
      const proof = simulatePresortEvidence(receipt(list,{format}))
      estimate(reviewPostage(staff,list,{...first,format},[proof]),'eligible',4950)
      estimate(reviewPostage(staff,list,{...first,format:'6x11'},[proof]),'review',8200)
    }
    for (const count of [199,500]) {
      const selected = mailing(count)
      const format = 'postcard_6x11'
      const special = simulatePresortEvidence(receipt(selected,{format,service:'letter_like_presort'}))
      estimate(reviewPostage(staff,selected,{...first,format}),'review',8200)
      estimate(reviewPostage(staff,selected,{...first,format},[special]),'eligible',7070)
      for (const size of [format,'letter_folded','letter_8_5x11']) {
        const held = reviewPostage(staff,selected,{...standard,format:size})
        assert.equal(decision(held,'review').status,'held')
        if (size!==format) estimate(reviewPostage(staff,selected,{...first,format:size}),'review',8200)
      }
    }
  })
})
