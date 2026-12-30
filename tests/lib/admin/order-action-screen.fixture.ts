import { strict as assert } from 'node:assert'
import { JSDOM } from 'jsdom'
import { purchase, orderId, other, staff, stub } from './history-example'

type Session = {user:{id:string};access_token:string}
const path='/api/admin/orders/'+orderId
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
  let delay=false,finish: (()=>void)|undefined
  const auth={
    getSession:async()=>{
      const original=session
      if (delay) await new Promise<void>(resolve=>{finish=resolve})
      return {data:{session:original},error:null}
    },
    onAuthStateChange(fn:(event:string,s:Session|null)=>void) {
      listeners.add(fn)
      queueMicrotask(()=>{if(listeners.has(fn)) fn('INITIAL_SESSION',session)})
      return {data:{subscription:{unsubscribe(){listeners.delete(fn)}}}}
    },
  }
  stub('@/utils/supabase/client',{createClient:()=>({auth})})
  stub('next/navigation',{useParams:()=>({orderId})})
  stub('next/link','a')
  const {createElement:h}=await import('react')
  const {act,render,fireEvent,cleanup}=await import('@testing-library/react/pure')
  const {default:Detail}=await import('@/app/dashboard/admin/orders/[orderId]/page')
  let fault='',unexpected=0,reads=0
  const posts:Record<string,unknown>[]=[]
  global.fetch=async(input,opts)=>{
    const headers=new Headers(opts?.headers)
    if (String(input)===path && (!opts?.method || opts.method==='GET')) {
      const response={'X-YLS-Viewer':'matched'}
      if (headers.get('x-yls-access-only')==='1') return new Response(null,{status:204,headers:response})
      reads++
      return Response.json({data:{...purchase,order:{...purchase.order,displayStatus:'processing'},refundReview:fault==='ledger'}},
        {headers:response})
    }
    if (String(input)===path+'/dispatch' && (!opts?.method || opts.method==='GET')) {
      return Response.json({orderStatus:'processing',dispatch:null,mailingReview:'sender',submissionEnabled:false})
    }
    if (String(input)===path+'/payment' && opts?.method==='POST') {
      assert.equal(headers.get('x-yls-viewer'),staff)
      const matched={'X-YLS-Viewer':'matched'}
      posts.push(JSON.parse(String(opts.body)))
      if (fault==='lost') throw Error('Fictional interruption')
      if (fault==='wrong') return Response.json({status:'pending'})
      if (['failed','canceled'].includes(fault)) return Response.json({status:fault,operationId:posts.at(-1)?.operationId},{headers:matched})
      if (fault==='success') return Response.json({status:'succeeded',operationId:posts.at(-1)?.operationId},{headers:matched})
      if (fault==='mismatch') return Response.json({status:'succeeded',operationId:'other'},{headers:matched})
      return Response.json({status:'reserved',operationId:posts.at(-1)?.operationId},{status:202,headers:matched})
    }
    unexpected++
    throw Error('No provider or actor')
  }
  const show=render(h('div'))
  const body=()=>document.body.textContent??''
  const click=async (name:string)=>act(async()=>{fireEvent.click(show.getByRole('button',{name}))})
  let key=0
  async function start() {
    session=login(staff)
    await act(async()=>show.rerender(h(Detail,{key:++key})))
    assert.match(body(),/Needs review/)
    assert.doesNotMatch(body(),/Processing/)
    if (fault==='ledger') assert.match(body(),/Fulfillment paused/)
    else assert.match(body(),/Mailing on hold/)
  }
  const hide=async(event:string)=>act(async()=>{
    window.dispatchEvent(new dom.window.PageTransitionEvent(event,{persisted:true}))
  })
  const refund=async (value:string)=>{
    await click('Refund')
    assert.match(body(),/Remaining balance \$197.00/)
    await act(async()=>{fireEvent.change(show.getByLabelText('Refund amount'),{target:{value}})})
    await click('Confirm Refund')
  }
  const held=()=>{
    assert.match(body(),/needs review|unconfirmed/i)
    assert.equal(show.queryByRole('button',{name:'Refund'}),null)
    assert.match(body(),/Fulfillment paused/)
    if (['failed','canceled'].includes(fault)) {
      assert.ok(body().includes('Refund '+fault+'.'))
      assert.doesNotMatch(body(),/result is unconfirmed/)
    }
  }
  try {
    await start()
    await refund('197.01')
    assert.match(body(),/within the remaining balance/)
    assert.equal(posts.length,0)
    for (const action of ['hide','account','exit','unmount']) {
      await start()
      delay=true
      finish=undefined
      await refund('12.34')
      assert.ok(finish)
      delay=false
      if (action==='unmount') await act(async()=>show.rerender(h('div')))
      else if (action==='hide') await hide('pagehide')
      else {
        session=action==='account'?login(other):null
        await act(async()=>{for(const fn of listeners) fn(session?'SIGNED_IN':'SIGNED_OUT',session)})
      }
      await act(async()=>{finish?.()})
      assert.equal(posts.length,0)
    }
    for (fault of ['pending','lost','wrong','mismatch','failed','canceled']) {
      await start()
      const before:number=posts.length
      await refund('12.34')
      assert.equal(posts.length,before+1)
      const post=posts.at(-1)!
      assert.equal(post.amount,1234)
      assert.equal(post.expectedRefundedCents,2050)
      assert.equal(post.paymentIntentId,'pi_FictionalTest')
      held()
      await hide('pagehide')
      assert.doesNotMatch(body(),/pi_FictionalTest|217\.50|20\.50/)
      await hide('pageshow')
      held()
      assert.equal(posts.length,before+1)
    }
    fault='success'
    await start()
    const beforeRefresh=reads
    await refund('12.34')
    assert.equal(reads,beforeRefresh+1)
    assert.doesNotMatch(body(),/Fulfillment paused|unconfirmed/)
    fault='ledger'
    await start()
    held()
    assert.equal(unexpected,0)
  } finally {
    cleanup()
    dom.window.close()
  }
  assert.equal(listeners.size,0)
  console.log('Verified staff history, interrupted refund confirmation, balance and session changes')
}

run().catch(error=>{console.error(error);process.exitCode=1})
