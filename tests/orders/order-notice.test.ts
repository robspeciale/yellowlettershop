import {strict as assert} from 'node:assert'
import {execFileSync} from 'node:child_process'
import {describe,it} from 'mocha'

describe('Proof publication and order notices',()=>{
  for(const [mode,check] of [
    ['storage','private file type, content, changed orders and competing publication'],
    ['delivery','single notice claim and independent proof and payment outcomes'],
    ['privacy','owner, account and transport privacy'],
  ]) {
    it('checks '+check,function(){
      this.timeout(60000)
      const output=execFileSync(process.execPath,[
        '-r','./tests/setup/register.js','tests/orders/order-notice.fixture.ts',mode,
      ],{windowsHide:true,stdio:'pipe',timeout:52000,encoding:'utf8'})
      assert.ok(output.includes('Verified '+mode+' without network access'))
    })
  }
})
