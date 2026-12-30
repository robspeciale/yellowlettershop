import { strict as assert } from 'node:assert'
import { mock } from 'node:test'
import { JSDOM } from 'jsdom'
import { describe, it } from 'mocha'
import { createElement } from 'react'

type View = import('@testing-library/react').RenderResult
type Controls = {
  view:View
  click:(text:string)=>void
  change:(label:string,value:string)=>void
  choose:(name:RegExp)=>void
}

async function mount(check:(ui:Controls)=>void) {
  const dom=new JSDOM('<!doctype html><body></body>',{url:'http://127.0.0.1:3010',pretendToBeVisual:true})
  const keys=['window','document','Node','HTMLElement','HTMLInputElement','MutationObserver','getComputedStyle'] as const
  const original=Object.getOwnPropertyDescriptors(globalThis)
  const network=mock.method(globalThis,'fetch',async()=>{throw Error('Unexpected request in fictional preview')})
  try {
    for (const key of keys) Object.defineProperty(globalThis,key,{configurable:true,value:dom.window[key]})
    const {render,fireEvent}=await import('@testing-library/react/pure')
    const {BatchingReview}=await import('@/components/admin/reconciliation/batching')
    const view=render(createElement(BatchingReview))
    try {
      check({
        view,
        click:name=>fireEvent.click(view.getByRole('button',{name})),
        change:(label,value)=>fireEvent.change(view.getByLabelText(label),{target:{value}}),
        choose:name=>fireEvent.click(view.getByRole('radio',{name})),
      })
      assert.equal(network.mock.calls.length,0)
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

describe('Local YLS batch rehearsal',()=>{
  it('requires a choice, recalculates once for mixed exclusions and clears invalid or stale quotes',()=>mount(({view,choose,change})=>{
    const checkout=()=>view.getByRole('region',{name:'Checkout preview'}).textContent
    assert.match(checkout()!,/Select service/)
    choose(/Economy/)
    assert.match(checkout()!,/\$0\.00.*Economy/)
    assert.match(checkout()!,/business day 7.*check in.*weekly.*indefinitely without a reply.*no guaranteed mailing date/)
    assert.match(view.getByRole('region',{name:'Customer order status'}).textContent!,/indefinitely without a reply.*2027-01-05/)
    assert(view.getByText('Waiting for a match'))
    change('Postage method','forever')
    change('YLS Mail Tracking','isolated')
    assert.equal(view.queryByRole('radio'),null)
    assert.match(checkout()!,/\$50\.00.*Individual processing/)
    assert(!checkout()?.includes('$100'))
    change('Pieces','250')
    assert.match(checkout()!,/\$0\.00.*Individual processing/)
    change('Pieces','249')
    assert.match(checkout()!,/\$50\.00/)
    change('Mail class','standard')
    assert.match(view.getByRole('alert').textContent!,/Forever stamps require First Class/)
    assert(!view.queryByRole('region',{name:'Customer order status'}))
    change('Pieces','')
    assert.match(view.getByRole('alert').textContent!,/whole number/)
    assert(!checkout()?.includes('$50'))
  }))

  it('keeps other orders and staff costs out of the simulated customer status and tracking',()=>mount(({view,change,choose,click})=>{
    change('YLS Mail Tracking','shared')
    choose(/Economy/)
    click('Staff planning')
    change('Companion order','different')
    assert(view.getByText(/Waiting for a compatible print run/))
    change('Companion order','small')
    assert(view.getByText(/270 pieces · 2 orders/))
    assert(view.getByText(/Rob, review the projected loss/))
    change('Order status example','printing')
    click('Customer preview')
    assert(view.getByText('Printing'))
    assert(!view.queryByText(/TRACK-/))
    click('Staff planning')
    change('Order status example','mailed')
    click('Customer preview')
    const status=view.getByRole('region',{name:'Customer order status'}).textContent!
    assert.match(status,/SIM-A.*150 pieces.*Mailed.*TRACK-SIM-A/)
    assert(!/SIM-B|270 pieces|SIM-Z|Margin|Batch savings/.test(view.container.textContent!))
    change('Product','4x6')
    assert(!view.queryByText(/TRACK-/))
    assert(!view.queryByRole('region',{name:'Customer order status'}))
  }))

  it('projects a cutoff across the holiday and holds a missed deadline, even after a match',()=>mount(({view,choose,change,click})=>{
    choose(/Priority/)
    assert(view.getByText('2026-12-29'))
    click('Staff planning')
    assert(view.getByText(/Latest safe release/))
    change('Companion order','large')
    assert(view.getByText(/650 pieces · 2 orders/))
    change('Review time','2026-12-28T18:30:00Z')
    assert(view.getByText(/Rob, check all holds now/))
    change('Review time','2026-12-28T19:01:00Z')
    assert(view.getByText(/Rob, the release cutoff passed/))
    assert((view.getByLabelText('Order status example') as HTMLSelectElement).disabled)
    click('Customer preview')
    assert(view.getByText('On hold'))
    assert(!view.queryByText(/Rob,/))
  }))

  it('raises one unmatched Economy review without a charge, release or promised date',()=>mount(({view,choose,change,click})=>{
    choose(/Economy/)
    click('Staff planning')
    assert(view.getByText(/Economy staff review · 2027-01-04/))
    assert(!view.queryByText(/Rob, review this unmatched Economy order/))
    change('Review time','2026-12-30T16:00:00Z')
    click('Customer preview')
    assert(view.getByText(/still looking for a compatible batch/))
    click('Staff planning')
    change('Review time','2026-12-31T20:00:00Z')
    assert(view.getByText(/Customer notification ready/))
    assert(view.getByText('Local notification history (1)'))
    assert(view.getByText('Customer update · Dec 30, 2026'))
    assert(!view.queryByText(/Rob, review this unmatched Economy order/))
    change('Review time','2027-01-04T16:00:00Z')
    assert.equal(view.getAllByText(/Rob, review this unmatched Economy order/).length,1)
    assert(view.getByText('Local notification history (2)'))
    assert(view.getByText('Staff alert · Jan 4, 2027'))
    assert(!view.queryByText(/Latest safe release/))
    click('Customer preview')
    assert(view.getByText('Waiting for a match'))
    assert(!view.queryByText(/Illustrative mail-by date/))
    assert.match(view.getByRole('region',{name:'Checkout preview'}).textContent!,/\$0\.00/)
    click('Staff planning')
    change('Companion order','large')
    assert(!view.queryByText(/Rob, review this unmatched Economy order/))
    assert(!view.queryByText(/Economy staff review/))
  }))

  function checkIn({choose,click,change,view}:Controls) {
    choose(/Economy/)
    click('Staff planning')
    change('Review time','2027-01-05T16:00:00Z')
    assert(view.getByText('Economy check-in'))
    assert(view.getByText('Local notification history (1)'))
    assert(view.getByText('Customer check-in · Jan 5, 2027'))
    assert(view.getByText(/SIM-A · waiting/))
    click('Customer preview')
    const text=view.getByRole('region',{name:'Customer order status'}).textContent!
    assert.match(text,/Waiting for a match.*indefinitely without a reply.*Next reminder if still waiting · Jan 12, 2027/)
    assert.match(text,/Notification preview.*Economy check-in.*indefinitely.*don’t reply.*Continue waiting at no charge.*\$50.00 for Priority.*cancel for a full refund of \$187.50/)
    assert(view.getByRole('button',{name:'Choose Priority for $50.00 · Mail by 2027-01-07'}))
    assert(!/SIM-B|profit|Rob,|SIM-ADMIN|650 pieces/.test(text))
  }

  it('keeps matching without a reply and ends reminders on a late match',()=>mount(ui=>{
    checkIn(ui)
    const {view,click,change}=ui
    click('Staff planning')
    change('Review time','2027-01-07T20:00:00Z')
    assert(view.getByText('Local notification history (1)'))
    change('Companion order','different')
    change('Review time','2027-01-12T16:00:00Z')
    assert(view.getByText('Weekly reminder · Jan 12, 2027'))
    assert(view.getByText('Local notification history (2)'))
    change('Review time','2027-01-13T16:00:00Z')
    assert(view.getByText('Local notification history (2)'))
    click('Customer preview')
    assert(view.getByText(/Weekly Economy reminder.*indefinitely/))
    assert(view.getByRole('button',{name:'Choose Priority for $50.00 · Mail by 2027-01-15'}))
    assert(view.getByRole('button',{name:'Continue waiting at no charge'}))
    assert(view.getByRole('button',{name:'Cancel for a full refund of $187.50'}))
    assert(!/SIM-B|profit|Rob,|recorded|On hold|Cancelled|payment pending/.test(view.container.textContent!))
    click('Staff planning')
    change('Companion order','large')
    assert(view.getByText(/650 pieces · 2 orders/))
    assert((view.getByLabelText('Companion order') as HTMLSelectElement).disabled)
    change('Review time','2027-02-02T16:00:00Z')
    assert(view.getByText('Economy reminders stopped.'))
    assert(view.getByText('Local notification history (2)'))
    assert(!view.queryByText(/Next reminder|Customer notification ready/))
    click('Customer preview')
    assert(view.getByText('Scheduled'))
    assert(!view.queryByRole('button',{name:/Continue waiting|Choose Priority|Cancel for/}))
    assert(!view.queryByText(/Notification preview/))
    assert.match(view.getByRole('region',{name:'Checkout preview'}).textContent!,/\$0\.00/)
  }))

  it('keeps the original check-in, options and weekly schedule after an explicit continue',()=>mount(ui=>{
    checkIn(ui)
    const {view,click,change}=ui
    click('Continue waiting at no charge')
    assert(view.getByText('Waiting for a match'))
    assert(view.getByText(/You chose to keep waiting/))
    assert((view.getByRole('button',{name:'Continue waiting at no charge'}) as HTMLButtonElement).disabled)
    assert(view.getByText(/Next reminder if still waiting · Jan 12, 2027/))
    click('Staff planning')
    change('Review time','2027-01-12T16:00:00Z')
    change('Review time','2027-01-19T16:00:00Z')
    assert(view.getByText('Local notification history (3)'))
    assert(view.getByText(/First check-in · 2027-01-05/))
    change('Review time','2027-02-02T16:00:00Z')
    assert(view.getByText('Local notification history (4)'))
    assert(view.getByText('Weekly reminder · Feb 2, 2027'))
    assert(!view.queryByText(/Weekly reminder · Jan 26/))
    click('Customer preview')
    assert(view.getByText(/You chose to keep waiting/))
    assert(view.getByRole('button',{name:/Choose Priority for \$50.00/}))
    click('Cancel for a full refund of $187.50')
    click('Staff planning')
    change('Review time','2027-02-15T16:00:00Z')
    assert(view.getByText('Economy reminders stopped.'))
    assert(view.getByText('Local notification history (4)'))
    assert(view.getByText('Simulated full refund · $187.50'))
    click('Reset example')
    assert(!view.queryByText(/Local notification history|Simulated full refund/))
  }))

  it('quotes a new date before Priority consent and requires one separate confirmation',()=>mount(ui=>{
    checkIn(ui)
    const {view,click,change}=ui
    click('Choose Priority for $50.00 · Mail by 2027-01-07')
    assert(view.getByText('Priority payment pending'))
    click('Simulate payment of $50.00')
    assert(view.getByText(/One \$50.00 fee confirmed. Mail by 2027-01-07/))
    assert(!view.queryByRole('button',{name:/Simulate payment|Choose Priority|Cancel for/}))
    click('Staff planning')
    change('Companion order','large')
    change('Review time','2027-01-12T16:00:00Z')
    assert(view.getByText('Economy reminders stopped.'))
    assert(view.getByText('Local notification history (1)'))
    assert(!view.queryByText(/650 pieces/))
    assert(!view.queryByRole('button',{name:/Waive/}))
  }))

  it('holds clock reversals and preserves a later match after the customer chooses to wait',()=>mount(ui=>{
    checkIn(ui)
    const {view,click,change}=ui
    click('Continue waiting at no charge')
    click('Staff planning')
    change('Review time','2027-01-12T16:00:00Z')
    change('Review time','2027-01-05T16:00:00Z')
    assert(view.getByText(/Reset this rehearsal before returning to an earlier date/))
    assert(!view.queryByText(/Customer notification ready/))
    change('Review time','2027-01-12T16:00:00Z')
    assert(view.getByText('Local notification history (2)'))
    change('Companion order','small')
    assert(view.getByText(/270 pieces · 2 orders/))
    change('Review time','2027-01-19T16:00:00Z')
    assert(view.getByText('Local notification history (2)'))
    click('Customer preview')
    assert(view.getByText('Scheduled'))
    assert(!view.queryByText(/Notification preview|You chose to keep waiting/))
  }))

  it('cancels once for the full fictional amount, with no extra fee or match',()=>mount(ui=>{
    checkIn(ui)
    const {view,click,change}=ui
    click('Cancel for a full refund of $187.50')
    assert(view.getByText('Cancelled'))
    assert(view.getByText('Simulated full refund · $187.50'))
    assert(!view.queryByRole('button',{name:/Cancel for|Priority|Continue waiting/}))
    click('Staff planning')
    change('Companion order','large')
    assert(!view.queryByText(/650 pieces/))
    assert(!view.queryByRole('button',{name:/Waive/}))
  }))

  it('records a profitable waiver privately and prevents a later batch or a losing waiver',()=>mount(({view,choose,click,change})=>{
    choose(/Economy/)
    click('Staff planning')
    assert(view.getByText('$17.50'))
    click('Waive $50.00 and schedule individually')
    assert(view.getByText(/Waived \$50.00 · SIM-ADMIN.*Estimated profit \$17.50/))
    change('Companion order','large')
    assert(!view.queryByText(/650 pieces/))
    click('Customer preview')
    assert(view.getByText('Scheduled for individual processing'))
    assert(!/SIM-ADMIN|17\.50|profit/.test(view.container.textContent!))
    change('Pieces','50')
    choose(/Economy/)
    click('Staff planning')
    assert.equal((view.getByLabelText('Companion order') as HTMLSelectElement).value,'none')
    assert(view.getByText(/Waiver unavailable/))
    assert(!view.queryByRole('button',{name:/Waive/}))
  }))

  it('validates local settings, resets the service choice and never persists a changed policy',async()=>{
    await mount(({view,choose,change,click})=>{
      choose(/Priority/)
      click('Staff planning')
      change('Small-order fee in dollars','14.035')
      click('Apply to simulation')
      assert(view.getByText(/Check the whole-piece limits/))
      change('Small-order fee in dollars','24.95')
      change('First Economy check-in on business day','0')
      click('Apply to simulation')
      assert(view.getByText(/Check the whole-piece limits/))
      change('First Economy check-in on business day','4')
      change('Small-order threshold','300')
      click('Apply to simulation')
      assert(view.getByText(/Simulation updated/))
      click('Customer preview')
      assert(view.getByText('Select service'))
      change('Pieces','299')
      choose(/Economy/)
      assert.match(view.getByRole('region',{name:'Checkout preview'}).textContent!,/business day 4.*weekly/)
      assert.match(view.getByRole('region',{name:'Customer order status'}).textContent!,/2026-12-30/)
      choose(/Priority/)
      assert.match(view.getByRole('region',{name:'Checkout preview'}).textContent!,/\$24\.95/)
      click('Staff planning')
      click('Reset rules')
      click('Customer preview')
      assert.equal(view.queryByRole('radio'),null)
    })
    await mount(({view})=>assert(view.getByRole('radio',{name:/Priority.*\$50\.00/})))
  })
})
