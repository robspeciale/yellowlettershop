import { strict as assert } from 'node:assert'
import { tagDirectory, tagList } from '@/lib/tags/contract'
import { alice, bob, personal, serial } from './examples'
import { LocalTags, asset, tag } from './transport'

async function run() {
  const db=new LocalTags()
  const check=await db.routes()
  for (const action of ['list','stats','directory','search'] as const) {
    db.viewer=null
    await check(action,401)
    db.viewer=alice
    await check(action,409,{hint:bob})
    await check(action,401,{authorization:'Bearer invalid'})
    await check(action,401,{authorization:'Bearer bad, Bearer fictional-b'})
  }
  await check('list',409,{query:'?userId='+bob})
  for (const query of ['?role=admin','?userId=','?userId=bad','?teamId='+bob,'?userId='+alice+'&userId='+alice]) {
    await check('list',400,{query})
  }
  for (const query of ['?limit=-5','?limit=0','?limit=2x','?limit=1001','?limit=1&limit=1','?userId='+alice]) {
    await check('stats',400,{query})
  }
  await check('directory',400,{query:'?limit=1'})
  await check('search',409,{query:'?tag=sensitive'})
  await check('find',409,{body:{mailingListId:bob,requiredTags:['sensitive']}})
  assert.equal(db.calls.length,0)

  assert.deepEqual(await check('directory',200),{tags:[]})
  assert.equal(db.calls.length,1)
  db.tags=[tag(1),tag(2,bob),tag(3,alice,{created_by:bob}),tag(4,bob,{created_by:alice}),
    tag(5,alice,{team_id:bob}),tag(6,alice,{is_system:true}),tag(7,alice,{visibility:'public'})]
  db.assets=[asset(1,['Label 1','Label 1',' LABEL 1 ']),asset(2,['Label 1','Label 2'],bob),
    {...asset(3,['Label 1']),team_id:bob},{...asset(4,['Label 1']),uploaded_by:bob},
    {...asset(5,['Label 1']),is_public:true}]
  assert.deepEqual(await check('list',200,{query:'?userId='+alice+'&teamId=',hint:null}),{tags:[personal(1)]})
  const known=(n:number,owner:string,count:number)=>({...personal(n,owner),count,countStatus:'known'})
  assert.deepEqual(await check('directory',200),{tags:[known(1,alice,1)]})
  assert.deepEqual(await check('stats',200),{success:true,total:1,stats:[known(1,alice,1)]})
  db.viewer=bob
  await check('list',409,{hint:alice})
  assert.deepEqual(await check('directory',200),{tags:[known(2,bob,1)]})
  db.viewer=alice
  assert.deepEqual(await check('directory',200,{hint:bob,authorization:'Bearer fictional-b'}),
    {tags:[known(2,bob,1)]})
  await check('directory',409,{hint:alice,authorization:'Bearer fictional-b'})

  db.tags=[tag(1,alice,{name:'Café'}),tag(2,alice,{name:' CAFE\u0301 '}),tag(3,alice,{name:'constructor'}),
    tag(4,alice,{name:'__proto__'}),tag(5)]
  db.assets=[asset(1,['CAFÉ','constructor','__proto__']),asset(2,null)]
  const labels=tagDirectory.parse(await check('directory',200)).tags
  const byId=new Map(labels.map(item=>[item.id,[item.countStatus,item.count]]))
  for (const n of [1,2]) assert.deepEqual(byId.get(serial(n)),['ambiguous',null])
  for (const n of [3,4]) assert.deepEqual(byId.get(serial(n)),['known',1])
  assert.deepEqual(byId.get(serial(5)),['known',0])

  db.tags=Array.from({length:1001},(_,i)=>tag(i+1)).reverse()
  db.assets=Array.from({length:1001},(_,i)=>asset(i+1,
    i<1000?['Label 1','label 1']:['Label 1','Label 1001'])).reverse()
  db.calls=[]
  const all=tagDirectory.parse(await check('directory',200)).tags
  assert.deepEqual(db.calls.map(c=>[c.table,c.params.get('offset')]),
    [['tags','0'],['tags','1000'],['user_assets','0'],['user_assets','1000']])
  assert.equal(all.length,1001)
  assert.deepEqual(all.find(t=>t.id===serial(1)),known(1,alice,1001))
  assert.deepEqual(all.find(t=>t.id===serial(1001)),known(1001,alice,1))
  assert.equal(all.filter(t=>t.count===0).length,999)
  assert.equal(tagList.parse(await check('list',200)).tags.length,1001)
  assert.deepEqual(await check('stats',200,{query:'?limit=2'}),{success:true,total:1001,stats:all.slice(0,2)})

  for (const table of ['tags','user_assets']) {
    for (const fault of ['error','missing count','changed total','partial','replay','mixed owner','mixed team','malformed','extra']) {
      db.onPage=page=>{
        if (page.table!==table || page.start!==1000) return
        switch (fault) {
          case 'error': return Response.json({message:'internal-fiction'},{status:400})
          case 'missing count': page.total=null; break
          case 'changed total': page.total=1002; break
          case 'partial': page.rows=[]; break
          case 'replay': page.rows[0].id=serial(1000); break
          case 'mixed owner': page.rows[0].user_id=bob; break
          case 'mixed team': page.rows[0].team_id=bob; break
          case 'malformed':
            if (table==='tags') page.rows[0].name=' '
            else page.rows[0].tags=['label',7]
            break
          case 'extra': page.rows[0].metadata='internal-fiction'; break
        }
      }
      if (table==='tags') await check('directory',503)
      else {
        const held=tagDirectory.parse(await check('directory',200)).tags
        assert.equal(held.length,1001)
        assert.ok(held.every(item=>item.count===null && item.countStatus==='unavailable'),fault)
      }
    }
  }
  db.tags=[tag(1)]
  db.assets=[asset(1,['Label 1'])]
  for (const change of [{uploaded_by:bob},{is_public:true},{tags:[' ']}]) {
    db.onPage=page=>{if (page.table==='user_assets') Object.assign(page.rows[0],change)}
    assert.equal((await check('directory',200)).tags[0].countStatus,'unavailable')
  }
  for (const change of [{id:'bad'},{created_by:bob},{created_by:null},{visibility:'system'},{is_system:true}]) {
    db.onPage=page=>{Object.assign(page.rows[0],change)}
    await check('list',503)
  }
  assert.equal(db.writes.length,0)
  console.log('Verified tag directory locally')
}

run().catch(error=>{console.error(error);process.exitCode=1})
