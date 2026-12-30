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
  const session:Session=login(staff)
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
  stub('next/navigation',{useParams:()=>({userId:alice})})
  const {createElement:h}=await import('react')
  stub('next/link',(props:Record<string,unknown>)=>{
    const link={...props}
    delete link.prefetch
    return h('a',link)
  })
  const {act,render,fireEvent,cleanup}=await import('@testing-library/react/pure')
  const {default:User}=await import('@/app/dashboard/admin/users/[userId]/page')
  let unexpected=0,mode='lost'
  const writes:string[]=[]
  const note={id:randomUUID(),created_at:'2021-05-10T00:00:00Z',content:'Synthetic saved note'}
  global.fetch=async(input,options)=>{
    const headers=new Headers(options?.headers)
    if (String(input)===path && (!options?.method || options.method==='GET')) {
      const matched={'X-YLS-Viewer':'matched'}
      if (headers.get('x-yls-access-only')==='1') return new Response(null,{status:204,headers:matched})
      const unlinked={...account.payments[0],linked:false}
      const profile=mode==='updated'&&writes.at(-1)===path?{...account.profile,account_status:'suspended'}:account.profile
      const notes=mode==='note-ok'?[note]:mode==='note-different'?[{...note,content:'Other'}]:[]
      return Response.json({data:{...account,profile,notes,payments:[unlinked]}},{headers:matched})
    }
    if (input===path && options?.method==='PATCH') {
      writes.push(path)
      assert.deepEqual(JSON.parse(String(options.body)),{status:'suspended',previousStatus:'active'})
      return Response.json({success:true,userId:mode==='mismatch'?bob:alice,status:'suspended'},
        {headers:{'X-YLS-Viewer':'matched'}})
    }
    if ([path+'/notes',path+'/credits',path+'/password-reset'].includes(String(input)) && options?.method==='POST') {
      writes.push(String(input))
      if (mode.startsWith('note-')) return Response.json({data:{id:note.id,user_id:alice}},
        {status:201,headers:{'X-YLS-Viewer':'matched'}})
      if (mode==='lost') throw Error('Interrupted simulated reply')
      if (mode==='reset'||mode==='other-reset')return Response.json({
        success:true,userId:mode==='reset'?alice:bob,delivery:'unconfirmed',
      },{headers:{'X-YLS-Viewer':'matched'}})
      return Response.json({data:{id:randomUUID(),user_id:bob}},{status:201,headers:{'X-YLS-Viewer':'matched'}})
    }
    unexpected++
    throw Error('Unexpected call')
  }
  const show=render(h('div'))
  const body=()=>document.body.textContent??''
  let key=0
  const mount=async()=>act(async()=>{show.rerender(h(User,{key:++key}))})
  const tab=async(name:RegExp)=>act(async()=>{fireEvent.mouseDown(show.getByRole('tab',{name}),{button:0})})
  const press=async(name:string)=>act(async()=>{
    const target=show.getByRole('button',{name})
    target.click()
    target.click()
  })
  const nav=async(event:string)=>act(async()=>{
    window.dispatchEvent(new dom.window.PageTransitionEvent(event,{persisted:true}))
  })
  const type=async(name:string,value:string)=>act(async()=>{
    fireEvent.change(show.getByLabelText(name),{target:{value}})
  })
  try {
    await mount()
    await tab(/Payments/)
    assert.match(body(),/Unlinked · Needs review/)
    assert.match(body(),/217\.50/)
    await tab(/Notes/)
    delay=true
    await type('Internal note','synthetic test note')
    await press('Add note')
    assert.ok(finish)
    await nav('pagehide')
    delay=false
    await act(async()=>finish?.())
    assert.equal(writes.length,0)
    await nav('pageshow')
    await tab(/Credits/)
    await type('Description','fictional account adjustment')
    await type('Amount ($)','-5.10')
    const disabled=()=> (show.getByRole('button',{name:'Add Entry'}) as HTMLButtonElement).disabled
    assert.ok(disabled())
    await type('Amount ($)','0')
    assert.ok(disabled())
    await type('Amount ($)','2.001')
    assert.ok(disabled())
    await type('Amount ($)','2.50')
    assert.ok(!disabled())
    await press('Add Entry')
    assert.deepEqual(writes,[path+'/credits'])
    assert.match(body(),/unconfirmed/)
    await nav('pagehide')
    assert.doesNotMatch(body(),/Fictional owner|adjustment|unconfirmed/)
    await nav('pageshow')
    assert.match(body(),/unconfirmed/)
    assert.ok(disabled())
    await press('Refresh account')
    assert.ok(disabled())
    await mount()
    mode='wrong'
    await tab(/Notes/)
    await type('Internal note','synthetic example')
    await press('Add note')
    assert.match(body(),/unconfirmed/)
    await mount()
    mode='other-reset'
    await press('Reset Password')
    assert.match(body(),/change is unconfirmed/)
    assert.doesNotMatch(body(),/reset request accepted/i)
    await mount()
    mode='reset'
    await press('Reset Password')
    assert.match(body(),/Email delivery is unconfirmed/)
    assert.doesNotMatch(body(),/email sent/i)
    assert.deepEqual(writes,[path+'/credits',path+'/notes',path+'/password-reset',path+'/password-reset'])
    for(const change of ['note-missing','note-different','note-ok']){
      mode='prior'
      await mount()
      await tab(/Notes/)
      mode=change
      await type('Internal note',note.content)
      const count: number=writes.length
      await press('Add note')
      assert.equal(writes.length,count+1)
      if(change==='note-ok'){
        assert.ok(body().includes(note.content))
        assert.doesNotMatch(body(),/change is unconfirmed/)
      }else assert.match(body(),/change is unconfirmed/)
      assert.equal((show.getByRole('button',{name:'Suspend'}) as HTMLButtonElement).disabled,change!=='note-ok')
    }
    for (const change of ['mismatch','missing','updated']) {
      mode='prior'
      await mount()
      mode=change
      const count: number=writes.length
      await press('Suspend')
      assert.equal(writes.length,count+1)
      if(change==='updated'){
        assert.doesNotMatch(body(),/change is unconfirmed/)
        assert.equal((show.getByRole('button',{name:'Activate'}) as HTMLButtonElement).disabled,false)
      }else{
        assert.match(body(),/change is unconfirmed/)
        assert.ok((show.getByRole('button',{name:'Suspend'}) as HTMLButtonElement).disabled)
      }
    }
    assert.equal(unexpected,0)
  } finally {
    cleanup()
    dom.window.close()
  }
  assert.equal(listeners.size,0)
  console.log('Verified staff history, unlinked payments and uncertain account actions')
}

run().catch(error=>{console.error(error);process.exitCode=1})
