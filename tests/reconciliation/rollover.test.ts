import { strict as assert } from 'node:assert'
import { existsSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, it } from 'mocha'
import { compareRollover, decemberClose, januarySource, runStage } from './rollover-review'
import { newRoot, store } from './rollover-store'
import january from './rollover.json'

describe('January receipt rollover in the local staff rehearsal',()=>{
  let env:NodeJS.ProcessEnv
  beforeEach(()=>{env=process.env;process.env={...env,NODE_ENV:'test'}})
  afterEach(()=>{process.env=env})

  it('counts only fresh expenses and preserves the December owner and outstanding hold',()=>{
    const close=decemberClose()
    const januaryData=januarySource()
    const result=compareRollover(close,januaryData)
    assert.deepEqual(result.summary,january.expected)
    assert.deepEqual(result.added.map(c=>c.receipt),['SIM-004','SIM-005'])
    assert.equal(close.entries.find(c=>c.receipt==='SIM-003')?.id,'Y2')
    assert.equal(result.summary.ylsCents+result.summary.tessarasCents+result.summary.duplicateCents,300)
    januaryData.lines.reverse()
    januaryData.claims.tessaras.reverse()
    assert.deepEqual(compareRollover(close,januaryData).summary,result.summary)
    assert.deepEqual(close,decemberClose())
  })

  it('blocks the receipt under a different claimant, even with a new amount or a balanced import',()=>{
    const data=januarySource()
    data.lines[0].cents=225
    data.totalCents=425
    data.claims.tessaras[0].cents=225
    const repeated=data.claims.tessaras.shift()
    assert(repeated)
    data.claims.yls.push({...repeated,id:'Y4'})
    const result=compareRollover(decemberClose(),data)
    assert.deepEqual(result.summary,{...january.expected,blocked:['T2','Y4'],duplicateCents:225})
    assert(!result.added.some(row=>row.id==='Y4'))
    data.claims.yls[1].cents=1
    assert.deepEqual(compareRollover(decemberClose(),data),result)
  })

  it('rejects gaps, wrong account, fractions, stale totals and renamed old claims',()=>{
    const source=januarySource()
    const {lines,claims}=source
    for (const patch of [
      {previous:'SIM-2026-11'},{statement:'SIM-2026-12'},{account:'SIM-B'},{currency:'EUR'},
      {totalCents:200},{totalCents:301},{lines:[lines[0],lines[0],lines[2]]},
      {lines:[{...lines[0],cents:0.5},{...lines[1],cents:199.5},lines[2]]},
      {claims:{yls:claims.yls}},{claims:{...claims,tessaras:claims.tessaras.slice(1)}},
      {claims:{...claims,yls:[{...claims.yls[0],id:'Y2'}]}},
      {claims:{...claims,yls:[{...claims.yls[0],id:'T3'}]}},
      {claims:{...claims,yls:[{...claims.yls[0],cents:99}]}},
      {claims:{...claims,tessaras:[claims.tessaras[1],claims.tessaras[1]]}},
      {extra:'no customer fields'},
    ]) assert.throws(()=>compareRollover(decemberClose(),{...source,...patch}))
  })

  it('requires the actual corrected December close, not a supplied prior total',()=>{
    const prior=decemberClose()
    for (const change of [
      {revision:''},{correction:null},{blocked:[]},{account:'SIM-B'},{entries:prior.entries.slice(0,2)},
      {entries:prior.entries.map(row=>row.id==='Y2'?{...row,id:'T2'}:row)},
    ]) assert.throws(()=>compareRollover({...prior,...change},januarySource()))
  })

  it('checks both stored months and adds zero expenses on repeated recovery',()=>{
    const root=newRoot()
    assert.throws(()=>runStage(root,'january'))
    const prior=runStage(root,'december')
    assert.throws(()=>runStage(root,'december'))
    assert.throws(()=>runStage(root,'replay'))
    const next=runStage(root,'january')
    assert.equal(next.anchor,prior.anchor)
    assert.deepEqual(next.summary,january.expected)
    assert.deepEqual(next.posted,['Y3','T3'])
    const saved=readFileSync(join(root,'january.json'))
    assert.throws(()=>runStage(root,'january'))
    for (let i=0;i<2;i++) assert.deepEqual(runStage(root,'replay'),{...next,stage:'replay',posted:[]})
    assert.deepEqual(readFileSync(join(root,'january.json')),saved)
    assert.equal(readdirSync(store(root).history).length,2)
    assert.doesNotMatch(saved.toString(),/RC-|@|address|token|secret|key/i)
  })

  it('stops when the prior ledger, month or its checkpoint vanishes or is altered',()=>{
    for (const kind of ['audit','partial','changed','lost','wrong-pair']) {
      const root=newRoot()
      runStage(root,'december')
      const audit=join(store(root).history,'000002.event')
      const close=join(root,'december.json')
      if (kind==='audit') renameSync(audit,audit+'.saved')
      if (kind==='lost') renameSync(close,close+'.saved')
      if (kind==='changed') writeFileSync(close,'{}')
      if (kind==='partial') writeFileSync(join(root,'january.seal'),'partial',{flag:'wx'})
      if (kind==='wrong-pair') writeFileSync(join(root,'december.seal'),'unverified')
      assert.throws(()=>runStage(root,'january'))
      assert(!existsSync(join(root,'january.json')))
    }
  })

  it('will not reconstruct a lost January posting on replay',()=>{
    const root=newRoot()
    runStage(root,'december')
    runStage(root,'january')
    const posting=join(root,'january.json')
    renameSync(posting,posting+'.saved')
    assert.throws(()=>runStage(root,'replay'))
    assert.throws(()=>runStage(root,'january'))
    assert(!existsSync(posting))
  })

  it('performs no application work outside the isolated test scope',()=>{
    const root=newRoot()
    assert.throws(()=>runStage(root+'-invalid','december'))
    process.env={...env,NODE_ENV:'production'}
    assert.throws(()=>runStage(root,'december'))
    assert.throws(()=>decemberClose())
    assert(!existsSync(root))
  })
})
