import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { JSDOM } from 'jsdom'

function stub(name:string, exports:unknown) {
  const path = require.resolve(name)
  require.cache[path] = { id:path, filename:path, loaded:true, exports } as NodeModule
}

type Pending = { done:(reply:Response)=>void; viewer:string|null; path:string; signal:AbortSignal }
type Login = {user:{id:string}}
const first = { user:{ id:randomUUID() } }, second = { user:{ id:randomUUID() } }
const example = (id:string) => ({
  id, status:'submitted', displayStatus:'review', submittedAt:'2026-12-01T01:00:00Z', recordCount:7,
  proofUrl:null, proofApprovedAt:null, total:24.78, paymentStatus:'authorized', amountAuthorized:24.78,
  amountCaptured:null, trackingNumber:null, trackingCarrier:null, mailClass:null, postageType:null,
})
const loaded = Array.from({length:50},(_,i)=>example('00000001-0000-4000-8000-'+String(i).padStart(12,'0')))
const target = example('abcde789-0000-4000-8000-000000000051')
const other = example('bee00007-0000-4000-8000-000000000052')
const page = {orders:loaded,next:{id:loaded[49].id,at:'2026-12-01T00:00:00.002333Z'}}
const older = {orders:[target],next:null}
const newest = {orders:[other],next:null}
const home = (row:typeof target) => ({orders:[row],counts:{orders:1,designs:16,campaigns:0},next:null})

async function run() {
  const dom = new JSDOM('<!doctype html><body></body>',{url:'http://127.0.0.1:3010/',pretendToBeVisual:true})
  for (const key of ['document','window','Element','DocumentFragment','NodeFilter','HTMLSelectElement','HTMLElement','HTMLInputElement','Event','Node','MutationObserver',
    'getComputedStyle','requestAnimationFrame','cancelAnimationFrame','CustomEvent','MouseEvent'] as const) {
    Object.defineProperty(globalThis,key,{ configurable:true,value:dom.window[key] })
  }
  class TestResizeObserver { observe() {} unobserve() {} disconnect() {} }
  Object.defineProperty(globalThis,'ResizeObserver',{ value:TestResizeObserver,configurable:true })
  let current:Login = first
  let admin = true
  let signOuts = 0
  let finishExit!: (value:unknown)=>void
  const redirects:string[] = []
  const router = { replace:(path:string)=>redirects.push(path),refresh:()=>{} }
  const listeners = new Set<(event:string,login:Login|null)=>void>()
  const auth = {
    onAuthStateChange(fn:(event:string,login:Login|null)=>void) {
      listeners.add(fn)
      queueMicrotask(()=>{ if (listeners.has(fn)) fn('INITIAL_SESSION',current) })
      return {data:{subscription:{unsubscribe(){ listeners.delete(fn) }}}}
    },
    signOut:() => { signOuts++; return new Promise(resolve=>{ finishExit=resolve }) },
  }
  stub('@/utils/supabase/client',{createClient:()=>({auth})})
  stub('@/hooks/use-admin',{useAdmin:()=>({isAdmin:admin,isLoading:false})})
  stub('@/hooks/use-media-query',{useMediaQuery:()=>true})
  stub('@/components/dashboard/media-upload',()=>null)
  stub('next/navigation',{usePathname:()=>'/dashboard',useRouter:()=>router})
  stub('next/link','a')
  const initial = new Array<Pending>()
  let unexpected = 0
  global.fetch = async (url,opts)=>{
    if (!opts?.signal || opts.mode!=='same-origin' || opts.cache!=='no-store' ||
        !/^\/api\/orders(?:\?|$)/.test(String(url)) || opts.method && opts.method!=='GET') {
      unexpected++
      throw Error('Unexpected history request')
    }
    const signal = opts.signal
    const viewer = new Headers(opts.headers).get('X-YLS-Viewer')
    return new Promise<Response>(done=>initial.push({viewer,path:String(url),signal,done}))
  }
  const {createElement:h} = await import('react')
  const {act,render,fireEvent,cleanup} = await import('@testing-library/react/pure')
  const {default:Orders} = await import('@/app/dashboard/orders/page')
  const {default:Dashboard} = await import('@/app/dashboard/page')
  const {default:Activity} = await import('@/app/dashboard/activity/page')
  const {DashboardLayout} = await import('@/components/dashboard/dashboard-layout')
  const show = render(h('div'))
  const body = ()=> show.container.textContent ?? ''
  const click = async (name:string) => act(async()=>{show.getByRole('button',{name}).click()})
  const search = ()=>show.getByRole('textbox',{name:'Search by order ID'}) as HTMLInputElement
  const type = async (value:string) => act(async()=>{fireEvent.change(search(),{target:{value}})})
  const switchTo = async (who:Login|null)=>{
    if (who) current=who
    await act(async()=>{ for (const fn of listeners) fn(who ? 'SIGNED_IN':'SIGNED_OUT',who) })
  }
  const step = async (data:unknown, status=200, viewer=current) => {
    const item = initial.shift()
    assert.ok(item,'Missing history read')
    assert.equal(item.viewer,viewer.user.id)
    await act(async()=>item.done(Response.json(data,{status,headers:{'X-YLS-Viewer':'matched'}})))
  }
  const nav = async (event:string) => act(async()=>{
    window.dispatchEvent(new dom.window.PageTransitionEvent(event,{persisted:true}))
  })
  const pending = () => initial.at(-1)!
  const hidden = ()=>assert.doesNotMatch(body(),/ABCDE789|00000001|BEE00007|24\.78|Start a draft|No orders yet/)
  try {
    await act(async()=>show.rerender(h(Orders)))
    hidden()
    assert.equal(pending().path,'/api/orders')
    await step(page)
    assert.match(body(),/50 of 50/)
    assert.match(body(),/Needs review/)
    assert.match(body(),/only to loaded orders/)
    await type(target.id)
    assert.match(body(),/No matches in loaded orders/)
    assert.doesNotMatch(body(),/No orders found|Start a draft/)
    await act(async()=>{
      const more=show.getByRole('button',{name:'Load older orders'})
      more.click()
      more.click()
    })
    assert.equal(initial.length,1)
    const olderPath=pending().path
    assert.equal(new URL(olderPath,window.location.href).searchParams.get('before'),page.next.id)
    assert.equal(new URL(olderPath,window.location.href).searchParams.get('at'),page.next.at)
    await step({error:'private failure'},500)
    assert.equal(search().value,target.id)
    assert.match(body(),/Could not load older orders/)
    assert.doesNotMatch(body(),/private failure|No orders found|Start a draft/)
    await click('Load older orders')
    assert.equal(pending().path,olderPath)
    await step({orders:[loaded[0]],next:null})
    assert.match(body(),/Could not load older orders/)
    await click('Load older orders')
    await step(older)
    assert.match(body(),/#ABCDE789/)
    assert.match(body(),/1 of 51/)
    await type('  #ABcDE789  ')
    assert.match(body(),/1 of 51/)
    assert.ok(show.container.querySelector('a[href="/orders/'+target.id+'"]'))
    assert.equal(show.queryByRole('button',{name:'Load older orders'}),null)
    await type('missing')
    assert.match(body(),/No orders found/)
    assert.doesNotMatch(body(),/Start a draft/)
    await type(target.id)
    await nav('pagehide')
    hidden()
    assert.equal(search().value,'')
    await nav('pageshow')
    await step(page)
    await click('Load older orders')
    const late = pending()
    await switchTo(second)
    hidden()
    assert.ok(late.signal.aborted)
    await step(older,200,first)
    hidden()
    await step(newest)
    assert.match(body(),/BEE00007/)
    assert.doesNotMatch(body(),/ABCDE789|00000001|Load older orders/)
    await switchTo(null)
    hidden()
    await nav('pageshow')
    assert.equal(initial.length,0)
    await switchTo(first)
    await step({error:'private failure'},500)
    hidden()
    await click('Retry')
    await step({orders:[],next:null})
    assert.match(body(),/No orders yet/)
    await act(async()=>show.rerender(h(Dashboard)))
    assert.equal(pending().path,'/api/orders?view=dashboard')
    await step({error:'private failure'},500)
    hidden()
    assert.match(body(),/Unavailable/)
    await click('Retry')
    await step({orders:[],next:null,counts:{orders:null,designs:0,campaigns:0}})
    hidden()
    await click('Retry')
    await step({...home(target),counts:{orders:null,designs:null,campaigns:0}})
    assert.match(body(),/ABCDE789/)
    assert.match(body(),/Unavailable/)
    assert.doesNotMatch(body(),/No orders yet|Start a draft/)
    await nav('pagehide')
    hidden()
    await nav('pageshow')
    await switchTo(second)
    await step(home(target),200,first)
    hidden()
    await step(home(other))
    assert.match(body(),/BEE00007/)
    assert.doesNotMatch(body(),/ABCDE789/)
    await switchTo(null)
    hidden()
    await switchTo(first)
    await step({orders:[],next:null,counts:{orders:0,designs:0,campaigns:0}})
    assert.match(body(),/No orders yet/)
    await act(async()=>show.rerender(h(Activity)))
    assert.match(body(),/Activity logs are unavailable/)
    assert.doesNotMatch(body(),/John Doe|Export Logs|192\.168/)
    assert.ok(show.container.querySelector('a[href="/dashboard/admin/orders"]'))
    admin=false
    await act(async()=>show.rerender(h(Activity)))
    assert.equal(redirects.at(-1),'/dashboard')
    assert.doesNotMatch(body(),/View staff orders/)
    await act(async()=>show.rerender(h(DashboardLayout,{ children:h(Dashboard) })))
    await step(home(target))
    assert.match(body(),/ABCDE789/)
    await click('Sign Out')
    hidden()
    assert.equal(signOuts,1)
    await act(async()=>finishExit({error:{message:'private signout error'}}))
    hidden()
    assert.doesNotMatch(body(),/private signout error/)
    await click('Retry sign-out')
    assert.equal(signOuts,2)
    await act(async()=>finishExit({error:null}))
    hidden()
    assert.equal(redirects.at(-1),'/login')
    assert.equal(initial.length,0)
    assert.equal(unexpected,0)
    console.log('Verified private order history, search, recovery, activity and interrupted sign-out')
  } finally {
    cleanup()
    dom.window.close()
  }
}
run().catch(error=>{ console.error(error instanceof Error ? error.message.slice(0,680) : 'History fixture failed')
  console.error(error instanceof Error ? error.stack?.split('\n').filter(s=>s.includes('fixture.ts:')).slice(0,2) : '')
  process.exitCode=1 })
