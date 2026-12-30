import { strict as assert } from 'node:assert'
import { afterEach, beforeEach, describe, it } from 'mocha'
import { ReviewConflict } from '@/lib/reconciliation/service'
import { opening, reconcile, rehearsal } from './month-end-review'
import sample from './month-end.json'

describe('Joint fictional month-end statement',()=>{
  const original = process.env
  beforeEach(()=>{ process.env = {...original,NODE_ENV:'test'} })
  afterEach(()=>{ process.env = original })

  it('counts statement lines once despite four claims and preserves results across ordering',()=>{
    const data = opening()
    const { allocations,totals,revision } = reconcile(data)
    assert.deepEqual(totals,sample.expected.initial)
    assert.deepEqual([...allocations.keys()],['Y1','T1'])
    assert.equal(totals.heldCents,100)
    assert.equal(totals.ylsCents+totals.tessarasCents+totals.heldCents,data.totalCents)
    data.lines.reverse()
    data.claims.yls.reverse()
    data.claims.tessaras.reverse()
    assert.equal(reconcile(data).revision,revision)
    assert.deepEqual(reconcile(data).totals,totals)
    assert.deepEqual(reconcile(data,sample.correction).totals,sample.expected.corrected)
  })

  it('holds both claims even if only one has the right amount',()=>{
    for (const owner of ['tessaras','yls'] as const) {
      const data=opening()
      data.claims[owner][1].cents=400
      const result=reconcile(data)
      assert.deepEqual(result.totals,sample.expected.initial)
      assert(!result.allocations.has('T2') && !result.allocations.has('Y2'))
      assert.throws(()=>reconcile(data,sample.correction),ReviewConflict)
    }
  })

  it('cannot close a partial statement, missing ledger, reused ID or foreign scope',()=>{
    const data=opening()
    const { yls,tessaras }=data.claims
    for (const change of [
      { claims:{ yls } },{ claims:{ tessaras } },{ claims:{ yls,tessaras:tessaras.slice(0,1) } },
      { claims:{ yls:[yls[0],yls[0]],tessaras } },{ currency:'CAD' },{ account:'SIM-B' },
      { statement:'SIM-2027-01' },{ totalCents:301 },{ lines:data.lines.slice(0,2) },
      { lines:[data.lines[1],data.lines[1],data.lines[2]] },
      { lines:[{...data.lines[0],cents:100.5},{...data.lines[1],cents:99.5},data.lines[2]] },
      { identity:'unexpected field' },
    ]) assert.throws(()=>reconcile({...data,...change}))
  })

  it('keeps unmatched lines, unmatched jobs and incorrect amounts separate',()=>{
    const data=opening()
    data.claims.yls[0].cents++
    data.claims.tessaras[0].receipt='SIM-001'
    const result=reconcile(data)
    assert.equal(result.totals.heldCents,300)
    assert.equal(result.allocations.size,0)
    assert.deepEqual(result.totals.blocked,['T1','T2','Y1','Y2'])
  })

  it('requires the independent correction for this pair and this statement',()=>{
    const session=rehearsal()
    assert.throws(()=>session.correct(sample.correction),ReviewConflict)
    session.hold()
    for (const invalid of [undefined,null,{},...[
      { confirm:'T2',withdraw:'Y2' }, { receipt:'SIM-001' },{ withdraw:'T1' },
      { evidence:'SIM-VERIFY-002' },{ cents:100 },
    ].map(change=>({...sample.correction,...change}))]) {
      assert.throws(()=>session.correct(invalid),ReviewConflict)
    }
    assert.equal(session.inspect('Y2').recorded,null)
    assert.deepEqual(session.verifyRecorded(),sample.expected.initial)
  })

  it('blocks the local match until refreshed, counts the prior expense once and rejects replay',()=>{
    const session=rehearsal()
    const prior=session.inspect('Y1')
    const open=session.ticket('Y2')
    assert.equal(prior.recorded,100)
    assert.throws(()=>session.record(session.ticket('Y1')),ReviewConflict)
    assert.throws(()=>session.record(open),ReviewConflict)
    session.hold()
    assert.throws(()=>session.hold(),ReviewConflict)
    const held=session.ticket('Y2')
    assert.throws(()=>session.record(held),ReviewConflict)
    assert.equal(session.inspect('Y2').status,'held')
    assert.deepEqual(session.verifyRecorded(),sample.expected.initial)
    session.correct(sample.correction)
    const fresh=session.ticket('Y2')
    assert.equal(fresh.version,held.version)
    assert.notEqual(fresh.revision,held.revision)
    assert.throws(()=>session.record(held),ReviewConflict)
    assert.throws(()=>session.record({...fresh,version:open.version}),ReviewConflict)
    assert.throws(()=>session.verifyRecorded(),ReviewConflict)
    session.record(fresh)
    assert.throws(()=>session.record(fresh),ReviewConflict)
    assert.throws(()=>session.record(session.ticket('Y2')),ReviewConflict)
    assert.throws(()=>session.correct(sample.correction),ReviewConflict)
    assert.deepEqual(session.inspect('Y1'),prior)
    assert.deepEqual(session.inspect('Y2').audit.map(e=>e.command.action),['flag','match'])
    assert.deepEqual(session.verifyRecorded(),sample.expected.corrected)
    assert.deepEqual(session.verifyRecorded(),sample.expected.corrected)
  })

  it('refuses to open the exercise outside the test environment',()=>{
    process.env = {...original,NODE_ENV:'production'}
    assert.throws(()=>rehearsal(),/isolated test/)
    assert.throws(()=>reconcile(opening()),/isolated test/)
  })
})
