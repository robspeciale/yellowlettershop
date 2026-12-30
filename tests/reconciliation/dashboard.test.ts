import { strict as assert } from 'node:assert'
import { mock } from 'node:test'
import { JSDOM } from 'jsdom'
import { describe, it } from 'mocha'
import { createElement } from 'react'
import { join } from 'node:path'
import { tmpdir } from 'node:os'
import { randomBytes } from 'node:crypto'
import { review } from '@/lib/reconciliation/service'
import { readCreditTimeline } from '@/lib/reconciliation/credit-timeline-source'
import { readRedstoneTimeline } from '@/lib/reconciliation/redstone-timeline-source'
import { readBatchTimeline } from '@/lib/reconciliation/batch-timeline-source'
import { endPrivateReview, reviewEnded } from '@/lib/reconciliation/access-signal'
import { readPostageBatch } from '@/lib/reconciliation/postage-source'
import type { ReviewCommand } from '@/lib/reconciliation/contract'

type View = import('@testing-library/react').RenderResult
async function mount(run:(view:View,click:(name:string|RegExp)=>void,commands:ReviewCommand[],
  reply:(response:Response|Promise<Response>)=>void)=>Promise<void>,withChannel=false) {
  const root = join(tmpdir(),'yls-review-'+randomBytes(12).toString('hex'))
  const dom = new JSDOM('<!doctype html><body></body>',{url:'http://127.0.0.1:3010',pretendToBeVisual:true})
  if (withChannel) Object.defineProperty(dom.window,'BroadcastChannel',{value:BroadcastChannel})
  const keys = ['window','document','Node','HTMLElement','HTMLInputElement','MutationObserver','getComputedStyle'] as const
  const original = Object.getOwnPropertyDescriptors(globalThis)
  const env = process.env
  process.env = {...env,NODE_ENV:'test'}
  const commands:ReviewCommand[] = []
  const replies:(Response|Promise<Response>)[] = []
  const paths:string[] = []
  const fetchMock = mock.method(globalThis,'fetch',async (path:string,options:RequestInit)=>{
    paths.push(path)
    const batch=path==='/api/admin/reconciliation/batch-recovery'
    if (batch || path==='/api/admin/reconciliation/credit-recovery' || path==='/api/admin/reconciliation/postage') {
      assert.equal(options.method,'GET')
      assert.equal(options.cache,'no-store')
      assert.equal(options.mode,'same-origin')
      assert.equal(options.body,undefined)
      if (new Headers(options.headers).get('x-yls-access-only')==='1') {
        return replies.shift() ?? new Response(null,{status:204})
      }
      const redstone=new Headers(options.headers).get('x-yls-credit-supplier')==='redstone'
      return replies.shift() ?? Response.json(path.endsWith('/postage') ? readPostageBatch() :
        {timeline:batch?readBatchTimeline():redstone?readRedstoneTimeline():readCreditTimeline()})
    }
    const command = options.method==='POST'?JSON.parse(String(options.body)):undefined
    if (command) commands.push(command)
    return replies.shift() ?? Response.json(review('staff-demo',command,root))
  })
  try {
    for (const key of keys) Object.defineProperty(globalThis,key,{configurable:true,value:dom.window[key]})
    const { render,fireEvent } = await import('@testing-library/react/pure')
    const { ReconciliationDashboard } = await import('@/components/admin/reconciliation/dashboard')
    const view = render(createElement(ReconciliationDashboard))
    const click = (name:string|RegExp)=>fireEvent.click(view.getByRole('button',{name}))
    try {
      assert(view.getByText('Loading local statement…'))
      await view.findByText('Accept statement cost')
      await run(view,click,commands,response=>replies.push(response))
      assert(paths.every(path=>['/api/admin/reconciliation','/api/admin/reconciliation/credit-recovery',
        '/api/admin/reconciliation/postage','/api/admin/reconciliation/batch-recovery'].includes(path)))
      assert(!view.queryByRole('button',{name:/charge customer|refund|resubmit|retry upload/i}))
    } finally {view.unmount()}
  } finally {
    process.env = env
    fetchMock.mock.restore()
    dom.window.close()
    for (const key of keys) {
      if (original[key]) Object.defineProperty(globalThis,key,original[key])
      else Reflect.deleteProperty(globalThis,key)
    }
  }
}

describe('Reconciliation staff controls',()=>{
  it('hides the batching exercise until staff access is verified and removes it on revocation',async()=>{
    await mount(async(view,click,commands,reply)=>{
      reply(new Response(null,{status:403}))
      click('Batching')
      await view.findByText(/Staff access to batching could not be verified/)
      assert(!view.queryByText('Staff planning'))
      click('Reload')
      await view.findByText('Staff planning')
      reply(new Response(null,{status:401}))
      await view.findByText(/Staff access to batching could not be verified/)
      assert(!view.queryByText('Staff planning'))
      assert.deepEqual(commands,[])
    })
  })

  it('reconciles local postage, filters exceptions and clears a rejected import without sending files',async()=>{
    await mount(async(view,click,commands)=>{
      const {fireEvent}=await import('@testing-library/react/pure')
      click('Postage')
      await view.findByText('$794.12')
      assert(view.getByText('+$1.25'))
      assert(view.getByText(/1 exact repeat ignored/))
      assert(view.getByText(/Obtain the USPS acceptance/))
      assert(view.getByText(/Order or revision mismatch/))
      fireEvent.click(view.getByLabelText('Open jobs only'))
      assert(!view.queryByText(/SIM-J101/))
      assert(view.getByText(/SIM-J103/))
      const select = (contents:unknown)=>{
        const file={name:'sample.json',size:4000,arrayBuffer:async()=>new TextEncoder().encode(JSON.stringify(contents)).buffer}
        fireEvent.change(view.getByLabelText('Import fictional postage files'),{target:{files:[file]}})
      }
      window.dispatchEvent(new window.Event('focus'))
      select(readPostageBatch().documents.filter(d=>d.job==='SIM-J101'))
      await view.findByText(/Local import/)
      assert(view.getAllByText('$518.60').length)
      assert(!view.queryByText('$794.12'))
      select([{untrusted:'private fault'}])
      await view.findByRole('alert')
      assert(!view.queryByText(/private fault|SIM-J101/))
      click('Restore sample')
      await view.findByText('$794.12')
      assert.deepEqual(commands,[])
    })
  })

  it('discards postage on hide, denies revoked access and never renders a late batch',async()=>{
    await mount(async(view,click,commands,reply)=>{
      click('Postage')
      await view.findByText('$794.12')
      window.dispatchEvent(new window.Event('pagehide'))
      assert(!view.queryByText(/SIM-J101/))
      let finish!:(value:Response)=>void
      reply(new Promise<Response>(resolve=>{finish=resolve}))
      window.dispatchEvent(new window.Event('focus'))
      reply(new Response(null,{status:403}))
      window.dispatchEvent(new window.Event('focus'))
      await view.findByText('This account cannot view postage.')
      finish(Response.json(readPostageBatch()))
      await new Promise(resolve=>setTimeout(resolve,5))
      assert(!view.queryByText('$794.12'))
      click('Reload')
      await view.findByText('$794.12')
      reply(new Response(null,{status:403}))
      await view.findByText('This account cannot view postage.')
      assert(!view.queryByText(/SIM-J101/))
      assert.deepEqual(commands,[])
    })
  })

  it('keeps postage hidden on failed recheck, malformed batch and empty selection',async()=>{
    await mount(async(view,click,commands,reply)=>{
      reply(Response.json(readPostageBatch()))
      reply(new Response(null,{status:401}))
      click('Postage')
      await view.findByText('This account cannot view postage.')
      assert(!view.queryByText('$794.12'))
      reply(Response.json({...readPostageBatch(),extra:'hidden'}))
      click('Reload')
      await view.findByText(/Postage could not be verified/)
      reply(Response.json({orders:[],documents:[]}))
      click('Reload')
      await view.findByText('No approved mailings available.')
      assert.deepEqual(commands,[])
    })
  })

  it('keeps recovery separate from statement actions and performs only read requests',async()=>{
    await mount(async(view,click,commands)=>{
      click('Credit recovery')
      assert(view.getByText('Loading credit history…'))
      await view.findByText('Existing credit confirmed')
      assert.equal(view.getAllByRole('listitem').length,6)
      assert(view.getByText('Review complete'))
      assert(view.getByText('Job T2 remains on hold'))
      assert(view.getByText('SIM-CN-001'))
      assert(view.getByText('SIM-003'))
      assert(view.getByText('Reviewer 1 approved'))
      assert(view.getByText('Reviewer 2 approved'))
      assert(view.getByText('SIM-EVIDENCE-002 supersedes SIM-EVIDENCE-001.'))
      assert.deepEqual(view.getAllByRole('button').map(b=>b.textContent),['Reload','Review queue','Statement','Credit recovery','Redstone credit','Postage','Batching','Batch recovery'])
      click('Reload')
      assert(!view.queryByText('SIM-CN-001'))
      await view.findByText('Existing credit confirmed')
      click('Statement')
      await view.findByText('Supplier statement')
      assert(!view.queryByText('SIM-CN-001'))
      click('Review queue')
      await view.findByText('Accept statement cost')
      assert.deepEqual(commands,[])
    })
  })

  it('shows a read-only batch recovery timeline and never treats an approval as confirmation',async()=>{
    await mount(async(view,click,commands,reply)=>{
      const data=readBatchTimeline()
      assert(data)
      reply(Response.json({timeline:{...data,events:data.events.slice(0,6)}}))
      click('Batch recovery')
      assert(view.getByText('Loading batch history…'))
      await view.findByText('Reviewer 2 used a new approval')
      assert(view.getByText('On hold') && !view.queryByText('Original reservation confirmed'))
      click('Reload')
      await view.findByText('Original reservation confirmed')
      assert(view.getByText('SIM-BATCH-01') && view.getByText('1,420 pieces'))
      assert(view.getByText('Review complete') && view.getByText('Read only'))
      assert.equal(view.getAllByRole('listitem').length,7)
      assert.equal(view.container.querySelectorAll('[data-batch-history] :is(button,a,input,select,form)').length,0)
      assert(!view.queryByText(/AccuZIP|SIM-C18|SIM-CN-|SIM-BATCH-REVIEWER/))
      click('Redstone credit')
      await view.findByText('SIM-C18')
      assert(!view.queryByText('SIM-BATCH-01'))
      assert.deepEqual(commands,[])
    })
  })

  it('conceals batch recovery synchronously on logout and ignores late permission responses',async()=>{
    await mount(async(view,click,commands,reply)=>{
      click('Batch recovery')
      await view.findByText('Original reservation confirmed')
      let finish!:(response:Response)=>void
      reply(new Promise<Response>(ok=>{finish=ok}))
      await new Promise(ok=>setTimeout(ok,250))
      endPrivateReview()
      assert(!view.queryByText(/SIM-BATCH-|SIM-CHECK-|1,420 pieces/) && !view.queryByRole('list'))
      assert(view.getByText('Staff review ended. Sign in again to continue.'))
      assert(!view.queryByRole('button'))
      finish(new Response(null,{status:204}))
      window.dispatchEvent(new window.Event('focus'))
      await new Promise(ok=>setTimeout(ok,25))
      assert(!view.queryByRole('list'))
      assert.deepEqual(commands,[])
    })
  })

  it('hides batch history on cross-tab logout even while access checks would succeed',async()=>{
    await mount(async(view,click)=>{
      click('Batch recovery')
      await view.findByText('SIM-BATCH-01')
      const peer=new BroadcastChannel(reviewEnded)
      try {
        peer.postMessage('conceal')
        await view.findByText('Staff review ended. Sign in again to continue.')
        assert(!view.queryByRole('button') && !view.queryByText(/SIM-BATCH-|SIM-CHECK-/))
      } finally {peer.close()}
    },true)
  })

  it('clears idle batch details on revocation, stalled access and page hide',async()=>{
    await mount(async(view,click,commands,reply)=>{
      click('Batch recovery')
      await view.findByText('SIM-BATCH-01')
      reply(new Response(null,{status:403}))
      await view.findByText('This account cannot view batch history.',{},{timeout:2000})
      assert(!view.queryByRole('list') && !view.queryByText(/SIM-BATCH-|SIM-CHECK-/))
      click('Reload')
      await view.findByText('SIM-BATCH-01')
      reply(new Promise<Response>(()=>{}))
      await view.findByText(/Batch history could not be verified/,{},{timeout:3000})
      assert(!view.queryByRole('list'))
      click('Reload')
      await view.findByText('SIM-BATCH-01')
      window.dispatchEvent(new window.PageTransitionEvent('pagehide',{persisted:true}))
      assert(!view.queryByRole('list'))
      reply(new Response(null,{status:401}))
      window.dispatchEvent(new window.PageTransitionEvent('pageshow',{persisted:true}))
      await view.findByText('This account cannot view batch history.')
      assert(!view.queryByRole('list') && !view.queryByText('SIM-BATCH-01'))
      assert.deepEqual(commands,[])
    })
  })

  it('keeps empty, malformed and no-longer-authorized batch responses out of the view',async()=>{
    await mount(async(view,click,commands,reply)=>{
      reply(Response.json({timeline:readRedstoneTimeline()}))
      click('Batch recovery')
      await view.findByText(/Batch history could not be verified/)
      reply(Response.json({timeline:null}))
      click('Reload')
      await view.findByText('No batch recovery history is available.')
      reply(Response.json({timeline:readBatchTimeline()}))
      reply(new Response(null,{status:403}))
      click('Reload')
      await view.findByText('This account cannot view batch history.')
      assert(!view.queryByText(/SIM-BATCH-|SIM-CHECK-|1,420 pieces/))
      assert.deepEqual(commands,[])
    })
  })

  it('shows only the Redstone recovery facts, with no controls to change the credit',async()=>{
    await mount(async(view,click,commands)=>{
      click('Redstone credit')
      await view.findByText('SIM-C18')
      assert(view.getByText('$6.08') && view.getByText('$0.00'))
      assert(view.getByText('SIM-I701') && view.getByText('SIM-R701'))
      assert(!view.queryByText(/T2 remains|SIM-CN-|AccuZIP/))
      assert(view.getByText('SIM-EVIDENCE-102 supersedes SIM-EVIDENCE-101.'))
      assert.equal(view.getAllByRole('listitem').length,6)
      assert.equal(view.container.querySelectorAll('[data-credit-supplier="redstone"] :is(button,a,input,select,form)').length,0)
      click('Credit recovery')
      await view.findByText('SIM-CN-001')
      assert(!view.queryByText('SIM-C18'))
      assert.deepEqual(commands,[])
    })
  })

  it('removes Redstone records synchronously on sign-out and rejects late access responses',async()=>{
    await mount(async(view,click,commands,reply)=>{
      click('Redstone credit')
      await view.findByText('SIM-C18')
      let finish!:(response:Response)=>void
      reply(new Promise<Response>(ok=>{finish=ok}))
      await new Promise(ok=>setTimeout(ok,250))
      endPrivateReview()
      assert(!view.queryByText('SIM-C18') && !view.queryByRole('list'))
      assert(view.getByText('Staff review ended. Sign in again to continue.'))
      assert(!view.queryByRole('button',{name:'Reload'}))
      assert(!view.queryByRole('button',{name:'Review queue'}))
      finish(new Response(null,{status:204}))
      window.dispatchEvent(new window.Event('focus'))
      await new Promise(ok=>setTimeout(ok,25))
      assert(!view.queryByText(/SIM-I701|SIM-R701|SIM-EVIDENCE/))
      assert.deepEqual(commands,[])
    })
  })

  it('closes the whole dashboard on a sign-out message even while the server still allows reads',async()=>{
    await mount(async(view,click,commands)=>{
      click('Redstone credit')
      await view.findByText('SIM-C18')
      const peer=new BroadcastChannel(reviewEnded)
      try {
        peer.postMessage('conceal')
        await view.findByText('Staff review ended. Sign in again to continue.')
        assert(!view.queryByRole('button') && !view.queryByText(/SIM-|\$6\.08/))
        window.dispatchEvent(new window.Event('focus'))
        assert(!view.queryByRole('list'))
        assert.deepEqual(commands,[])
      } finally {peer.close()}
    },true)
  })

  it('removes an idle Redstone timeline on server denial and a restored page requires a fresh check',async()=>{
    await mount(async(view,click,commands,reply)=>{
      click('Redstone credit')
      await view.findByText('SIM-C18')
      reply(new Response(null,{status:403}))
      await view.findByText('This account cannot view credit history.',{},{timeout:2000})
      assert(!view.queryByText(/SIM-C18|SIM-I701|SIM-R701|SIM-EVIDENCE/))
      click('Reload')
      await view.findByText('SIM-C18')
      window.dispatchEvent(new window.PageTransitionEvent('pagehide',{persisted:true}))
      assert(!view.queryByRole('list'))
      reply(new Response(null,{status:401}))
      window.dispatchEvent(new window.PageTransitionEvent('pageshow',{persisted:true}))
      await view.findByText('This account cannot view credit history.')
      assert(!view.queryByText(/SIM-C18|SIM-I701|SIM-R701|SIM-EVIDENCE/))
      assert.deepEqual(commands,[])
    })
  })

  it('withholds incomplete, empty, mismatched or unverified Redstone history',async()=>{
    await mount(async(view,click,commands,reply)=>{
      reply(Response.json({timeline:readCreditTimeline()}))
      click('Redstone credit')
      await view.findByText(/could not be verified/)
      reply(Response.json({timeline:null}))
      click('Reload')
      await view.findByText('No credit recovery history is available.')
      reply(Response.json({timeline:readRedstoneTimeline()}))
      reply(new Response(null,{status:403}))
      click('Reload')
      await view.findByText('This account cannot view credit history.')
      assert(!view.queryByText(/SIM-C18|SIM-CN-|SIM-EVIDENCE/))
      assert.deepEqual(commands,[])
    })
  })

  it('clears credit history on denial, missing or inconsistent records and lost access',async()=>{
    await mount(async(view,click,commands,reply)=>{
      const data = readCreditTimeline()
      assert(data)
      reply(Response.json({timeline:{...data,events:data.events.slice(0,3)}}))
      click('Credit recovery')
      await view.findByText('Independent review required')
      assert(!view.queryByText('Reviewer 2 approved'))
      reply(Response.json({timeline:{...data,events:[data.events[0],data.events[5]]}}))
      click('Reload')
      await view.findByRole('alert')
      assert(!view.queryByText('SIM-CN-001'))
      reply(Response.json({timeline:null}))
      click('Reload')
      await view.findByText('No credit recovery history is available.')
      click('Reload')
      await view.findByText('Review complete')
      reply(new Response(null,{status:403}))
      click('Reload')
      await view.findByText('This account cannot view credit history.')
      assert(!view.queryByText('SIM-CN-001'))
      assert(!view.queryByRole('list'))
      assert.deepEqual(commands,[])
    })
  })

  it('discards sensitive details when hidden and rechecks permission on return',async()=>{
    await mount(async(view,click,commands,reply)=>{
      click('Credit recovery')
      await view.findByText('Review complete')
      Object.defineProperty(document,'hidden',{value:true,configurable:true})
      document.dispatchEvent(new window.Event('visibilitychange'))
      assert(!view.queryByText('SIM-CN-001'),'Background tabs must discard credit details immediately')
      await view.findByText('Loading credit history…')
      assert(!view.queryByText('SIM-CN-001'))
      reply(new Response(null,{status:401}))
      Object.defineProperty(document,'hidden',{value:false,configurable:true})
      document.dispatchEvent(new window.Event('visibilitychange'))
      await view.findByRole('alert')
      assert(!view.queryByText('SIM-CN-001'))
      assert.deepEqual(commands,[])
    })
  })

  it('clears history before freezing and rechecks a restored page after sign-out',async()=>{
    await mount(async(view,click,commands,reply)=>{
      click('Credit recovery')
      await view.findByText('Review complete')
      window.dispatchEvent(new window.PageTransitionEvent('pagehide',{persisted:true}))
      assert(!view.queryByText('SIM-CN-001'),'A frozen document must not retain the last credit')
      assert.equal(view.queryAllByRole('listitem').length,0)
      reply(new Response(null,{status:401}))
      window.dispatchEvent(new window.PageTransitionEvent('pageshow',{persisted:true}))
      assert(!view.queryByText('SIM-CN-001'))
      assert(!view.queryByText(/SIM-EVIDENCE-/))
      await view.findByText('This account cannot view credit history.')
      assert(!view.queryByRole('list'))
      assert.deepEqual(commands,[])
    })
  })

  it('ignores a pre-sign-out read arriving after a restored page was denied',async()=>{
    await mount(async(view,click,commands,reply)=>{
      let finish!:(response:Response)=>void
      reply(new Promise<Response>(resolve=>{finish=resolve}))
      click('Credit recovery')
      window.dispatchEvent(new window.PageTransitionEvent('pagehide',{persisted:true}))
      reply(new Response(null,{status:401}))
      window.dispatchEvent(new window.PageTransitionEvent('pageshow',{persisted:true}))
      await view.findByText('This account cannot view credit history.')
      finish(Response.json({timeline:readCreditTimeline()}))
      await new Promise(resolve=>setTimeout(resolve,15))
      assert(view.getByText('This account cannot view credit history.'))
      assert(!view.queryByRole('list'))
      assert.deepEqual(commands,[])
    })
  })

  it('withholds a delayed history response until access is checked again',async()=>{
    await mount(async(view,click,commands,reply)=>{
      let release!:(response:Response)=>void
      let decide!:(response:Response)=>void
      reply(new Promise<Response>(resolve=>{release=resolve}))
      reply(new Promise<Response>(resolve=>{decide=resolve}))
      click('Credit recovery')
      release(Response.json({timeline:readCreditTimeline()}))
      await new Promise(resolve=>setTimeout(resolve,25))
      assert(!view.queryByText('SIM-CN-001'))
      assert(view.getByText('Loading credit history…'))
      decide(new Response(null,{status:403}))
      await view.findByText('This account cannot view credit history.')
      assert(!view.queryByRole('list'))
      assert.deepEqual(commands,[])
    })
  })

  it('removes an open timeline on idle role loss without writing or requiring focus',async()=>{
    await mount(async(view,click,commands,reply)=>{
      click('Credit recovery')
      await view.findByText('Review complete')
      reply(new Response(null,{status:403}))
      await view.findByText('This account cannot view credit history.',{},{timeout:2200})
      assert(!view.queryByText('SIM-CN-001'))
      assert.equal(view.queryAllByRole('listitem').length,0)
      assert.deepEqual(commands,[])
    })
  })

  it('fails closed on a failed permission check or a delayed success and discards stale replies',async()=>{
    await mount(async(view,click,commands,reply)=>{
      click('Credit recovery')
      await view.findByText('Review complete')
      reply(new Response(null,{status:503}))
      await view.findByText('Credit history could not be verified. Reload to try again.',{},{timeout:2200})
      assert(!view.queryByText('SIM-CN-001'))
      click('Reload')
      await view.findByText('Review complete')
      let finish!:(response:Response)=>void
      reply(new Promise<Response>(resolve=>{finish=resolve}))
      await view.findByRole('alert',{},{timeout:3000})
      assert(!view.queryByText('SIM-CN-001'))
      finish(new Response(null,{status:204}))
      await new Promise(resolve=>setTimeout(resolve,10))
      assert(!view.queryByText('SIM-CN-001'))
      assert.deepEqual(commands,[])
    })
  })

  it('rechecks access on window focus even if the tab never became hidden',async()=>{
    await mount(async(view,click,commands,reply)=>{
      click('Credit recovery')
      await view.findByText('Review complete')
      reply(new Response(null,{status:403}))
      window.dispatchEvent(new window.Event('focus'))
      await view.findByText('This account cannot view credit history.')
      assert(!view.queryByText('SIM-CN-001'))
      assert.deepEqual(commands,[])
    })
  })

  it('compares costs, cancels, confirms once and reopens the recorded decision',async()=>{
    await mount(async(view,click,commands)=>{
      assert(view.getByText('+$0.75 difference'))
      click('Accept statement cost')
      click('Cancel')
      assert.equal(commands.length,0)
      click('Accept statement cost')
      click('Confirm cost')
      await view.findByText('Cost recorded · $4.75')
      assert.deepEqual(commands,[{caseId:'YLS-1042',version:1,lineId:'SL-402',action:'accept',reason:'variance_verified'}])
      click('Reload')
      await view.findByText('Statement adjustment verified')
      assert(!view.queryByText('Accept statement cost'))
      assert.equal(commands.length,1)
    })
  })

  it('shows duplicate evidence and offers only a hold, then preserves history',async()=>{
    await mount(async(view,click,commands)=>{
      click('Statement')
      click('Review SL-405 for YLS-1045')
      assert(view.getByText('Line SL-405'))
      click('Statement')
      click('Review SL-406 for YLS-1045')
      assert(view.getByText('Line SL-406'))
      assert(view.getByLabelText('Compare line'))
      assert(!view.queryByText('Match receipt'))
      assert(!view.queryByText('Accept statement cost'))
      click('Place on hold')
      click('Confirm hold')
      await view.findByText('Possible duplicate receipt')
      assert.equal(commands[0].action,'flag')
      assert.equal(commands[0].lineId,null)
    })
  })

  it('clears stale details and requires reload on a lost or rejected decision',async()=>{
    await mount(async(view,click,commands,reply)=>{
      for (const status of [409,503]) {
        reply(new Response(null,{status}))
        click('Accept statement cost')
        click('Confirm cost')
        await view.findByRole('alert')
        assert(!view.queryByRole('article'))
        click('Try again')
        await view.findByText('Accept statement cost')
      }
      assert.equal(commands.length,2)
      reply(new Response(null,{status:403}))
      click('Reload')
      await view.findByText('This account cannot review supplier statements.')
      assert(!view.queryByRole('article'))
    })
  })
})
