import { strict as assert } from 'node:assert'
import { describe, it } from 'mocha'
import { fields, tagId, sameFields } from '@/lib/tags/contract'
import { newTagId } from '@/lib/tags/write'
import { alice, bob, localFixture, personal } from './examples'

describe('Personal tag changes',()=>{
  it('checks owner, stale writes, uncertainty and concurrent claims on the actual routes',function(){
    this.timeout(60000)
    localFixture('writes')
  })

  it('uses one create identity for equivalent labels within the owner only',()=>{
    const key=newTagId(alice,'Café')
    assert.ok(tagId.safeParse(key).success)
    assert.equal(newTagId(alice,'  CAFE\u0301 '),key)
    assert.notEqual(newTagId(bob,'Café'),key)
    assert.notEqual(newTagId(alice,'Cafe'),key)
  })

  it('requires exact prior values, including nulls, before changing a record',()=>{
    const tag=personal(1)
    const expected=fields(tag)
    assert.ok(sameFields(tag,expected))
    for (const patch of [{name:'LABEL 1'},{description:''},{color:null},{category:null},{sort_order:1}]) {
      assert.ok(!sameFields(tag,{...expected,...patch}))
    }
  })
})
