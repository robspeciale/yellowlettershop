import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { JSDOM } from 'jsdom'
import { account,alice,bob,staff,stub } from './history-example'

type Session={user:{id:string};access_token:string}
const path='/api/admin/users/'+alice
const login=(id:string):Session=>({user:{id},access_token:'fictional'})

async function run() {
  const dom = new JSDOM('<!doctype html><body></body>',{url:'http://127.0.0.1:3010/',pretendToBeVisual:true})
  for (const key of ['document','window','Element','DocumentFragment','NodeFilter','HTMLSelectElement','HTMLElement','HTMLInputElement','Event','Node','MutationObserver',
    'getComputedStyle','requestAnimationFrame','cancelAnimationFrame','CustomEvent','MouseEvent'] as const) {
    Object.defineProperty(globalThis,key,{ configurable:true,value:dom.window[key] })
  }
  class TestResizeObserver { observe() {} unobserve() {} disconnect() {} }
  Object.defineProperty(globalThis,'ResizeObserver',{ value:TestResizeObserver,configurable:true })
  let session:Session|null=login(staff)
  const listeners=new Set<(event:string,s:Session|null)=>void>()
  const auth={
    getSession:async()=>({data:{session},error:null}),
    onAuthStateChange(fn:(event:string,s:Session|null)=>void) {
      listeners.add(fn)
      queueMicrotask(()=>{if(listeners.has(fn)) fn('INITIAL_SESSION',session)})
      return {data:{subscription:{unsubscribe(){listeners.delete(fn)}}}}
    },
  }
  stub('@/utils/supabase/client',{createClient:()=>({auth})})
  stub('next/navigation',{useParams:()=>({userId:alice})})
  const {createElement:h}=await import('react')
  stub('next/link',(props:Record<string,unknown>)=>{
    const link={...props}
    delete link.prefetch
    return h('a',link)
  })
  const {act,render,fireEvent,cleanup}=await import('@testing-library/react/pure')
  const {default:User}=await import('@/app/dashboard/admin/users/[userId]/page')

  const rows=Array.from({length:50},(_,i)=>({id:randomUUID(),type:'credit',amount:1,
    balance_after:51-i,description:'Fictional ledger '+i,
    created_at:new Date(Date.UTC(2021,4,1)-i*1000).toISOString()}))
  const base={...account.credits,balance:51,total:51,history:rows}
  let value:Record<string,unknown>|null=base,unexpected=0,mode='held'
  const writes:Record<string,unknown>[]=[]
  const headers={'X-YLS-Viewer':'matched'}
  let finish: (()=>void)|undefined
  global.fetch=async(input,init)=>{
    const viewer=new Headers(init?.headers).get('X-YLS-Viewer')
    if(viewer!==session?.user.id || init?.cache!=='no-store' || init?.mode!=='same-origin' ||
       init.redirect!=='error') {
      unexpected++
      throw Error('Private viewer required')
    }
    if(input===path && !init?.method) {
      if(viewer!==staff)return Response.json({},{status:403})
      if(new Headers(init?.headers).has('x-yls-access-only'))return new Response(null,{status:204,headers})
      return Response.json({data:{...account,credits:value}},{headers})
    }
    if(input===path+'/credits' && init?.method==='POST') {
      const request=JSON.parse(String(init.body))
      writes.push(request)
      const receipt={id:randomUUID(),user_id:alice,amount:0.02,balance_after:51.02,revision:'d'.repeat(64)}
      if(mode==='stale')receipt.revision=base.revision
      if(mode==='total')receipt.balance_after=5102
      if(mode==='other')receipt.user_id=bob
      if(mode==='pending')await new Promise<void>(resolve=>{finish=resolve})
      if(['valid','different','type','reason','unverified','slow'].includes(mode)){
        value={...base,total:52,hold:mode==='unverified'?'receipt':null,revision:receipt.revision,balance:51.02,history:[{
          id:mode==='different'?randomUUID():receipt.id,type:mode==='type'?'adjustment':'credit',
          description:mode==='reason'?'Other reason':'Reviewed example',amount:0.02,balance_after:51.02,
          created_at:mode==='slow'?new Date(Date.now()+300000).toISOString():'2021-06-01T00:00:00.000Z',
        },...rows.slice(0,49)]}
      }
      return Response.json({data:receipt},{status:201,headers})
    }
    unexpected++
    throw Error('Unplanned request')
  }
  const show=render(h('div'))
  const body=()=>document.body.textContent??''
  let key=0
  async function load(credits:Record<string,unknown>|null){
    value=credits
    await act(async()=>{show.rerender(h(User,{key:++key}))})
    if(show.queryByRole('tab',{name:'Credits'})) {
      await act(async()=>{fireEvent.mouseDown(show.getByRole('tab',{name:'Credits'}),{button:0})})
    }
  }
  const submit=()=>show.getByRole('button',{name:'Add Entry'}) as HTMLButtonElement
  const post=async()=>{
    await act(async()=>{
      fireEvent.change(show.getByLabelText('Description'),{target:{value:'Reviewed example'}})
      fireEvent.change(show.getByLabelText('Amount ($)'),{target:{value:'0.02'}})
    })
    assert.equal(submit().disabled,false)
    const last=writes.length
    await act(async()=>{const btn=submit();btn.click();btn.click()})
    assert.equal(writes.length,last+1)
    assert.deepEqual(writes.at(-1),{amount:0.02,type:'credit',description:'Reviewed example',revision:base.revision})
  }
  try{
    for(const width of [375,1280]){
      Object.defineProperty(window,'innerWidth',{configurable:true,value:width})
      await load({...base,hold:'receipt'})
      assert.match(body(),/Showing 50 of 51 credit entries/)
      assert.match(body(),/Fictional ledger 49/)
      assert.match(body(),/staff activity record/)
      assert.equal(submit().disabled,true)
      assert.equal((show.getByLabelText('Amount ($)') as HTMLInputElement).disabled,true)
    }
    await load({...base,total:1000,hold:'limit'})
    assert.match(body(),/review limit/)
    assert.equal(submit().disabled,true)
    await load(null)
    assert.match(body(),/Credit history unavailable/)
    await load({...base,userId:bob})
    assert.doesNotMatch(body(),/Fictional ledger|51\.00|Fictional owner/)
    assert.equal(writes.length,0)
    for(mode of ['stale','total','other','unchanged','different','type','reason','unverified']){
      await load(base)
      await post()
      assert.ok(body().includes('change is unconfirmed'),mode)
      assert.ok(submit().disabled)
      assert.ok((show.getByLabelText('Amount ($)') as HTMLInputElement).disabled)
    }
    for(mode of ['valid','slow']){
      await load(base)
      await post()
      assert.match(body(),/Showing 50 of 52 credit entries/)
      assert.match(body(),/51\.02/)
      assert.doesNotMatch(body(),/change is unconfirmed/)
      assert.equal((show.getByLabelText('Amount ($)') as HTMLInputElement).disabled,false)
    }
    await load(base)
    mode='pending'
    await post()
    assert.ok(finish)
    session=null
    await act(async()=>{for(const listener of listeners)listener('SIGNED_OUT',null)})
    const hidden=()=>assert.doesNotMatch(body(),/Fictional ledger|51\.00|Fictional owner|Reviewed example/)
    hidden()
    session=login(bob)
    await act(async()=>{for(const listener of listeners)listener('SIGNED_IN',session)})
    await act(async()=>{finish?.()})
    hidden()
    assert.equal(writes.length,11)
    assert.equal(unexpected,0)
  }finally{cleanup();dom.window.close()}
  assert.equal(listeners.size,0)
  console.log('Verified credit-screen locally with delayed and incorrect receipts')
}
run().catch(e=>{console.error(e);process.exitCode=1})
