import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { mock } from 'node:test'
import { JSDOM } from 'jsdom'
import { describe, it } from 'mocha'
import { createElement } from 'react'
import { sharedAction, sharedState, type SharedAction, type SharedState } from '@/lib/orders/shared-batch-contract'
import { reviewEnded } from '@/lib/reconciliation/access-signal'

const fixture=():SharedState=>({
  staff:'Reviewer One',held:false,
  plans:[{
    id:randomUUID(),label:'Standard',contributionCents:88716,
    runs:[{orders:['SIM-80','SIM-140','SIM-1200'],pieces:1420}],
  }],
  reservations:[{
    id:randomUUID(),owner:'Reviewer One',mine:true,state:'reserved',orders:['SIM-95'],pieces:95,version:4,overdue:true,
  },{
    id:randomUUID(),owner:'Reviewer Two',mine:false,state:'held',orders:['SIM-60'],pieces:60,version:2,overdue:false,
  }],
  events:[{reference:'SIM-LOG-01',action:'Confirmed',staff:'Reviewer One',at:'2027-01-22T15:00:00Z'}],
})
const json=(data:unknown,status=200)=>Response.json(data,{status,headers:{'cache-control':'private, no-store'}})
const blocked=(status:number)=>json({error:'Internal database detail'},status)
type Run={
  view:import('@testing-library/react').RenderResult
  data:SharedState
  button:(label:string)=>HTMLButtonElement
  click:(label:string)=>void
  fill:(label:string,text:string)=>void
  signal:(event:string)=>void
  read:()=>Promise<Response>
  post:(body:SharedAction)=>Promise<Response>
  actions:Array<{body:SharedAction;recover:boolean}>
}

async function exercise(test:(run:Run)=>Promise<void>,initial?:Run['read']) {
  const dom=new JSDOM('<!doctype html><body></body>',{url:'http://127.0.0.1:3010',pretendToBeVisual:true})
  // This JSDOM version lacks the browser's secure-context UUID generator.
  Object.defineProperty(dom.window.crypto,'randomUUID',{value:randomUUID})
  const keys=['window','document','Node','HTMLElement','HTMLInputElement','MutationObserver','getComputedStyle'] as const
  const original=Object.getOwnPropertyDescriptors(globalThis)
  const data=fixture()
  const actions:Run['actions']=[]
  const requests:Array<{path:string;options:RequestInit}>=[]
  const transport:Pick<Run,'read'|'post'>={
    read:initial ?? (async()=>json(data)),
    post:async ()=>json({message:'Saved once.'}),
  }
  const fetch=mock.method(globalThis,'fetch',async(path:string,options:RequestInit)=>{
    requests.push({path,options})
    if (options.method==='POST') {
      const body=sharedAction.parse(JSON.parse(String(options.body)))
      actions.push({body,recover:new Headers(options.headers).get('x-recover-only')==='1'})
      return transport.post(body)
    }
    return transport.read()
  })
  try {
    for (const key of keys) Object.defineProperty(globalThis,key,{configurable:true,value:dom.window[key]})
    const {render,fireEvent}=await import('@testing-library/react/pure')
    const {SmartPlanner}=await import('@/components/admin/reconciliation/smart-planner')
    const view=render(createElement(SmartPlanner,{active:true,shared:true}))
    const button=(name:string)=>view.getByRole('button',{name}) as HTMLButtonElement
    try {
      if (!initial) await view.findByText('Shared reservations')
      const run:Run={
        view,data,button,actions,
        get read(){return transport.read},set read(fn){transport.read=fn},
        get post(){return transport.post},set post(fn){transport.post=fn},
        click:name=>fireEvent.click(button(name)),
        fill:(name,value)=>fireEvent.change(view.getByLabelText(name),{target:{value}}),
        signal:name=>fireEvent(window,new dom.window.Event(name)),
      }
      await test(run)
      assert(requests.length)
      for (const {path,options} of requests) {
        assert.equal(path,options.method==='POST'?'/exercise/action':'/exercise/state')
        assert.equal(options.cache,'no-store')
        assert.equal(options.mode,'same-origin')
        assert.equal(options.redirect,'error')
        assert.equal(new Headers(options.headers).has('authorization'),false)
      }
      assert.equal(dom.window.localStorage.length+dom.window.sessionStorage.length,0)
      assert(!view.container.textContent!.includes('Internal database detail'))
    } finally {view.unmount()}
  } finally {
    fetch.mock.restore()
    dom.window.close()
    for (const key of keys) {
      if (original[key]) Object.defineProperty(globalThis,key,original[key])
      else Reflect.deleteProperty(globalThis,key)
    }
  }
}

describe('Shared batch planner in the isolated staff rehearsal',()=>{
  it('rejects injected authority, extra fields, blank reasons and repeated membership',()=>{
    const state=fixture(),plan=state.plans[0]
    const action={action:'reserve',reason:'Verified',operationId:randomUUID(),planId:plan.id}
    assert(sharedAction.safeParse(action).success)
    for (const extra of [{role:'admin'},{orders:['SIM-80']},{reason:'  '},{staff:'Reviewer One'},{operationId:'x'}]) {
      assert(!sharedAction.safeParse({...action,...extra}).success)
    }
    plan.runs.push({orders:['SIM-80'],pieces:80})
    assert(!sharedState.safeParse(state).success)
  })

  it('shows grouped work and submits only the reviewed ID, reason and one operation',()=>exercise(async run=>{
    const {view,data,button,click,fill,actions}=run
    assert.match(view.container.textContent!,/SIM-80.*SIM-140.*SIM-1200.*\$887.16.*3 orders · 1,420 pieces/)
    fill('Decision reason','  ')
    assert(button('Reserve plan').disabled)
    const id=data.plans[0].id
    run.post=async()=>{data.plans=[];return json({message:'Reserved once.'})}
    fill('Decision reason','  Verified plan  ')
    click('Reserve plan')
    await view.findByText(/No eligible orders/)
    assert(view.getByText('Reserved once.'))
    assert.equal(actions.length,1)
    assert.deepEqual(actions[0],{recover:false,body:{operationId:actions[0].body.operationId,action:'reserve',reason:'Verified plan',planId:id}})
  }))

  it('checks lost replies by exact lookup only and refuses a replacement after another failed lookup',()=>exercise(async run=>{
    const {view,click,fill,actions,button}=run
    run.post=async()=>{throw Error('Lost reply')}
    fill('Decision reason','Keep this operation')
    click('Reserve plan')
    await view.findByText(/Confirmation is missing/)
    assert(button('Reserve plan').matches(':disabled'))
    run.post=async()=>blocked(409)
    click('Check original request')
    await view.findByText(/Confirmation is missing/)
    run.post=async()=>json({message:'Found original.'})
    click('Check original request')
    await view.findByText('Found original.')
    assert.equal(actions.length,3)
    assert.deepEqual(actions.slice(1),Array(2).fill({...actions[0],recover:true}))
  }))

  it('refreshes after a conflict and never silently substitutes an updated selection',()=>exercise(async run=>{
    const {view,data,click,fill,actions}=run
    run.post=async()=>{
      data.plans[0].id=randomUUID()
      return blocked(409)
    }
    fill('Decision reason','Test a competing selection')
    click('Reserve plan')
    await view.findByText(/The plan changed/)
    assert(!view.queryByText('Reserve plan'))
    assert.equal(actions.length,1)
  }))

  it('filters by owner, shows review flags and history, and binds confirmed transfers and dissolutions to a version',()=>exercise(async run=>{
    const {view,data,click,fill,actions,button}=run
    click('My reservations')
    assert(!view.queryByText('SIM-60'))
    click('All reservations')
    assert(view.getByText('SIM-60'))
    click('Needs review')
    assert(view.getByText('SIM-60'))
    assert(view.getByText('SIM-95'))
    assert.equal(view.getAllByText('Dissolve').length,1)
    click('Reservation history')
    assert(view.getByText('SIM-LOG-01'))
    assert(!view.queryByText('Transfer'))
    click('All reservations')
    click('Dissolve')
    assert(button('Confirm dissolution').disabled)
    click('Cancel')
    click('Transfer')
    fill('Reason for change','Shift changed')
    run.post=async()=>{
      data.reservations[0].version++
      return json({message:'Transferred once.'})
    }
    click('Confirm transfer')
    await view.findByText(/Version 5/)
    click('Dissolve')
    fill('Reason for change','Verified no production commitment')
    run.post=async()=>json({message:'Released to review.'})
    click('Confirm dissolution')
    await view.findByText('Released to review.')
    assert.equal(actions.length,2)
    const [first,second]=actions.map(x=>x.body)
    assert(first.action==='transfer' && first.version===4)
    assert(second.action==='dissolve' && second.version===5)
    assert.equal(first.reservationId,second.reservationId)
    assert.notEqual(first.operationId,second.operationId)
  }))

  it('holds the whole register and removes active data on denied refresh',()=>exercise(async run=>{
    const {view,data,click,button}=run
    data.held=true
    click('Refresh')
    await view.findByText(/Reservations are on hold/)
    assert(button('Reserve plan').matches(':disabled'))
    click('All reservations')
    assert(!view.queryByText('Dissolve'))
    run.read=async()=>blocked(403)
    click('Refresh')
    await view.findByText(/Staff access ended/)
    assert(!/Reviewer|SIM-|Shared reservations/.test(view.container.textContent!))
  }))

  it('clears immediately on logout and ignores delayed replies, including on focus',()=>exercise(async run=>{
    const {view,signal,fill,click}=run
    let finish!:(response:Response)=>void
    run.post=()=>new Promise(resolve=>{finish=resolve})
    fill('Decision reason','Only visible to staff')
    click('Reserve plan')
    signal(reviewEnded)
    assert(view.getByText(/Staff access ended/))
    finish(json({message:'Stale reply'}))
    signal('focus')
    await new Promise(resolve=>setTimeout(resolve,10))
    assert(!/Reviewer|SIM-|Shared reservations|Stale reply/.test(view.container.textContent!))
  }))

  it('conceals on page hide and denies a different signed-in reviewer on return',()=>exercise(async run=>{
    const {view,data,signal}=run
    signal('pagehide')
    assert(!/Reviewer|SIM-|Shared reservations/.test(view.container.textContent!))
    data.staff='Different reviewer'
    signal('focus')
    await view.findByText(/Staff access ended/)
  }))

  it('conceals an interrupted decision and looks up the original after rechecking the same reviewer',()=>exercise(async run=>{
    const {view,signal,click,actions,fill}=run
    let finish!:(response:Response)=>void
    run.post=()=>new Promise(resolve=>{finish=resolve})
    fill('Decision reason','Original decision')
    click('Reserve plan')
    signal('pagehide')
    assert(view.getByText(/Checking staff access/))
    assert(!/Reviewer|SIM-|Original decision/.test(view.container.textContent!))
    finish(json({message:'Stale reply'}))
    signal('focus')
    await view.findByText(/Confirmation is missing/)
    assert(!view.queryByText('Stale reply'))
    run.post=async()=>json({message:'Already confirmed.'})
    click('Check original request')
    await view.findByText('Already confirmed.')
    assert.equal(actions.length,2)
    assert.deepEqual(actions[1],{...actions[0],recover:true})
  }))

  it('removes staff content on action denial and never offers a retry',()=>exercise(async run=>{
    const {view,click,fill,signal,actions}=run
    run.post=async()=>blocked(403)
    fill('Decision reason','Recheck access')
    click('Reserve plan')
    await view.findByText(/Staff access ended/)
    signal('focus')
    assert.equal(actions.length,1)
    assert(!/Reviewer|SIM-|Check original request|Shared reservations/.test(view.container.textContent!))
  }))

  it('withholds invalid or cacheable responses and shows a recoverable error',()=>exercise(async run=>{
    const {view,click,data}=run
    await view.findByText(/Reservations could not be verified/)
    run.read=async()=>Response.json(data)
    click('Reload')
    await view.findByText(/Reservations could not be verified/)
    assert(!view.queryByText('Shared reservations'))
    run.read=async()=>json(data)
    click('Reload')
    await view.findByText('Shared reservations')
  },async()=>json({unexpected:'data'})))
})
