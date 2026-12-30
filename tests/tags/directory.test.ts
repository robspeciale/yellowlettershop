import { strict as assert } from 'node:assert'
import { describe, it } from 'mocha'
import { countMedia, filterTags } from '@/lib/tags/directory'
import { tagDirectory } from '@/lib/tags/contract'
import { localFixture, personal, alice } from './examples'

describe('Private tag directory',()=>{
  it('verifies authenticated handlers, owner scope and complete media counts',function(){
    this.timeout(60000)
    localFixture('directory')
  })

  it('keeps uncertain counts separate from known zero in search and sorting',()=>{
    const tags=[personal(1),{...personal(2),description:'Review group',category:'campaign',created_at:null},
      {...personal(3),name:'LABEL 1'},personal(4)]
    const counts=countMedia(tags,new Map([['label 1',7],['label 4',3]]))
    const names=(...args:Parameters<typeof filterTags>)=>filterTags(...args).map(item=>item.name)
    assert.deepEqual(names(counts,'','custom','with','files'),['Label 4'])
    assert.deepEqual(names(counts,'','campaign','without','name'),['Label 2'])
    assert.deepEqual(names(counts,' GROUP ','campaign','all','name'),['Label 2'])
    assert.equal(names(counts,' label ','','unknown','files').length,2)
    assert.deepEqual(names(counts,'','','all','files').slice(0,2),['Label 4','Label 2'])
    assert.equal(names(counts,'','','all','newest').at(-1),'Label 2')
    assert.equal(names(countMedia(tags,null),'','','without','name').length,0)
    assert.deepEqual(counts.map(item=>item.id),tags.map(item=>item.id))
  })

  it('rejects private extras, conflicting counts and duplicate identities',()=>{
    const known={...personal(1),count:0,countStatus:'known'}
    for(const change of [{count:-1},{count:null},{count:0.5},{countStatus:'unavailable'},
      {countStatus:'ambiguous'},{team_id:null},{created_by:alice},{metadata:{}},{is_system:true},
      {visibility:'public'},{created_at:'invalid'},{name:'   '}]) {
      assert.equal(tagDirectory.safeParse({tags:[{...known,...change}]}).success,false)
    }
    assert.equal(tagDirectory.safeParse({tags:[known,known]}).success,false)
  })
})
