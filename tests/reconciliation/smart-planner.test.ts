import { strict as assert } from 'node:assert'
import { mock } from 'node:test'
import { JSDOM } from 'jsdom'
import { describe, it } from 'mocha'
import { createElement } from 'react'

type View=import('@testing-library/react').RenderResult
type Controls={
  view:View
  click:(name:string)=>void
  change:(label:string,value:string)=>void
  choosePlan:(label:RegExp)=>void
  disabled:(name:string)=>boolean
  region:(name:string)=>string
  allow:(value:boolean)=>void
}

async function mount(check:(ui:Controls)=>Promise<void>|void,authorized=true) {
  const dom=new JSDOM('<!doctype html><body></body>',{url:'http://127.0.0.1:3010',pretendToBeVisual:true})
  const keys=['window','document','Node','HTMLElement','HTMLInputElement','MutationObserver','getComputedStyle'] as const
  const original=Object.getOwnPropertyDescriptors(globalThis)
  const requests:string[]=[]
  const network=mock.method(globalThis,'fetch',async (path:string,options:RequestInit)=>{
    requests.push(options.method+' '+path)
    if (path==='/api/admin/reconciliation') {
      return Response.json({actor:'staff-demo',statement:'Simulation',period:'January',rows:[],lines:[]})
    }
    assert.equal(new Headers(options.headers).get('x-yls-access-only'),'1')
    assert.equal(options.body,undefined)
    return new Response(null,{status:authorized?204:403})
  })
  try {
    for (const key of keys) Object.defineProperty(globalThis,key,{configurable:true,value:dom.window[key]})
    const {render,fireEvent}=await import('@testing-library/react/pure')
    const {ReconciliationDashboard}=await import('@/components/admin/reconciliation/dashboard')
    const view=render(createElement(ReconciliationDashboard))
    const click=(name:string)=>fireEvent.click(view.getByRole('button',{name}))
    const change=(label:string,value:string)=>fireEvent.change(view.getByLabelText(label),{target:{value}})
    try {
      await view.findByText('Batching')
      click('Batching')
      if (authorized) {
        await view.findByText('Smart Batch Planner')
        click('Smart Batch Planner')
      }
      await check({
        view,click,change,
        choosePlan:label=>change('Plan to review',(view.getByRole('option',{name:label}) as HTMLOptionElement).value),
        disabled:name=>(view.getByRole('button',{name}) as HTMLButtonElement).disabled,
        region:name=>view.getByRole('region',{name}).textContent!,
        allow:value=>{authorized=value},
      })
      assert(requests.every(request=>['GET /api/admin/reconciliation','GET /api/admin/reconciliation/postage'].includes(request)))
      assert.equal(dom.window.localStorage.length+dom.window.sessionStorage.length,0)
    } finally {view.unmount()}
  } finally {
    network.mock.restore()
    dom.window.close()
    for (const key of keys) {
      if (original[key]) Object.defineProperty(globalThis,key,original[key])
      else Reflect.deleteProperty(globalThis,key)
    }
  }
}

describe('Smart Batch Planner staff simulation',()=>{
  it('compares print and postal targets, holds an unsafe split and records one deferral',()=>mount(ui=>{
    const {view,choosePlan,change,click,disabled,region}=ui
    assert.match(region('Plan comparison'),/1,420 pieces.*\$887\.16/)
    assert.match(region('Proposed runs'),/Release cutoff · Jan 22, 2027.*2:00 PM EST/)
    view.getByText('Run contribution · $887.16').click()
    assert.match(region('Proposed runs'),/Revenue\$1775\.00.*Rounding adjustment\$0\.00.*Setup\$4\.00.*Extra templates\$14\.00/)
    assert.match(region('Proposed runs'),/Validation\$9\.00.*Processing\$6\.00.*Other variable costs\$0\.00/)
    choosePlan(/1,200 \/ 220$/)
    assert.match(region('Proposed runs'),/30 short of print target · Postal count met/)
    assert.match(region('Proposed runs'),/Print minimum included\$20\.30/)
    assert.match(region('Staff decision'),/-\$17\.30/)
    change('Decision reason','Verify the separate print minimum')
    assert(disabled('Select plan'))
    click('Defer review')
    assert(view.getByText('Review deferred.'))
    change('Decision reason','Repeat')
    assert(disabled('Defer review'))
    click('Recalculate')
    assert.match(region('Plan comparison'),/1,420 pieces.*\$887\.16/)
    assert.match(region('Local decisions'),/Local decisions \(1\).*Deferred.*Alternative.*1,200 \/ 220.*Verify the separate print minimum/)
    assert.equal((view.getByLabelText('Decision reason') as HTMLInputElement).value,'')
    choosePlan(/1,200 \/ 220$/)
    assert(view.getByText('Deferral recorded for this plan.'))
  }))

  it('counts pending pieces only after validation and blocks repeat assignment across views and revisions',()=>mount(ui=>{
    const {view,change,click,disabled,region}=ui
    change('Queue scenario','pending')
    assert.match(region('Queue totals'),/Final ready pieces1,670Forecast only85–95/)
    assert.match(region('Queue totals'),/Awaiting proof approval, payment, final validation/)
    assert(!region('Proposed runs').includes('SIM-95'))
    change('Queue scenario','validated')
    assert.match(region('Queue totals'),/1,770Validated1,765Final ready pieces1,765Forecast only0/)
    assert.match(region('Plan comparison'),/1,765 pieces.*\$1098\.72.*265 \/ 1,500 pieces.*\$1101\.72/)
    assert.match(region('Staff decision'),/Savings against current plan · \$3\.00/)
    change('Decision reason','   ')
    assert(disabled('Select plan'))
    change('Decision reason','Keep the small orders together')
    click('Select plan')
    assert(view.getByText('Selection recorded for staff review only.'))
    assert.match(region('Local decisions'),/Selected.*SIM-110.*SIM-60.*SIM-95.*Keep the small orders together/)
    click('Customer preview')
    assert(!/SIM-110|Keep the small orders together|contribution|\$1101|Local decisions/.test(view.container.textContent!))
    click('Smart Batch Planner')
    change('Queue scenario','pending')
    click('Recalculate')
    change('Decision reason','Test reuse')
    assert(disabled('Select plan'))
    assert.match(region('Staff decision'),/cannot be reassigned/)
    assert.match(region('Local decisions'),/Local decisions \(1\)/)
  }))

  it('shows only partial contribution when waiting and records a valid alternate without changing payment',()=>mount(ui=>{
    const {change,choosePlan,click,region}=ui
    change('Queue scenario','first')
    assert.match(region('Plan comparison'),/2,114 pieces.*\$1289\.68/)
    choosePlan(/ · 2,113$/)
    assert.match(region('Plan comparison'),/Queue contribution · Pending review.*Planned runs only · \$1301\.06.*1 waiting · 21 total days waiting/)
    assert.match(region('Proposed runs'),/Waiting for a compatible match · SIM-1/)
    assert.match(region('Staff decision'),/Savings against current plan · Pending review/)
    change('Decision reason','Review the small job separately')
    click('Select plan')
    assert.match(region('Local decisions'),/Selected.*SIM-2113/)
    assert(!/SIM-1\b/.test(region('Local decisions')))
  }))

  it('conceals the planner on denial and discards staff decisions on revocation',()=>mount(async ui=>{
    const {view,click,allow,change,region}=ui
    await view.findByText(/Staff access to batching could not be verified/)
    assert(!view.queryByText('Smart Batch Planner'))
    allow(true)
    click('Reload')
    await view.findByText('Smart Batch Planner')
    click('Smart Batch Planner')
    change('Decision reason','Fictional staff decision')
    click('Select plan')
    assert.match(region('Local decisions'),/Fictional staff decision/)
    allow(false)
    await view.findByText(/Staff access to batching could not be verified/)
    assert(!/Smart Batch Planner|Fictional staff decision|SIM-80|887\.16/.test(view.container.textContent!))
    allow(true)
    click('Reload')
    await view.findByText('Smart Batch Planner')
    click('Smart Batch Planner')
    assert.match(region('Local decisions'),/Local decisions \(0\)/)
  },false))
})
