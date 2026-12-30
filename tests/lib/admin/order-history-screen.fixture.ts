import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { JSDOM } from 'jsdom'
import { account,alice,bob,orderId,other,person,purchase,row,staff,stub } from './history-example'

type Session={ user:{ id:string }; access_token:string }
type Pending={ done:(response:Response)=>void;viewer:string;path:string;signal:AbortSignal;check:boolean }
const entry={...row,user_profiles:person}
const page={page:1,limit:25,total:1,orders:[entry]}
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
  let params={userId:alice as string,orderId}
  let query=new URLSearchParams()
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
  stub('next/navigation',{useParams:()=>params,useSearchParams:()=>query})
  const {createElement:h}=await import('react')
  stub('next/link',(props:Record<string,unknown>)=>{
    const link={...props}
    delete link.prefetch
    return h('a',link)
  })
  const {act,render,fireEvent,cleanup}=await import('@testing-library/react/pure')
  const {default:List}=await import('@/app/dashboard/admin/orders/page')
  const {default:Detail}=await import('@/app/dashboard/admin/orders/[orderId]/page')
  const {default:User}=await import('@/app/dashboard/admin/users/[userId]/page')
  const pending:Pending[]=[]
  let unexpected=0, dispatchReads=0
  global.fetch=async(input,init)=>{
    const path=String(input)
    const head=new Headers(init?.headers)
    if (!init?.method || init.method==='GET') {
      if (path==='/api/admin/orders/'+orderId+'/dispatch' && init?.cache==='no-store') {
        dispatchReads++
        return Response.json({orderStatus:'completed',dispatch:null,mailingReview:'production',submissionEnabled:false})
      }
      const viewer=head.get('X-YLS-Viewer')
      if (init?.signal && init.mode==='same-origin' && init.cache==='no-store' && init.redirect==='error' &&
          viewer && /^\/api\/admin\/(users|orders)[/?]/.test(path)) {
        const signal=init.signal
        return new Promise<Response>(done=>pending.push({path,viewer,signal,check:head.get('x-yls-access-only')==='1',done}))
      }
    }
    unexpected++
    throw Error('Unplanned request')
  }

  const show=render(h('div'))
  const body=()=>document.body.textContent ?? ''
  const hidden=()=>assert.doesNotMatch(body(),/Fictional owner|fictional@example|abc00031|217\.50|pi_Fictional|20\.50|Printer status update/)
  const change=async (id:string|null)=>{
    session=id ? login(id) : null
    await act(async()=>{for(const fn of listeners) fn(id?'SIGNED_IN':'SIGNED_OUT',session)})
  }
  const tab=async(name:RegExp)=>act(async()=>{fireEvent.mouseDown(show.getByRole('tab',{name}),{button:0})})
  const click=async(name:string)=>act(async()=>{show.getByRole('button',{name}).click()})
  const nav=async(event:string)=>act(async()=>{
    window.dispatchEvent(new dom.window.PageTransitionEvent(event,{persisted:true}))
  })
  const shift=(check:boolean)=>{
    const item=pending.shift()
    assert.ok(item,'missing GET, page starts with '+body().slice(0,90))
    assert.equal(item.viewer,session?.user.id)
    assert.equal(item.check,check)
    return item
  }
  const reply=async(item:Pending,data:unknown,code=200)=>act(async()=>{
    item.done(code===204 ? new Response(null,{status:204,headers}) : Response.json(data,{status:code,headers}))
  })
  const load=async(data:unknown,match?:string)=>{
    const first=shift(false)
    if (match) assert.equal(first.path,match)
    await reply(first,data)
    hidden()
    const second=shift(true)
    assert.equal(second.path,first.path)
    await reply(second,null,204)
  }
  const mount=async(component:()=>React.ReactElement)=>act(async()=>{show.rerender(h(component))})
  const visit=async(search:string)=>{
    query=new URLSearchParams(search)
    await mount(List)
  }
  const concealed=()=>{
    hidden()
    for (const id of [alice,bob]) assert.ok(!body().includes(id))
    assert.doesNotMatch(body(),/Showing \d/)
  }
  try {
    await mount(List)
    const rows=[entry,...Array.from({length:24},()=>({...entry,id:randomUUID()}))]
    await load({...page,orders:rows,total:26},'/api/admin/orders?page=1&limit=25')
    assert.match(body(),/1–25 of 26/)
    assert.match(body(),/Needs review/)
    assert.match(body(),/\$217\.50/)
    assert.equal(show.getByRole('link',{name:'View order abc00031'}).getAttribute('href'),'/dashboard/admin/orders/'+orderId)
    await click('Next')
    hidden()
    const delayed=shift(false)
    assert.match(delayed.path,/page=2/)
    await act(async()=>{fireEvent.change(show.getByLabelText('Recorded status'),{target:{value:'shipped'}})})
    assert.equal(delayed.signal.aborted,true)
    await reply(delayed,{...page,page:2,total:26})
    hidden()
    await load({...page,orders:[{...entry,user_profiles:null,created_at:null,record_count:null,total_cost:null}]},
      '/api/admin/orders?page=1&limit=25&status=shipped')
    assert.match(body(),/Profile unavailable/)
    assert.match(body(),/Needs review/)
    assert.doesNotMatch(body(),/Invalid Date|\$0\.00|Fictional owner/)
    await nav('pagehide')
    hidden()
    await nav('pageshow')
    await reply(shift(false),{...page,total:25})
    hidden()
    assert.match(body(),/Unable to confirm/)
    await click('Retry')
    await reply(shift(false),page)
    await reply(shift(true),{},403)
    hidden()
    await click('Retry')
    await load({...page,total:0,orders:[]})
    assert.match(body(),/No matching orders/)
    const filter='userId='+alice
    const scope=(page:number)=>'/api/admin/orders?page='+page+'&limit=25&'+filter
    await visit(filter)
    await load({...page,orders:rows,total:26},scope(1))
    assert.ok(body().includes(alice))
    assert.equal(show.getByRole('link',{name:'Clear account filter'}).getAttribute('href'),'/dashboard/admin/orders')
    await click('Next')
    concealed()
    await load({...page,page:2,total:26},scope(2))
    assert.match(body(),/26–26 of 26/)
    await act(async()=>{fireEvent.change(show.getByLabelText('Recorded status'),{target:{value:'submitted'}})})
    concealed()
    await load(page,scope(1)+'&status=submitted')
    await nav('pagehide')
    concealed()
    await nav('pageshow')
    const staleScope=shift(false)
    assert.equal(staleScope.path,scope(1)+'&status=submitted')
    await visit('userId='+bob)
    assert.ok(staleScope.signal.aborted)
    await reply(staleScope,page)
    concealed()
    const scopedOrder={...entry,created_by:bob,user_profiles:null}
    await load({...page,total:2,orders:[{...scopedOrder,id:randomUUID()},entry]},
      '/api/admin/orders?page=1&limit=25&userId='+bob)
    concealed()
    assert.match(body(),/Unable to confirm/)
    await click('Retry')
    await load({...page,orders:[{...entry,created_by:null,user_profiles:null}]})
    concealed()
    assert.match(body(),/Unable to confirm/)
    await click('Retry')
    await load({...page,orders:[scopedOrder]})
    assert.ok(body().includes(bob))
    await change(null)
    concealed()
    await change(staff)
    await reply(shift(false),{},403)
    concealed()
    for (const invalid of ['userId','userId=bad','userID='+alice,filter+'&'+filter,filter+'&userId='+bob,filter+'&unknown=1']) {
      await visit(invalid)
      concealed()
      assert.match(body(),/Invalid account filter/)
      assert.equal(pending.length,0)
    }
    await visit('')
    await load(page,'/api/admin/orders?page=1&limit=25')
    assert.ok(!show.queryByRole('link',{name:'Clear account filter'}))
    await mount(Detail)
    await load({data:purchase},'/api/admin/orders/'+orderId)
    assert.match(body(),/Mailing on hold/)
    assert.match(body(),/Needs review/)
    assert.match(body(),/Printer status update/)
    assert.match(body(),/4 x 6 postcard/)
    assert.match(body(),/\$217\.50/)
    assert.match(body(),/\$20\.50/)
    assert.doesNotMatch(body(),/Delivered|Shipment sent|Invalid Date/)
    await nav('pagehide')
    hidden()
    await nav('pageshow')
    const previous=shift(false)
    params={...params,orderId:randomUUID()}
    await mount(Detail)
    assert.equal(previous.signal.aborted,true)
    await reply(previous,{data:purchase})
    await load({data:purchase})
    hidden()
    assert.match(body(),/Unable to confirm/)
    params={userId:alice,orderId}
    await mount(Detail)
    await load({data:{...purchase,user:null,timeline:null,payments:[]}})
    assert.match(body(),/Staff history unavailable/)
    assert.match(body(),/Customer profile unavailable/)
    assert.match(body(),/No linked payment/)
    await change(null)
    hidden()
    await change(other)
    await reply(shift(false),{},403)
    hidden()
    assert.equal(dispatchReads,2)
    await change(staff)
    const old=shift(false)
    await change(other)
    await reply(old,{data:purchase})
    assert.equal(old.signal.aborted,true)
    await reply(shift(false),{},409)
    hidden()
    await mount(User)
    await load({data:account},'/api/admin/users/'+alice)
    await tab(/Orders \(25\)/)
    assert.match(body(),/Showing 20 of 25 orders/)
    assert.equal(show.getByRole('link',{name:'View all orders'}).getAttribute('href'),'/dashboard/admin/orders?'+filter)
    assert.match(body(),/Needs review/)
    await tab(/Payments \(1 recent\)/)
    assert.match(body(),/Recorded payments/)
    assert.match(body(),/\$217\.50/)
    assert.match(body(),/\$20\.50/)
    assert.doesNotMatch(body(),/Invalid Date|\$2\.1[78]|pi_Fictional/)
    assert.equal(show.getByRole('link',{name:'View order '+orderId}).getAttribute('href'),'/dashboard/admin/orders/'+orderId)
    await act(async()=>{window.dispatchEvent(new window.Event('yls:private-review-ended'))})
    hidden()
    await nav('pagehide')
    await nav('pageshow')
    hidden()
    assert.equal(pending.length,0)
    await change(staff)
    await reply(shift(false),{data:account})
    await change(null)
    await reply(pending.shift()!,null,204)
    hidden()
    await change(staff)
    await reply(shift(false),{data:{...account,orders:[{...row,created_by:bob}],orderCount:1}})
    hidden()
    await click('Check again')
    await load({data:{...account,credits:null,notes:null,accountVerified:false,email:null}})
    assert.match(body(),/Account verification unavailable/)
    assert.ok((show.getByRole('button',{name:'Reset Password'}) as HTMLButtonElement).disabled)
    // A staff role can change without an auth event. Exercise a real access refresh.
    await act(async()=>{await new Promise(resolve=>setTimeout(resolve,10100))})
    await reply(shift(true),{},403)
    hidden()
    assert.match(body(),/Staff access required/)
    params={userId:'invalid',orderId:'invalid'}
    await mount(Detail)
    assert.match(body(),/Invalid order number/)
    await mount(User)
    assert.match(body(),/Invalid user ID/)
    assert.equal(pending.length,0)
    assert.equal(unexpected,0)
  } finally {
    cleanup()
    dom.window.close()
  }
  assert.equal(listeners.size,0)
  console.log('Verified staff history, pagination, holds, dollars, sign-out, role revocation and back navigation')
}
run().catch(error=>{console.error(error);process.exitCode=1})
