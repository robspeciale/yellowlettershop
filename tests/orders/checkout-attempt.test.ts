import type { Suite } from 'mocha'
import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'

function runCheckout(scenario?: 'a6-stockout' | 'a7-stockout' | 'unknown-stock' | 'approve' | 'reject' | 'reject-proof' | 'saved' | 'upload' | 'legacy-upload' | 'reuse') {
  return execFileSync(process.execPath, [
    '-r', './tests/setup/register.js', 'tests/orders/checkout-flow.fixture.ts', ...(scenario ? [scenario] : []),
  ], { encoding: 'utf8', timeout: 55000, stdio: 'pipe', windowsHide: true })
}

describe('P0.9 primary fictional order', function (this: Suite) {
  this.timeout(60000)
  for (const [scenario, envelope] of [
    [undefined, 'A6'], ['a6-stockout', 'A7'], ['a7-stockout', 'A6'], ['unknown-stock', null],
  ] as const) {
    it('checks the Yellow Letter with ' + (scenario ?? 'the default ivory A6'), () => {
      const report = JSON.parse(runCheckout(scenario))
      assert.deepEqual(report, {
        product:'Yellow Letter', preference:scenario === 'a7-stockout' ? 'A7' : 'A6', envelope, color:'ivory', fold:'quarter-fold',
        instructions:{
          paperOptions:['canary-yellow notepad paper', 'white paper'],
          sheet:{ orientation:'portrait', widthIn:8.5, heightIn:11 },
          fold:'quarter-fold',
          folds:[
            { crease:'vertical', edges:['left','right'], parallelTo:'11-inch edge', widthIn:4.25, heightIn:11 },
            { crease:'horizontal', edges:['top','bottom'], perpendicularTo:'first crease', widthIn:4.25, heightIn:5.5 },
          ],
          nominalFinished:{ widthIn:4.25, heightIn:5.5 }, envelopeFit:'unverified', supplierProcedure:'unverified',
        },
        proofPages:2, hold:envelope ? 'manual layout and supplier review' : 'stock unknown or unavailable',
        released:false, externalRequests:0,
      })
    })
  }
})

describe('Local checkout route integration · 4 x 6 regression', function (this: Suite) {
  this.timeout(60000)
  it('blocks changed orders and recovers interrupted approval with one payment and dispatch request', () => {
    assert.match(runCheckout('approve'), /Verified one simulated payment and one dispatch request/)
  })
  for (const source of ['saved','upload','legacy-upload','reuse'] as const) {
    it('checks the actual 4×6 proof and mailing data for ' + source, () => {
      const result = runCheckout(source)
      assert.match(result, /Verified one simulated payment and one dispatch request/)
      if (source === 'upload') assert.match(result, /Verified late changes through checkout, official proof, capture and handoff/)
    })
  }
  it('releases once and prevents capture or printing after the customer rejects a rendered proof', () => {
    assert.match(runCheckout('reject-proof'), /Verified one simulated release after proof/)
  })
  it('releases the hold once when the owner cancels before a proof is available', () => {
    assert.match(runCheckout('reject'), /Verified one simulated release without a proof/)
  })
})
