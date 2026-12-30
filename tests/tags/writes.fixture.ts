import { strict as assert } from 'node:assert'
import { fields, tagReceipt } from '@/lib/tags/contract'
import { alice, bob, instant, personal, serial } from './examples'
import { asset, LocalTags, LostReply, tag } from './transport'

const create={name:'  Cedar  ',category:'custom',color:'#bb8844',description:'  Note  ',
  sort_order:7,visibility:'private',is_system:false}
const edits={color:'#223344',category:'campaign',description:'Updated',sort_order:8}
const original=personal(1)
const edit={...edits,expected:fields(original)}

// Make both requests reach the database before either conditional write runs.
async function competing(db:LocalTags,submit:()=>Promise<{tag?:unknown}[]>) {
  let arrivals=0
  let open!:()=>void
  const ready=new Promise<void>(resolve=>{open=resolve})
  const stop=setTimeout(open,3000)
  db.beforeWrite=async()=>{
    if (++arrivals===2) open()
    await ready
  }
  try {
    const results=await submit()
    assert.equal(arrivals,2)
    assert.equal(results.filter(reply=>reply.tag).length,1)
    return tagReceipt.parse(results.find(reply=>reply.tag)).tag
  } finally {
    clearTimeout(stop)
    db.beforeWrite=undefined
  }
}

async function run() {
  const db=new LocalTags()
  const check=await db.routes()
  for(const action of ['add','edit','remove','find'] as const) {
    const body=action==='add'?create:edit
    db.viewer=null
    await check(action,401,{hint:alice,body})
    db.viewer=alice
    await check(action,409,{hint:bob,body})
    await check(action,401,{body,authorization:'Bearer invalid'})
    if (action==='add'||action==='edit') {
      await check(action,409,{hint:null,body})
      await check(action,400,{body,query:'?userId='+bob})
      await check(action,400,{body:'{'})
    }
  }
  for(const patch of [{name:'  '},{name:'x'.repeat(51)},{visibility:'public'},{visibility:'system'},
    {is_system:true},{user_id:bob},{created_by:alice},{teamId:bob},{team_id:bob},{parent_tag_id:serial(2)},
    {metadata:{private:true}},{description:4},{color:'red'},{category:'unknown'},{sort_order:3.1}]) {
    await check('add',400,{body:{...create,...patch}})
  }
  for(const patch of [{name:'Rename'},{expected:null},{expected:{...edit.expected,metadata:{}}},
    {expected:{...edit.expected,name:''}},{user_id:bob},{visibility:'private'},{is_system:false},{sort_order:1000}]) {
    await check('edit',400,{body:{...edit,...patch}})
  }
  await check('edit',400,{id:'not-an-id',body:edit})
  await check('edit',400,{body:edits})
  for (const id of [serial(1),serial(9),'invalid']) await check('remove',409,{id,body:'{'})
  await check('bulk',503,{body:{action:'delete',ids:[serial(1)]}})
  assert.equal(db.calls.length,0)

  const first=tagReceipt.parse(await check('add',201,{body:create})).tag
  assert.deepEqual(first,{...original,id:first.id,name:'Cedar',description:'Note',color:create.color,sort_order:7})
  assert.equal(db.tags.length,1)
  assert.deepEqual(db.tags[0],{...first,created_by:alice,team_id:null})
  assert.deepEqual(db.calls.map(c=>c.method),['GET','POST','GET'])
  await check('add',409,{body:{...create,name:'cedAR'}})
  assert.equal(db.writes.length,1)
  const other=tagReceipt.parse(await check('add',201,{hint:bob,authorization:'Bearer fictional-b',body:create})).tag
  assert.notEqual(first.id,other.id)
  assert.equal(other.user_id,bob)
  await check('edit',409,{id:other.id,body:{...edits,expected:fields(other)}})
  assert.equal(db.writes.length,2)

  const linked=tag(1,alice,{parent_tag_id:serial(2)})
  db.tags=[linked,tag(2),tag(3,bob)]
  db.assets=[asset(1,[original.name])]
  const links=structuredClone(db.assets)
  const previous=structuredClone(db.tags)
  const updated=tagReceipt.parse(await check('edit',200,{body:edit})).tag
  assert.deepEqual(updated,{...original,...edits})
  assert.deepEqual(db.tags,[{...previous[0],...edits},...previous.slice(1)])
  assert.deepEqual(db.assets,links)
  const update=db.writes.at(-1)!
  assert.deepEqual(update.values,edits)
  const constraints=Object.fromEntries(update.params)
  delete constraints.select
  assert.deepEqual(constraints,{id:'eq.'+original.id,user_id:'eq.'+alice,created_by:'eq.'+alice,team_id:'is.null',
    is_system:'eq.false',visibility:'eq.private',name:'eq.Label 1',sort_order:'eq.0',description:'is.null',
    color:'eq.#112233',category:'eq.custom'})
  await check('edit',409,{body:edit})
  assert.equal(db.writes.length,3)
  db.tags=[tag(1,alice,{category:null,color:null,description:'Already, tagged'})]
  await check('edit',200,{body:{...edit,expected:{...edit.expected,category:null,color:null,description:'Already, tagged'}}})
  for (const key of ['category','color']) assert.equal(db.writes.at(-1)?.params.get(key),'is.null')

  const noStyle={...edit,expected:{...edit.expected,category:null,color:null},color:null,category:null}
  db.tags=[tag(1,alice,{category:null,color:null})]
  const saved=tagReceipt.parse(await check('edit',200,{body:noStyle})).tag
  assert.equal(saved.color,null)
  assert.equal(saved.category,null)
  assert.equal(saved.description,edits.description)
  const repeat=db.writes.length
  await check('edit',200,{body:{...noStyle,expected:fields(saved)}})
  assert.equal(db.writes.length,repeat)
  const priorCount=db.writes.length
  for (const patch of [{user_id:bob},{created_by:bob},{team_id:bob},{is_system:true},{visibility:'public'},
    {name:'Other'},{color:'#ff4400'},{sort_order:1},{description:'Changed'},{category:'campaign'}]) {
    db.tags=[tag(1,alice,patch)]
    await check('edit',409,{body:edit})
  }
  db.tags=[tag(1),tag(2,alice,{name:'LABEL 1'})]
  await check('edit',409,{body:edit})
  db.tags=[tag(1)]
  db.onPage=()=>Response.json({message:'internal-fiction'},{status:400})
  await check('edit',409,{body:edit})
  await check('add',409,{body:create})
  assert.equal(db.writes.length,priorCount)
  db.onPage=undefined

  for (const patch of [{user_id:bob},{created_by:bob},{team_id:bob},{is_system:true},{visibility:'public'},
    {name:'Changed'},{color:'#223344'},{description:'Newer'},{sort_order:9},{category:'demographics'}]) {
    db.tags=[tag(1)]
    db.beforeWrite=()=>{Object.assign(db.tags[0],patch)}
    await check('edit',409,{body:edit})
    assert.deepEqual(db.tags,[tag(1,alice,patch)])
  }
  db.beforeWrite=undefined
  db.tags=[]
  const created=await competing(db,()=>Promise.all(['Café',' CAFE\u0301 '].map(name=>
    check('add',[201,409],{body:{...create,name}}))))
  assert.equal(db.tags.length,1)
  assert.equal(created.id,db.tags[0].id)
  db.tags=[tag(1)]
  const won=await competing(db,()=>Promise.all(['One','Two'].map(description=>
    check('edit',[200,409],{body:{...edit,description}}))))
  assert.equal(won.description,db.tags[0].description)

  for (const action of ['edit','add'] as const) {
    const body=action==='edit'?edit:create
    for (const fault of ['lost','receipt owner','receipt id','receipt values','lookup','disappeared','later edit','collision']) {
      db.tags=action==='edit'?[tag(1)]:[]
      const before:number=db.writes.length
      db.afterWrite=receipt=>{
        if (fault==='lost') throw new LostReply('internal-fiction')
        if (fault==='receipt owner') receipt.user_id=bob
        if (fault==='receipt id') receipt.id=serial(87)
        if (fault==='receipt values') receipt.description='Stale'
        if (fault==='lookup') db.onPage=page=>{page.total=null}
        if (fault==='disappeared') db.tags=[]
        if (fault==='later edit') db.tags[0].sort_order=99
        if (fault==='collision') db.tags.push(tag(80,alice,{name:String(receipt.name).toUpperCase()}))
      }
      await check(action,409,{body})
      db.afterWrite=undefined
      db.onPage=undefined
      assert.equal(db.writes.length,before+1,fault)
      if (fault==='lost') {
        const confirmed=await check('list',200)
        assert.equal(confirmed.tags.length,1)
        assert.equal(confirmed.tags[0].description,action==='add'?'Note':edits.description)
        assert.equal(confirmed.tags[0].created_at,instant)
        await check(action,409,{body})
        assert.equal(db.writes.length,before+1)
      }
    }
  }
  assert.deepEqual(db.assets,links)
  console.log('Verified tag writes locally')
}

run().catch(error=>{console.error(error);process.exitCode=1})
