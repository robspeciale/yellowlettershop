import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { NextRequest } from 'next/server'

const alice = randomUUID(), bob = randomUUID()
let account:string = alice
let requests = 0
let reads = 0
let broken = ''
const id = (n:number) => '00100000-0000-4000-8000-' + String(n).padStart(12, '0')
const stamp = '2026-12-04T12:00:00.123987+00:00'
const row = (index:number, created_by = alice) => ({
  id:id(index), created_by, status:'submitted', total_cost:12.34, payment_status:'authorized',
  proof_approved_at:null as string|null, proof_approved_by:null as string|null,
  proof_urls:null as string[]|null, revision:null as string|null,
  record_count:3, submitted_at:null, created_at:index < 3 ? null : stamp, metadata:'private-package',
})
const rows = [row(900,bob),...Array.from({ length:53 },(_,i)=>row(53-i))]
const db = {
  from(table:string) {
    assert.ok(['saved_designs','campaigns','orders'].includes(table))
    reads++
    const keys:string[] = []
    let owner = '', fields = ''
    let before:string|undefined
    let undated = false
    return {
      select(s:string, opts?:{count?:string; head?:boolean}) {
        fields = s
        if (table !== 'orders') {
          assert.equal(opts?.head,true)
          assert.equal(opts?.count,'exact')
        }
        return this
      },
      eq(key:string,value:string) {
        assert.equal(key,table === 'saved_designs' ? 'user_id' : 'created_by')
        assert.equal(value,account)
        owner = value
        if (table !== 'orders') {
          if (broken === 'counters' && table === 'campaigns') throw Error('private-counter-response')
          return { count:table === 'campaigns' ? 0 : 3, error:broken === 'counters' ? {} : null }
        }
        return this
      },
      order(key:string, opts:{ascending:boolean;nullsFirst?:boolean}) {
        assert.equal(opts.ascending,false)
        keys.push(key)
        return this
      },
      or(value:string) {
        const allowed = rows.find(item=>item.created_at && value === 'created_at.lt."' + item.created_at +
          '",and(created_at.eq."' + item.created_at + '",id.lt.' + item.id + '),created_at.is.null')
        assert.ok(allowed)
        before = allowed.id
        return this
      },
      is(k:string,v:unknown) { assert.equal(k,'created_at'); assert.equal(v,null); undated=true; return this },
      lt(k:string,v:string) { assert.ok(undated); assert.equal(k,'id'); before=v; return this },
      limit(n:number) {
        assert.equal(owner,account)
        assert.deepEqual(keys,['created_at','id'])
        assert.match(fields,/proof_approved_by/)
        assert.match(fields,/revision:metadata->>proof_sha256/)
        if (broken === 'read') throw Error('private-select-response')
        if (broken === 'missing') return { data:null, error:null }
        if (broken === 'unavailable') return { data:[], count:null, error:null }
        const all = rows.filter(entry=>entry.created_by === owner && (!before ||
          (entry.created_at ? !undated && entry.id < before : !undated || entry.id < before)))
        const data = structuredClone(all.slice(0,n))
        if (broken === 'mixed') data.unshift(row(905,bob))
        if (broken === 'repeated') data[1] = data[0]
        if (broken === 'invalid-cursor') data[n-2].created_at = 'yesterday'
        return { data, count:broken === 'bad-count' ? 0 : all.length, error:null }
      },
    }
  },
}
function stub(name:string, exports:unknown) {
  const path = require.resolve(name)
  require.cache[path] = { id:path, filename:path, loaded:true, exports } as NodeModule
}
async function run() {
  global.fetch = async () => { requests++; throw Error('No external calls') }
  stub('@/utils/supabase/server',{ createClient:() => ({ auth:{ getUser:() => ({
    data:{user:account ? { id:account } : null},
  }) } }) })
  let client:unknown = db
  stub('@/utils/supabase/service',{ createClient:()=>client, createServiceClient:()=>client })
  const { GET } = await import('@/app/api/orders/route')
  const get = async (query='',expected=200, viewer = account) => {
    const res = await GET(new NextRequest('http://localhost/api/orders'+query, {
      headers:viewer ? {'X-YLS-Viewer':viewer} : {},
    }),{})
    assert.equal(res.status,expected,query)
    const body = await res.json()
    assert.doesNotMatch(JSON.stringify(body),new RegExp([alice,bob,'private-package','created_by','private-select','private-counter','design-previews'].join('|')))
    if (expected !== 401) assert.match(res.headers.get('Cache-Control')??'',/no-store/)
    if (expected === 200 && viewer) assert.equal(res.headers.get('X-YLS-Viewer'),'matched')
    if (expected !== 200) assert.deepEqual(Object.keys(body),['error'])
    return body
  }
  const next = (page:{ next:{at:string|null;id:string} }) =>
    '?' + new URLSearchParams({ at:page.next.at??'undated',before:page.next.id,limit:'2' })
  const first = await get()
  assert.equal(first.orders.length,50)
  assert.deepEqual(first.next,{ at:stamp,id:id(4) })
  rows.splice(1,0,row(100))
  const older = await get(next(first))
  assert.deepEqual(older.orders.map((r:{id:string})=>r.id),[id(3),id(2)])
  assert.deepEqual(older.next,{ at:null,id:id(2) })
  const end = await get(next(older))
  assert.deepEqual(end.orders.map((r:{id:string})=>r.id),[id(1)])
  assert.equal(end.next,null)
  assert.equal(new Set([...first.orders,...older.orders,...end.orders].map(r=>r.id)).size,53)
  assert.equal((await get('?limit=1',200,'')).orders.length,1)
  const snapshot = reads
  for (const bad of ['?limit=0','?limit=1e2','?limit=201','?limit=2&limit=1','?before='+id(1),
    '?at=undated','?before=bad&at=undated','?before='+id(5)+'&at=2026-01-01,other',
    '?view=dashboard&limit=50','?owner='+bob,'?view=other']) await get(bad,400)
  await get('',409,bob)
  assert.equal(reads,snapshot)

  for (broken of ['read','missing','mixed','repeated','invalid-cursor']) await get('',500)
  broken = ''
  const home = await get('?view=dashboard')
  assert.deepEqual(home.counts,{orders:54,designs:3,campaigns:0})
  assert.equal(home.orders.length,5)
  assert.deepEqual(Object.keys(home.orders[0]).sort(),['displayStatus','id','recordCount','submittedAt'])
  broken = 'counters'
  assert.deepEqual((await get('?view=dashboard')).counts,{orders:54,designs:null,campaigns:null})
  broken = 'bad-count'
  assert.equal((await get('?view=dashboard')).counts.orders,null)
  broken = 'unavailable'
  await get('?view=dashboard',500)
  broken = ''
  account = bob
  await get('',409,alice)
  assert.deepEqual((await get()).orders.map((r:{id:string})=>r.id),[id(900)])
  assert.deepEqual((await get(next(first))).orders,[])
  account = randomUUID()
  const empty = await get('?view=dashboard')
  assert.deepEqual(empty.orders,[])
  assert.equal(empty.counts.orders,0)
  // Check the actual installed query builder independently of the row fake.
  // Its transport is a local function. Nothing opens a network connection.
  account = alice
  const { createClient } = await import('@supabase/supabase-js')
  const sent:URL[] = []
  client = createClient('http://127.0.0.1:3010','fictional-key',{
    auth:{ persistSession:false, autoRefreshToken:false, detectSessionInUrl:false },
    global:{ fetch:async (input,init)=>{
      const request=new Request(input,init)
      assert.equal(request.method,'GET')
      const url=new URL(request.url)
      assert.equal(url.pathname,'/rest/v1/orders')
      sent.push(url)
      return Response.json([])
    } },
  })
  await get(next(first))
  await get(next(older))
  assert.equal(sent.length,2)
  const dates = sent[0].searchParams
  assert.equal(dates.get('order'),'created_at.desc.nullslast,id.desc')
  assert.equal(dates.get('created_by'),'eq.'+alice)
  assert.equal(dates.get('limit'),'3')
  assert.equal(dates.get('or'),'(created_at.lt."'+stamp+'",and(created_at.eq."'+stamp+'",id.lt.'+id(4)+'),created_at.is.null)')
  assert.equal(sent[1].searchParams.get('created_at'),'is.null')
  assert.equal(sent[1].searchParams.get('id'),'lt.'+id(2))
  assert.equal(sent[1].searchParams.get('created_by'),'eq.'+alice)
  account = ''
  await get('',401)
  assert.equal(requests,0)
  console.log('Verified private order history, missing reads and pagination')
}
run().catch(error=>{ console.error(error); process.exitCode=1 })
