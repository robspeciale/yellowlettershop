import { strict as assert } from 'node:assert'
import { describe, it } from 'mocha'
import { cassResults } from '@/lib/api/accuzip/cass-results'
import { groupPostage, type PostageAuthority, type PostageList } from '@/lib/orders/postage-distribution'

const scope = {tenant:'team-a',order:'order-a',revision:'r1'}
const now = Date.parse('2026-12-21T12:00:00Z')
const access:PostageAuthority = {...scope,canReview:true,consent:true,purpose:'postage',now,mailAt:now+60000}
type Result = PostageList['results'][number]
const piece = (recordId:string,decision:'mail'|'exclude'|'duplicate'='mail') =>
  ({kind:'piece' as const,recordId,version:'a1',decision})
const result = (recordId:string,plus4='0005'):Result => ({
  ...scope,recordId,version:'a1',valid:true,validatedAt:now-1000,validUntil:now+120000,
  standardized:{zip:'01234',plus4},
})

function fixture():PostageList {
  return {
    ...scope,approved:true,source:'fictional',
    rows:[{kind:'header'},piece('a'),piece('b'),piece('c'),piece('d','duplicate'),piece('e','exclude'),{kind:'padding'}],
    results:[result('c','0001'),result('b'),result('a'),result('d'),result('e')],
  }
}

function review(list:PostageList, authority=access) {
  const report = groupPostage(authority,list)
  assert(report.status !== 'denied')
  assert.equal(report.source,report.grouped+report.excluded+report.unresolved)
  assert.equal(report.grouped,report.groups.reduce((n,row)=>n+row.pieces,0))
  assert.equal(report.source+report.headers+report.padding,list.rows.length)
  return report
}

describe('Fictional private postage distribution',()=>{
  it('accepts the ZIP-only projection of reordered local CASS verdicts',()=>{
    const source = ['a','b'].map((id,i)=>({id,address_line_1:(10+i)+' Sample Lane'}))
    const Rows = source.map((record,i)=>({
      ylsref:'YLS00000'+(i+1),address:record.address_line_1,address2:'',city:'Example',st:'MA',
      status_:'V',dpv_:'YNNNN',dpvnotes_:'',dpvext_:'Y',vacant_:'N',zip:'01234-0005',zip4:'0005',
    })).reverse()
    const raw = JSON.stringify({success:true,TotalRows:2,NoFilteredRows:0,Addresses:{Rows}})
    const results = cassResults(raw,source).map(({recordId,valid,standardized})=>({
      ...result(recordId),valid,standardized:{zip:standardized?.zip,plus4:standardized?.plus4},
    }))
    const report = review({...fixture(),rows:[piece('a'),piece('b')],results})
    assert.equal(report.status,'ready')
    assert.deepEqual(report.groups,[{zip9:'012340005',pieces:2}])
    assert(!/Sample Lane|team-a|order-a|standardized|recordId/.test(JSON.stringify(report)))
  })

  it('separates legitimate pieces at one ZIP from duplicate and excluded rows',()=>{
    const list = fixture()
    const report = review(list)
    assert.equal(report.status,'ready')
    assert.equal(report.source,5)
    assert.equal(report.excluded,2)
    assert.equal(report.grouped,3)
    assert.equal(report.headers,1)
    assert.equal(report.padding,1)
    assert.deepEqual(report.review,[])
    assert.deepEqual(report.groups,[{zip9:'012340001',pieces:1},{zip9:'012340005',pieces:2}])
    const replay = [...list.results,...list.results].reverse()
    assert.deepEqual(review({...list,rows:[...list.rows].reverse(),results:replay}),report)
    assert.deepEqual(review(list),report)
  })

  it('flags missing, unconfirmed, malformed and numeric codes without inventing digits',()=>{
    const cases:[Partial<Result>,string][] = [
      [{valid:false},'not-deliverable'],[{standardized:null},'missing-zip'],
      [{standardized:{zip:'01234'}},'missing-zip'],[{standardized:{zip:'',plus4:'1111'}},'missing-zip'],
      [{standardized:{zip:12345,plus4:'0001'}},'malformed-zip'],
      [{standardized:{zip:'01234',plus4:1234}},'malformed-zip'],
      [{standardized:{zip:'01234',plus4:'000'}},'malformed-zip'],
      [{standardized:{zip:'01234-0003',plus4:'0002'}},'malformed-zip'],
      [{standardized:{zip:'01234',plus4:'000X'}},'malformed-zip'],
    ]
    for (const [change,issue] of cases) {
      const list = fixture()
      list.results[0] = {...list.results[0],...change}
      const report = review(list)
      assert.equal(report.status,'hold')
      assert.equal(report.unresolved,1)
      assert.deepEqual(report.issues,[issue])
      assert.deepEqual(report.groups,[{zip9:'012340005',pieces:2}])
    }
  })

  it('distinguishes missing, unmatched and contradictory results without choosing the last reply',()=>{
    const list = fixture()
    list.results.shift()
    list.results.push(result('unrelated'),result('a','0008'))
    const report = review(list)
    assert.equal(report.status,'hold')
    assert.equal(report.unresolved,2)
    assert.deepEqual(report.issues,['conflicting-results','missing-result','unmatched-result'])
    assert.deepEqual(report.review,[
      {ref:'a',issue:'conflicting-results'},
      {ref:'c',issue:'missing-result'},
      {ref:'unrelated',issue:'unmatched-result'},
    ])
    assert.deepEqual(report.groups,[{zip9:'012340005',pieces:1}])
    assert.deepEqual(review({...list,results:[...list.results].reverse()}),report)
    const complete = fixture()
    complete.results.push(result('unrelated'))
    assert.equal(review(complete).status,'hold')
  })

  it('applies the local limit to piece rows only, even after repeated redelivery',()=>{
    const records = Array.from({length:1000},(_,i)=>String(i))
    const results = records.map(id=>result(id))
    const list:PostageList = {...fixture(),rows:[
      {kind:'header'},...records.map(id=>piece(id)),{kind:'padding'},{kind:'padding'},
    ],results:[...results,...results,...results]}
    const grouped = review(list)
    assert.equal(grouped.status,'ready')
    assert.equal(grouped.grouped,1000)
    assert.deepEqual(grouped.groups,[{zip9:'012340005',pieces:1000}])
    list.rows.push(piece('one-more'))
    assert.deepEqual(groupPostage(access,list),{status:'denied'})
  })

  it('rejects stale revisions, address corrections, expired and future validation',()=>{
    for (const change of [
      {revision:'r0'},{version:'a0'},{validUntil:access.mailAt},{validatedAt:now+1},
      {validatedAt:access.mailAt-86400000},
    ]) {
      const list = fixture()
      Object.assign(list.results[0],change)
      const report = review(list)
      assert.equal(report.status,'hold')
      assert.deepEqual(report.issues,['stale-result'])
      assert.equal(report.unresolved,1)
    }
    assert.equal(review(fixture(),{...access,now:access.mailAt+1}).unresolved,3)
  })

  it('changes the fingerprint after a correction, exclusion, revised mailing or different recipient mapping',()=>{
    const list = fixture()
    const initial = review(list)
    list.results[0] = result('c','0005')
    const corrected = review(list)
    assert.notEqual(corrected.fingerprint,initial.fingerprint)
    assert.deepEqual(corrected.groups,[{zip9:'012340005',pieces:3}])
    list.rows[3] = piece('c','exclude')
    const excluded = review(list)
    assert.notEqual(excluded.fingerprint,corrected.fingerprint)
    assert.equal(excluded.grouped,2)
    const revised = {...list,revision:'r2',results:list.results.map(r=>({...r,revision:'r2'}))}
    assert.notEqual(review(revised,{...access,revision:'r2'}).fingerprint,excluded.fingerprint)
    const swapped = fixture()
    swapped.results[0] = result('c','0005')
    swapped.results[1] = result('b','0001')
    assert.deepEqual(review(swapped).groups,initial.groups)
    assert.notEqual(review(swapped).fingerprint,initial.fingerprint)
  })

  it('holds repeated source IDs, repeated headers and empty or fully excluded lists',()=>{
    const list = fixture()
    list.rows.push(piece('a','exclude'),{kind:'header'})
    const report = review(list)
    assert.equal(report.unresolved,2)
    assert.deepEqual(report.issues,['duplicate-piece','multiple-headers'])
    for (const rows of [[],[piece('only','exclude')]]) {
      const empty = review({...fixture(),rows,results:[]})
      assert.equal(empty.status,'hold')
      assert.equal(empty.grouped,0)
      assert.deepEqual(empty.issues,['empty'])
    }
  })

  it('returns no counts or fingerprint outside the authorized fictional mailing',()=>{
    for (const change of [
      {tenant:'team-b'},{order:'order-b'},{revision:'r2'},{purpose:'NCOALink'},
      {canReview:false},{consent:false},{paf:'unrelated'},{purpose:'standalone'},
    ]) {
      assert.deepEqual(groupPostage({...access,...change} as PostageAuthority,fixture()),{status:'denied'})
    }
    for (const change of [{approved:false},{source:'melissa'},{source:'live'},{license:'unknown'}]) {
      assert.deepEqual(groupPostage(access,{...fixture(),...change} as PostageList),{status:'denied'})
    }
    for (const change of [{tenant:'team-b'},{order:'order-b'}]) {
      const list = fixture()
      Object.assign(list.results[4],change)
      assert.deepEqual(groupPostage(access,list),{status:'denied'})
    }
    const env = process.env
    try {
      process.env = {...env,NODE_ENV:'production'}
      assert.deepEqual(groupPostage(access,fixture()),{status:'denied'})
    } finally { process.env = env }
  })
})
