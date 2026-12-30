import {strict as assert} from 'node:assert'
import {execFileSync} from 'node:child_process'
import {describe,it} from 'mocha'

describe('Recovery of the original checkout',()=>{
  for(const [name,fixture,expected] of [
    ['matches the original approval and restores a lost link once','checkout-link.fixture',
      /Verified passive lookup, explicit owner recovery, lost result and competing requests/],
    ['requires separate recovery, proof review and payment decisions after reload','checkout-link-screen.fixture',
      /Verified owner page, restore, separate proof retry, decision recovery and account switch/],
  ] as const) {
    it(name,function(){
      this.timeout(65000)
      const result=execFileSync(process.execPath,['-r','./tests/setup/register.js','tests/orders/'+fixture+'.ts'],
        {encoding:'utf8',stdio:'pipe',windowsHide:true,timeout:58000})
      assert.match(result,expected)
    })
  }
})
