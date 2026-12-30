import { strict as assert } from 'node:assert'
import { JSDOM } from 'jsdom'
import { other,staff,stub } from './history-example'
import { counted,report,service } from './dashboard-example'

type Session={ user:{ id:string }; access_token:string }
const login=(id:string):Session=>({user:{id},access_token:'fictional'})
const headers={'X-YLS-Viewer':'matched'}

async function run() {
  const dom = new JSDOM('<!doctype html><body></body>',{url:'http://127.0.0.1:3010/',pretendToBeVisual:true})
  for (const key of ['document','window','Element','DocumentFragment','NodeFilter','HTMLSelectElement','HTMLElement','HTMLInputElement','Event','Node','MutationObserver',
    'getComputedStyle','requestAnimationFrame','cancelAnimationFrame','CustomEvent','MouseEvent'] as const) {
    Object.defineProperty(globalThis,key,{ configurable:true,value:dom.window[key] })
  }
  class TestResizeObserver { observe() {} unobserve() {} disconnect() {} }
  Object.defineProperty(globalThis,'ResizeObserver',{ value:TestResizeObserver,configurable:true })
  let session:Session|null=login(staff)
  const listeners=new Set<(event:string,session:Session|null)=>void>()
  const auth={
    getSession:async()=>({data:{session},error:null}),
    onAuthStateChange(fn:(event:string,s:Session|null)=>void){
      listeners.add(fn)
      queueMicrotask(()=>{if(listeners.has(fn)) fn('INITIAL_SESSION',session)})
      return {data:{subscription:{unsubscribe(){listeners.delete(fn)}}}}
    },
  }
  stub('@/utils/supabase/client',{createClient:()=>({auth})})
  const {createElement:h}=await import('react')
  stub('next/link',(props:Record<string,unknown>)=>{
    const link={...props}
    delete link.prefetch
    return h('a',link)
  })
  const {act,render,fireEvent,cleanup}=await import('@testing-library/react/pure')
  const {default:Home}=await import('@/app/dashboard/admin/page')
  const {default:Settings}=await import('@/app/dashboard/admin/settings/page')
  const {default:Analytics}=await import('@/app/dashboard/admin/analytics/page')
  const show=render(h('div'))
  const body=()=>document.body.textContent??''
  const privateData=()=>assert.doesNotMatch(body(),/Fictional Violet|1,001|2,034|\$197|Staff profile read|Last profile check/)
  const paths:string[]=[]
  let invalid=0, fault='', delay=false
  const pending:Array<{complete:()=>void;signal:AbortSignal}>=[]
  global.fetch=async(input,init)=>{
    const path=String(input)
    const sent=new Headers(init?.headers)
    const check=sent.get('x-yls-access-only')==='1'
    const role=sent.get('x-yls-viewer')
    const days=path.match(/^\/api\/admin\/analytics\?days=(7|30|90)$/)
    const overview=path==='/api/admin/analytics?view=counts'
    const services=path==='/api/admin/health'
    if (!role || !init?.signal || (init.method??'GET')!=='GET' ||
        init.cache!=='no-store' || init.mode!=='same-origin' || ![!!days,overview,services].some(Boolean)) {
      invalid++
      throw Error('Unexpected request')
    }
    paths.push(path)
    if (role!==staff || (check && fault==='revoked')) return new Response(null,{status:403})
    if (check) return new Response(null,{status:204,headers})
    if (fault==='failed') return Response.json({error:'unavailable'},{status:503})
    if (delay) await new Promise<void>(complete=>{pending.push({complete,signal:init.signal!})})
    if (services) return Response.json({data:service},{headers})
    if (overview) {
      const orders=fault==='partial'?{total:null,thisMonth:null,lastMonth:null}:counted.metrics.orders
      return Response.json({data:{...counted,metrics:{...counted.metrics,orders}}},{headers})
    }
    const data=report(Number(days![1]))
    if (fault==='amounts') return Response.json({data:{...counted,payments:{state:'review'}}},{headers})
    if (fault==='empty' || fault==='refunded') {
      const p=data.payments
      const present=fault==='refunded'
      p.revenue={total:0,thisMonth:0,lastMonth:0}
      p.capturedOrders=present ? 1 : 0
      p.topCustomers=present ? [{...p.topCustomers[0],totalSpent:0}] : []
      Object.assign(p,{averageOrderValue:present?0:null})
      for (const row of p.timeline) {
        row.revenue=0
        if(!present) row.orders=0
      }
    }
    return Response.json({data},{headers})
  }
  let key=0
  async function mount(Component:typeof Home){
    await act(async()=>show.rerender(h(Component,{key:++key})))
  }
  const click=async(name:string)=>act(async()=>{fireEvent.click(show.getByRole('button',{name}))})
  const change=async(id:string|null)=>{
    session=id?login(id):null
    await act(async()=>{for(const fn of listeners) fn(id?'SIGNED_IN':'SIGNED_OUT',session)})
  }
  const nav=async(event:string)=>act(async()=>{
    window.dispatchEvent(new dom.window.PageTransitionEvent(event,{persisted:true}))
  })
  const finish=()=>act(async()=>{
    delay=false
    for(const request of pending.splice(0)){
      assert.equal(request.signal.aborted,true)
      request.complete()
    }
  })
  try {
    fault='failed'
    await mount(Home)
    assert.match(body(),/Record counts unavailable/)
    assert.match(body(),/Service status unavailable/)
    assert.doesNotMatch(body(),/Checking record counts|Loading|Test Mode|Vercel/)
    fault='partial'
    await click('Retry counts')
    assert.match(body(),/Some record counts are unavailable/)
    assert.match(body(),/2,034/)
    assert.doesNotMatch(body(),/1,001/)
    fault=''
    await click('Retry counts')
    await click('Retry')
    assert.match(body(),/1,001/)
    assert.equal((body().match(/Not checked/g)??[]).length,2)
    assert.ok(paths.every(path=>path.endsWith('?view=counts') || path.endsWith('/health')))
    await nav('pagehide')
    privateData()
    await change(other)
    await nav('pageshow')
    privateData()
    await change(staff)
    await mount(Settings)
    assert.match(body(),/Staff profile read/)
    assert.doesNotMatch(body(),/Test Mode|Vercel|Connected|HEALTHY|STRIPE_SECRET/)
    fault='failed'
    await click('Refresh')
    privateData()
    fault=''
    await click('Retry')
    assert.match(body(),/Last profile check/)
    await change(null)
    privateData()
    await change(staff)
    await mount(Analytics)
    assert.match(body(),/Fictional Violet/)
    assert.match(body(),/\$197.00/)
    assert.match(body(),/Last 30 days/)
    assert.ok(show.getByRole('table'))
    delay=true
    await click('7 days')
    assert.match(body(),/Checking activity/)
    privateData()
    assert.equal(pending.length,1)
    delay=false
    await click('90 days')
    await finish()
    assert.match(body(),/Last 90 days/)
    assert.equal(show.getByRole('button',{name:'90 days'}).getAttribute('aria-pressed'),'true')
    assert.doesNotMatch(body(),/Last 7 days|Last 30 days/)
    fault='refunded'
    await click('7 days')
    assert.match(body(),/fully refunded/)
    assert.doesNotMatch(body(),/No captures in this period/)
    fault='empty'
    await click('30 days')
    assert.match(body(),/No non-test captures recorded/)
    assert.match(body(),/No captures in this period/)
    fault='amounts'
    await click('7 days')
    assert.match(body(),/Payment totals need review/)
    assert.doesNotMatch(body(),/Fictional Violet|\$197|\$0\.00/)
    fault='failed'
    await click('Retry activity')
    privateData()
    assert.match(body(),/Activity unavailable/)
    fault=''
    await click('Retry activity')
    assert.match(body(),/Fictional Violet/)
    await nav('pagehide')
    privateData()
    delay=true
    await nav('pageshow')
    assert.equal(pending.length,1)
    await change(other)
    await finish()
    privateData()
    await nav('pagehide')
    await nav('pageshow')
    privateData()
    fault='revoked'
    await change(staff)
    privateData()
    assert.match(body(),/Staff access required/)
    fault=''
    await click('Retry activity')
    assert.match(body(),/Fictional Violet/)
    fault='revoked'
    await act(async()=>{await new Promise(resolve=>setTimeout(resolve,10200))})
    privateData()
    assert.match(body(),/Staff access required/)
    fault=''
    await click('Retry activity')
    assert.match(body(),/Fictional Violet/)
    await act(async()=>{window.dispatchEvent(new window.Event('yls:private-review-ended'))})
    privateData()
    assert.equal(invalid,0)
    console.log('Verified staff dashboard screens, refresh, stale replies and private navigation')
  } finally {
    cleanup()
    dom.window.close()
  }
  assert.equal(listeners.size,0)
}
run().catch(error=>{console.error(error);process.exitCode=1})
