import { strict as assert } from 'node:assert'
import { describe, it } from 'mocha'
import { comparePostage } from './postage-comparison'

describe('Offline postage comparisons with fictional invoice amounts',()=>{
  const options = {format:'postcard_4x6',mailClass:'standard',eligibility:'standard'} as const
  it('isolates postage, uses invoice differences before summing and counts shortfalls',()=>{
    const report=comparePostage([
      {quantity:200,options,actualCents:7000},
      {quantity:300,options,actualCents:15000},
      {quantity:400,options,actualCents:18680},
    ])
    assert.deepEqual(report,{
      jobs:3,pieces:900,estimateCents:42030,actualCents:40680,
      signedCents:1350,absoluteCents:3330,absoluteCentsPerPiece:3330/900,absolutePercent:333000/40680,
      shortCount:1,shortCents:990,largestShortCents:990,ranges:3,inside:1,below:1,above:1,
    })
  })
  it('does not represent an absent sample as zero error or force fixed prices into ranges',()=>{
    assert.equal(comparePostage([]),null)
    assert.throws(()=>comparePostage([{quantity:199,options,actualCents:9000}]))
    assert.throws(()=>comparePostage([{quantity:200,options,actualCents:-50}]))
    const report=comparePostage([{quantity:10,options:{format:'letter_folded',mailClass:'first_class',eligibility:'letter_cap'},actualCents:800}])
    assert(report)
    assert.equal(report.estimateCents,820)
    assert.equal(report.ranges,0)
  })
})
