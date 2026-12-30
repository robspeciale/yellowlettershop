// Render the real order page and owner hook in a clean process. Only the
// framework params, auth, PDF.js engine and transport are simulated.
import {strict as assert} from 'node:assert'
import {createHash,randomUUID} from 'node:crypto'
import {JSDOM} from 'jsdom'

function stub(name:string,exports:unknown){
  const filename=require.resolve(name)
  require.cache[filename]={id:filename,filename,loaded:true,exports} as NodeModule
}
const bytes='Fictional two-sided proof'
const hash=(data:string)=>createHash('sha256').update(data).digest('hex')
const id=randomUUID(),viewer=randomUUID(),digest=hash(bytes)
const page='/api/orders/'+id
const headers={'X-YLS-Viewer':'matched','Cache-Control':'private, no-store'}
const future=new Date(Date.now()+3600_000).toISOString()
const held={
  id,status:'submitted',displayStatus:'submitted',paymentStatus:'authorized',total:12.5,
  amountAuthorized:12.5,amountCaptured:null,recordCount:10,mailClass:'first_class',postageType:null,
  submittedAt:'2026-12-01T00:00:00Z',trackingCarrier:null,trackingNumber:null,
  proofApprovedAt:null,proofApprovalDeadline:future,proofUrl:null,
}
const ready={...held,displayStatus:'proof_ready',proofRevision:digest,proofUrl:page+'/proof?revision='+digest}
const approved={...ready,displayStatus:'proof_approved',proofApprovedAt:'2026-12-01T01:00:00Z'}
const broken={...held,proofApprovalDeadline:null,paymentReview:'restore_link'}
type Login={user:{id:string}}
async function run(){
  const dom=new JSDOM('<!doctype html><body></body>',{pretendToBeVisual:true,url:'http://127.0.0.1:3010/orders/'+id})
  for(const key of ['window','document','Node','HTMLElement','Element','DocumentFragment','NodeFilter',
    'HTMLInputElement','MutationObserver','HTMLTextAreaElement','getComputedStyle','requestAnimationFrame','cancelAnimationFrame','CustomEvent','MouseEvent'] as const){
    Object.defineProperty(globalThis,key,{configurable:true,value:dom.window[key]})
  }
  let current:Login|null={user:{id:viewer}}
  const events=new Set<(event:string,login:Login|null)=>void>()
  stub('@/utils/supabase/client',{createClient:()=>({auth:{
    onAuthStateChange(fn:(event:string,login:Login|null)=>void){
      events.add(fn)
      queueMicrotask(()=>{if(events.has(fn)) fn('INITIAL_SESSION',current)})
      return {data:{subscription:{unsubscribe(){events.delete(fn)}}}}
    },
  }})})
  const react=await import('react')
  const params=Promise.resolve({orderId:id})
  stub('react',{...react,use:(p:unknown)=>{assert.equal(p,params);return {orderId:id}}})
  stub('next/link','a')
  let pdf=bytes,pages=2
  const renders:{finish:()=>void;fail:()=>void;destroyed:boolean;backStarted:boolean}[]=[]
  // Exercise the real fetch, digest, page-count checks, viewer and decision controls.
  // Simulate only the engine's asynchronous draw on the second page.
  stub('@/components/designer/preview/pdf-engine',{openProof:()=>{
    const draw={finish:()=>{},fail:()=>{},destroyed:false,backStarted:false}
    const done=new Promise<void>((resolve,reject)=>{
      draw.finish=resolve
      draw.fail=()=>reject(Error('Cannot draw'))
    })
    renders.push(draw)
    return {
      destroy:async()=>{draw.destroyed=true},
      promise:Promise.resolve({numPages:pages,getPage:async(n:number)=>({
        getViewport:()=>({width:432,height:288}),
        render:()=>{
          if(n===2)draw.backStarted=true
          return {promise:n===1?Promise.resolve():done,cancel(){}}
        },
      })}),
    }
  }})
  const {act,render,cleanup,within,waitFor}=await import('@testing-library/react/pure')
  const {default:Order}=await import('@/app/orders/[orderId]/page')
  let order:unknown=broken,waiting=false,fail=false,reads=0,unexpected=0
  let deliver!:(r:Response)=>void
  const writes:{path:string;body:unknown}[]=[]
  global.fetch=async(url,options)=>{
    const path=String(url)
    if (path.startsWith(page+'/proof?revision=')) {
      assert.equal(current?.user.id,viewer)
      assert.equal(options?.mode,'same-origin')
      assert.equal(options.cache,'no-store')
      assert.equal(options.redirect,'error')
      return new Response(pdf,{headers:{'Content-Type':'application/pdf'}})
    }
    const h=new Headers(options?.headers)
    if(options?.mode!=='same-origin'||options.cache!=='no-store' || options.redirect!=='error' ||
        h.get('X-YLS-Viewer')!==current?.user.id || ![page,page+'/proof',page+'/approve'].includes(path)){
      unexpected++
      throw Error('Unexpected request')
    }
    if(options.method!=='POST'){
      reads++
      return current?.user.id===viewer?Response.json({order},{headers}):Response.json({error:'Missing'},{status:404})
    }
    writes.push({path,body:options.body?JSON.parse(String(options.body)):null})
    if(waiting) return new Promise(r=>{deliver=r})
    if(fail) throw Error('lost acknowledgement')
    if(path===page)order=held
    if(path===page+'/proof')order=ready
    return Response.json({linked:true},{headers})
  }
  const ui=render(react.createElement(Order,{params}))
  const click=async(name:string)=>act(async()=>{ui.getByRole('button',{name}).click()})
  const login=async(value:Login|null)=>{
    current=value
    await act(async()=>{ for(const fn of events)fn(value?'SIGNED_IN':'SIGNED_OUT',value) })
  }
  const refresh=async(value:unknown)=>{
    order=value
    await act(async()=>{dom.window.dispatchEvent(new dom.window.PageTransitionEvent('pageshow',{persisted:true}))})
  }
  const text=()=>ui.container.textContent??''
  try {
    await ui.findByRole('button',{name:'Restore checkout link'})
    assert.doesNotMatch(text(),/Release hold|Retry proof|Approve & pay/)
    fail=true
    await click('Restore checkout link')
    assert.match(text(),/could not confirm/i)
    assert.equal(reads,1)
    fail=false
    assert.doesNotMatch(text(),/Restore checkout link|Release hold|Retry proof/)
    await click('Refresh order status')
    assert.equal(writes.length,1)
    await click('Restore checkout link')
    assert.deepEqual(writes,[{path:page,body:{action:'restore_link'}},{path:page,body:{action:'restore_link'}}])
    assert.equal(reads,3)
    assert.match(text(),/Retry proof/)
    assert.doesNotMatch(text(),/Restore checkout link/)
    await click('Retry proof')
    assert.equal(writes[2].path,page+'/proof')
    const approval=()=>ui.getByRole('button',{name:/Approve & pay/}) as HTMLButtonElement
    // The loading label precedes the asynchronous PDF import and byte read.
    // Wait for the exact second-page task before finishing or failing it.
    const pendingPage=async(n:number)=>{
      await waitFor(()=>assert.equal(renders[n-1]?.backStarted,true))
      assert.equal(renders.length,n)
      return renders[n-1]
    }
    const drawing=async(n:number)=>{
      await ui.findByText(/Loading both sides/)
      assert.equal(approval().disabled,true)
      const task=await pendingPage(n)
      assert.equal(approval().disabled,true)
      return task
    }
    const initial=await drawing(1)
    await act(async()=>{initial.fail()})
    assert.match(text(),/could not display/)
    assert.equal(approval().disabled,true)
    pages=3
    await click('Retry')
    await ui.findByText(/could not display/)
    assert.equal(approval().disabled,true)
    pages=2
    await click('Retry')
    const correct=await drawing(3)
    await act(async()=>{correct.finish()})
    assert.ok(ui.getByRole('img',{name:'Front of design proof'}))
    assert.equal(approval().disabled,true)
    await click('Back')
    assert.ok(ui.getByRole('img',{name:'Back of design proof'}))
    assert.equal(approval().disabled,false)
    await act(async()=>{approval().click()})
    assert.ok(ui.getByRole('alertdialog'))
    await refresh(ready)
    const old=await drawing(4)
    assert.equal(ui.queryByRole('alertdialog'),null)
    pdf=bytes+' revised'
    const revised={...ready,proofRevision:hash(pdf),proofUrl:page+'/proof?revision='+hash(pdf)}
    await refresh(revised)
    const latest=await drawing(5)
    assert.equal(old.destroyed,true)
    await act(async()=>{old.finish()})
    assert.equal(approval().disabled,true)
    await act(async()=>{latest.finish()})
    assert.equal(approval().disabled,true)
    await click('Back')
    assert.equal(approval().disabled,false)
    await act(async()=>{approval().click()})
    fail=true
    await act(async()=>{within(ui.getByRole('alertdialog')).getByRole('button',{name:/Confirm .* payment/}).click()})
    fail=false
    assert.deepEqual(writes.at(-1),{path:page+'/approve',body:{action:'approve',proofRevision:hash(pdf)}})
    assert.doesNotMatch(text(),/Approve & pay|Reject proof|Retry proof/)
    order=ready
    await click('Refresh order status')
    assert.equal(writes.length,4)
    await ui.findByText(/could not verify this proof/)
    assert.equal(approval().disabled,true)
    pdf=bytes
    await refresh({...ready,paymentReview:'capture_interrupted'})
    await ui.findByText(/Loading both sides/)
    const interrupted=await pendingPage(6)
    await act(async()=>{interrupted.finish()})
    assert.ok(ui.getByRole('img',{name:'Front of design proof'}))
    assert.doesNotMatch(text(),/Approve & pay|Release hold|Retry proof|Reject proof/)
    assert.match(text(),/Do not pay again/)
    await refresh({...approved,paymentStatus:'captured',amountCaptured:12.5})
    await click('Check existing payment')
    await act(async()=>{within(ui.getByRole('alertdialog')).getByRole('button',{name:'Check payment'}).click()})
    assert.deepEqual(writes.at(-1),{path:page+'/approve',body:{action:'reconcile',proofRevision:digest}})
    await refresh({...held,paymentReview:'release_pending'})
    await click('Check hold release')
    await act(async()=>{within(ui.getByRole('alertdialog')).getByRole('button',{name:'Check hold release'}).click()})
    assert.deepEqual(writes.at(-1),{path:page+'/approve',body:{action:'reject'}})
    await refresh(ready)
    const beforeLogout=await drawing(7)
    await login(null)
    await login({user:{id:randomUUID()}})
    await act(async()=>{beforeLogout.finish()})
    assert.equal(ui.container.querySelector('canvas'),null)
    assert.doesNotMatch(text(),/Approve & pay|Download PDF|12\.50/)
    order=broken
    await login({user:{id:viewer}})
    waiting=true
    await click('Restore checkout link')
    assert.ok((ui.getByRole('button',{name:/Restoring link/}) as HTMLButtonElement).disabled)
    await login(null)
    assert.doesNotMatch(text(),/checkout link|12\.50|Retry proof|Fictional PDF/)
    await login({user:{id:randomUUID()}})
    await act(async()=>{deliver(Response.json({linked:true},{headers}))})
    assert.match(text(),/Order not found/)
    assert.doesNotMatch(text(),/checkout link|12\.50|Retry proof|Fictional PDF/)
    assert.equal(writes.length,7)
    assert.equal(unexpected,0)
    console.log('Verified owner page, restore, separate proof retry, decision recovery and account switch')
  } finally {
    cleanup()
    dom.window.close()
  }
}
run().catch(error=>{console.error(error);process.exitCode=1})
