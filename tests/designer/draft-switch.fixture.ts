import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { createDesignerDocument, designerStorageKey } from '@/components/designer/designer-templates'
import { loadDesignBackup, storeDesignBackup } from '@/app/design/customize/recovery'
import { alice, bob } from '../tags/examples'
import { simulatedEditor } from './placement-exercise'

function project(label: string) {
  const id = randomUUID(), designId = randomUUID(), updatedAt = '2026-12-01T01:00:00.000Z'
  const art = { ...createDesignerDocument('real-estate-flyer', { formatId:'postcard_4x6', orientation:'landscape' }), designId, updatedAt, templateName: label,
    pages: { front:[{
      id:'headline', type:'text' as const, content: label, x:60, y:60, width:380, height:56,
      fontFamily:'arial', name:'Headline', fontWeight:'normal' as const, fontSize:22, color:'#153C50', zIndex:1,
    }], back:[] } }
  const state = { orderId:id, design:{ designId, designJson:art, variablesUsed:[], isCustomDesign:true } }
  return { id, label, updatedAt, art, state, url:'/design/customize?draftId=' + id }
}
type Design = ReturnType<typeof project>

async function run() {
  const { dom, h, act, render, fireEvent, cleanup, body, onSession, changeUser, silentChange, redirects, listeners } = await simulatedEditor()
  const { default: Customize } = await import('@/app/design/customize/page')
  const one = project('Alpha rehearsal'), two = project('Bravo rehearsal'), three = project('Third rehearsal')
  const items = [one,two,three]
  const incoming: string[] = [], saves: Array<Record<string, unknown>> = [], links: Array<Record<string, unknown>> = []
  let beforeRead: ((design: Design) => Promise<Response | undefined>) | undefined
  let onSave: ((body: Record<string, unknown>) => Promise<Response>) | undefined
  let onLink: (() => Promise<Response>) | undefined
  const reads = (design: Design) => Response.json({ orderState:design.state, updatedAt:design.updatedAt })
  const backup = (design: Design) => loadDesignBackup(alice,design.id)
  globalThis.fetch = async (path, init) => {
    if (path === '/api/designer/fonts') return Response.json({ fonts: [] })
    const headers = new Headers(init?.headers)
    assert.equal(headers.get('authorization'),'Bearer demo-' + alice)
    if (path === '/api/design/save') {
      const data = JSON.parse(String(init!.body))
      saves.push(data)
      return onSave ? onSave(data) : Response.json({ designId:data.designId, revision:data.designState.updatedAt })
    }
    if (path === '/api/orders/drafts') {
      links.push(JSON.parse(String(init!.body)))
      return onLink ? onLink() : new Response(null,{ status:503 })
    }
    const item = items.find(x => path === '/api/orders/drafts/' + x.id)
    if (!item) throw Error('Unexpected non-draft operation')
    incoming.push(item.id)
    return await beforeRead?.(item) ?? reads(item)
  }
  const root = render(h('div'))
  const go = async (url:string) => act(async () => {
    dom.window.history.pushState(null,'',url)
    root.rerender(h(Customize))
  })
  const visible = (item: Design) => {
    assert.ok(body().includes(item.label), 'Missing ' + item.label + ' in ' + body().slice(0,145))
    for (const other of items) if (other !== item) assert.ok(!body().includes(other.label))
  }
  const open = async (item: Design) => { await go(item.url); visible(item) }
  const button = (label: string | RegExp) => root.getByRole('button',{name:label})
  const click = async (label: string | RegExp) => act(async () => { fireEvent.click(button(label)) })
  const modify = () => click(/^Orientation:/)
  try {
    await open(one)
    await open(two)
    assert.deepEqual(incoming, [one.id,two.id])
    const has = (text: string) => body().includes(text)
    const held = () => {
      for (const item of items) assert.ok(!has(item.label))
      assert.ok(!document.querySelector('[role="dialog"]'))
      assert.ok(!has('Modules'))
    }
    const orientation = () => button(/^Orientation:/).getAttribute('aria-label')?.split('.')[0]
    const signal = () => {
      let resolve!: (response: Response) => void
      const promise = new Promise<Response>(done => { resolve = done })
      return { promise, resolve: (response: Response) => act(async () => { resolve(response) }) }
    }
    const step = async (direction:'back'|'forward') => act(async () => {
      await new Promise<void>(done => {
        dom.window.addEventListener('popstate',() => done(), { once:true })
        dom.window.history[direction]()
      })
      root.rerender(h(Customize))
    })
    await go(two.url + '&source=example')
    await go('/design/customize?draftId=' + two.id.toUpperCase())
    assert.equal(incoming.length,2,'tracking and identifier case do not reset the editor')
    visible(two)
    await modify()
    assert.equal(orientation(),'Orientation: portrait')
    await open(one)
    assert.equal(saves.length,0,'a switch must not trigger an online save')
    assert.equal(backup(one),null)
    assert.equal(backup(two)?.document.orientation,'portrait')
    assert.equal(backup(two)?.target?.id,two.art.designId)
    await step('back')
    visible(two)
    assert.equal(orientation(),'Orientation: portrait')
    await step('forward')
    visible(one)
    assert.equal(orientation(),'Orientation: landscape')
    const count = incoming.length
    for (const query of ['draftId=', 'draftId=bad', 'draft=' + two.id, 'draftId=' + two.id + '&draftId=' + one.id]) {
      await go('/design/customize?' + query)
      held()
      assert.match(body(),/does not identify one design/)
    }
    assert.equal(incoming.length,count)
    assert.ok(storeDesignBackup(alice,undefined,{ document:three.art }))
    await go('/design/customize')
    visible(three)
    assert.equal(incoming.length,count)
    await open(one)

    // Discard a late submitted-order reply. A second switch can supersede
    // the original destination even before its body is available.
    const delayed = signal()
    beforeRead = async item => item === two ? delayed.promise : undefined
    await go(two.url)
    held()
    await open(three)
    await delayed.resolve(Response.json({ submittedOrderId:randomUUID() }))
    visible(three)
    assert.deepEqual(redirects,[])
    beforeRead = undefined

    // A pending save is still allowed to update its original revision.
    // An edit made later wins locally. A superseded Next cannot link.
    await open(one)
    await modify()
    const saving = signal()
    onSave = () => saving.promise
    await click('Next')
    assert.equal(saves.length,1)
    const revision = (saves[0].designState as Design['art']).updatedAt
    await modify()
    await go(two.url)
    held()
    await go(three.url)
    held()
    await act(async () => { fireEvent.keyDown(dom.window.document.body,{key:'z',ctrlKey:true}) })
    await saving.resolve(Response.json({ designId:one.art.designId, revision }))
    visible(three)
    assert.equal(links.length,0)
    assert.equal(backup(one)?.target?.previousUpdate,revision)
    assert.equal(backup(one)?.document.orientation,'landscape')
    assert.equal(backup(two)?.document.orientation,'portrait')
    assert.deepEqual(redirects,[])
    onSave = undefined
    await open(one)
    assert.equal(orientation(),'Orientation: landscape')

    // Externally changed storage with the same attempt number must not be
    // overwritten, including by an automatic save after a failed switch.
    await modify()
    const storageKey = designerStorageKey(alice,one.id)
    const original = window.localStorage.getItem(storageKey)!
    const changed = JSON.parse(original)
    changed.document.templateName = 'Newer copy in another tab'
    window.localStorage.setItem(storageKey,JSON.stringify(changed))
    await go(two.url)
    held()
    assert.ok(has('still in this tab'))
    await click('Retry saving a browser copy')
    assert.deepEqual(backup(one),changed)
    await click('Return to current design')
    assert.equal(redirects.pop(),one.url)
    await go(one.url)
    visible(one)
    assert.equal(orientation(),'Orientation: portrait')
    await click('Save design')
    assert.equal(saves.length,1)
    assert.deepEqual(backup(one),changed)
    await go(two.url)
    held()
    window.localStorage.setItem(storageKey,original)
    await click('Retry saving a browser copy')
    visible(two)
    assert.equal(backup(one)?.document.orientation,'portrait')

    // Storage quota failures keep the original editor alive for retry.
    await modify()
    const write = dom.window.Storage.prototype.setItem
    dom.window.Storage.prototype.setItem = () => { throw Error('Fictional quota') }
    try {
      await go(one.url)
      held()
      assert.ok(has('still in this tab'))
      assert.equal(backup(two)?.document.orientation,'portrait')
    } finally {
      dom.window.Storage.prototype.setItem = write
    }
    await click('Retry saving a browser copy')
    visible(one)
    assert.equal(backup(two)?.document.orientation,'landscape')

    // Already issued writes may settle against their original copy. They
    // never advance a different route or reuse a changed link key.
    const linking = signal()
    onLink = () => linking.promise
    await click('Next')
    assert.equal(links.length,1)
    const sent = links[0]
    assert.equal(sent.orderId,one.id)
    assert.equal(backup(one)?.pending?.draftId,one.id)
    await go(two.url)
    held()
    await linking.resolve(Response.json({ orderId:one.id, designId:sent.designId,
      designRevision:sent.designRevision, updatedAt:new Date(Date.now()+1000).toISOString() }))
    visible(two)
    assert.equal(backup(one)?.linked,one.id)
    assert.deepEqual(redirects,[])

    // A lost receipt leaves the same pending identity. A delayed lookup
    // must not start another write after a different draft is selected.
    const lost = signal()
    onLink = () => lost.promise
    await click('Next')
    const pending = backup(two)
    assert.ok(pending?.pending)
    assert.equal(pending.pending.draftId,two.id)
    await go(three.url)
    held()
    await lost.resolve(new Response(null,{ status:503 }))
    visible(three)
    assert.deepEqual(backup(two),pending)
    await go(two.url)
    assert.match(body(),/Check your order draft/)
    const checking = signal()
    beforeRead = async item => item === two ? checking.promise : undefined
    await click('Check draft and finish saving')
    await go(three.url)
    held()
    await checking.resolve(reads(two))
    visible(three)
    assert.equal(links.length,2)
    assert.deepEqual(backup(two),pending)
    assert.deepEqual(redirects,[])
    beforeRead = undefined

    const extra = (name: string) => {
      const item = project(name)
      items.push(item)
      return item
    }
    const waiting = extra('Awaiting first read')
    const slow = signal(), transition = signal()
    beforeRead = async item => item === waiting ? slow.promise : undefined
    await go(waiting.url)
    held()
    onSession(async () => { onSession(); await transition.promise })
    await go(one.url)
    held()
    await slow.resolve(reads(waiting))
    beforeRead = undefined
    await open(waiting)
    await transition.resolve(new Response())
    visible(waiting)

    // The same return must open an order that was already submitted, and
    // only after its own link is selected again.
    const ordered = extra('Already submitted')
    const orderReply = signal(), leaveOrder = signal(), orderId = randomUUID()
    beforeRead = async item => item === ordered ? orderReply.promise : undefined
    await go(ordered.url)
    onSession(async () => { onSession(); await leaveOrder.promise })
    await go(one.url)
    await orderReply.resolve(Response.json({ submittedOrderId:orderId }))
    assert.deepEqual(redirects,[])
    await go(ordered.url)
    held()
    assert.deepEqual(redirects,['/orders/' + orderId])
    redirects.length = 0
    beforeRead = undefined
    await leaveOrder.resolve(new Response())
    await open(three)

    const linkStart = extra('Before link dispatch')
    await open(linkStart)
    const checkingLogin = signal()
    let waitingOnToken = false
    onSession(async () => {
      if (!backup(linkStart)?.pending) return
      waitingOnToken = true
      onSession()
      await checkingLogin.promise
    })
    await click('Next')
    assert.ok(waitingOnToken)
    assert.equal(links.length,2)
    await go(three.url)
    held()
    await checkingLogin.resolve(new Response())
    visible(three)
    assert.equal(links.length,2)
    assert.equal(backup(linkStart)?.pending?.draftId,linkStart.id)

    const postStart = extra('After link dispatch')
    await open(postStart)
    const post = signal()
    onLink = () => post.promise
    await click('Next')
    const linked = links[2]
    assert.equal(linked.orderId,postStart.id)
    const key = designerStorageKey(alice,postStart.id)
    const altered = JSON.parse(window.localStorage.getItem(key)!)
    altered.document.templateName = 'Another tab updated this copy'
    window.localStorage.setItem(key,JSON.stringify(altered))
    await go(three.url)
    await post.resolve(Response.json({ orderId:postStart.id, designId:linked.designId,
      designRevision:linked.designRevision, updatedAt:new Date(Date.now()+1000).toISOString() }))
    visible(three)
    assert.deepEqual(backup(postStart),altered)
    assert.deepEqual(redirects,[])

    const failed = extra('Last remaining local edit')
    await open(failed)
    await modify()
    onSave = async () => new Response(null,{ status:503 })
    await click('Save design')
    const prior = backup(failed)
    assert.ok(prior)
    const failedKey = designerStorageKey(alice,failed.id)
    window.localStorage.setItem(failedKey,JSON.stringify(changed))
    await go(three.url)
    held()
    assert.ok(has('still in this tab'))
    assert.deepEqual(backup(failed),changed)
    window.localStorage.setItem(failedKey,JSON.stringify(prior))
    await click('Retry saving a browser copy')
    visible(three)
    assert.equal(backup(failed)?.attempt,prior.attempt)

    const leaving = extra('Before leaving the page')
    await open(leaving)
    await modify()
    const sentLate = signal()
    onSave = () => sentLate.promise
    dom.window.Storage.prototype.setItem = () => { throw Error('Fictional quota') }
    try {
      await click('Save design')
      const event = new dom.window.Event('beforeunload',{ cancelable:true })
      dom.window.dispatchEvent(event)
      assert.ok(event.defaultPrevented)
      assert.equal(backup(leaving),null)
    } finally {
      dom.window.Storage.prototype.setItem = write
    }
    await sentLate.resolve(new Response(null,{status:503}))
    await open(three)
    assert.equal(backup(leaving)?.document.orientation,'portrait')

    // A real document exit fires pagehide, not a router transition.
    await click('Preview')
    assert.ok(document.querySelector('[role="dialog"]'))
    await open(one)
    assert.ok(!document.querySelector('[role="dialog"]'))
    await open(three)
    await modify()
    await act(async () => { dom.window.dispatchEvent(new dom.window.Event('pagehide')) })
    assert.equal(backup(three)?.document.orientation,'portrait')
    assert.match(body(),/This draft is closed/)
    held()

    const remount = async (item:Design) => act(async () => {
      dom.window.history.pushState(null,'',item.url)
      root.rerender(h(Customize,{ key:randomUUID() }))
    })
    await remount(three)
    visible(three)
    assert.equal(orientation(),'Orientation: portrait')

    // A silent account change during a read must protect both ordinary
    // drafts and submitted-order redirects before an auth event arrives.
    for (const submitted of [false,true]) {
      silentChange(alice)
      beforeRead = async item => {
        const result = submitted ? Response.json({ submittedOrderId:randomUUID() }) : reads(item)
        const json = result.json.bind(result)
        result.json = async () => { const data = await json(); silentChange(bob); return data }
        return result
      }
      await remount(one)
      held()
      assert.match(body(),/This draft is closed/)
      assert.deepEqual(redirects,[])
    }
    silentChange(alice)
    beforeRead = undefined
    await remount(three)
    visible(three)
    const final = signal()
    onSave = () => final.promise
    await modify()
    await click('Next')
    const receipt = backup(three)
    assert.ok(receipt?.target)
    await changeUser(bob)
    await final.resolve(Response.json({ designId:three.art.designId, revision:new Date().toISOString() }))
    held()
    assert.match(body(),/This draft is closed/)
    assert.deepEqual(backup(three),receipt)
    assert.equal(loadDesignBackup(bob,three.id),null)
    assert.deepEqual(redirects,[])
    assert.equal(links.length,3)
  } finally {
    cleanup()
    dom.window.close()
  }
  assert.equal(listeners.size,0)
  console.log('Verified private design visits')
}
run().catch(error => {
  console.error(String(error).slice(0,490), String(error?.stack).split('\n').filter(line => line.includes('.ts:')).slice(0,4))
  process.exitCode = 1
})
