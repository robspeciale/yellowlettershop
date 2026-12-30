import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { loadDesignBackup, storeDesignBackup } from '@/app/design/customize/recovery'
import { DND_MIME } from '@/components/designer/dnd'
import { artworkLifetime } from '@/lib/assets/artwork-reference'
import { transferClient } from '@/lib/assets/artwork-client'
import { sourceReference } from '@/lib/assets/design-source'
import { saveOriginal } from '@/lib/assets/private-artwork'
import type { DesignerDocument } from '@/types/designer'
import { alice, bob } from '../tags/examples'
import { selected } from '../media/transfer-examples'
import { upload } from '../media/artwork-fixture'
import { imageData, sample } from './image-samples'
import { simulatedEditor } from './placement-exercise'

async function run() {
  const { db, local, dom, h, act, render, fireEvent, cleanup, urls, listeners, body, wait,
    visible, changeUser, redirects } = await simulatedEditor()
  const { DesignerTransfers } = await import('@/hooks/use-designer-images')
  const { default: Customize } = await import('@/app/design/customize/page')
  const requests: string[] = []
  const service = globalThis.fetch
  const designId = randomUUID()
  let interruptSave: (() => Promise<Response>) | undefined
  globalThis.fetch = async (path, init) => {
    if (path === '/api/designer/fonts') return Response.json({ fonts: [] })
    if (path === '/api/design/save') {
      assert.equal(local.viewer, alice)
      assert.equal(new Headers(init?.headers).get('Authorization'), 'Bearer demo-' + alice)
      const raw = String(init?.body)
      if (interruptSave) return interruptSave()
      requests.push(raw)
      const { creationId, designId: savedId, designState } = JSON.parse(raw)
      assert.equal(creationId ?? savedId, designId)
      return Response.json({ designId, revision: designState.updatedAt })
    }
    return service(path, init)
  }
  const input = upload(await imageData(500, 400))
  const first = await saveOriginal(local.session(), input.file, input.bytes)
  const second = upload(await imageData(160, 80, 'jpeg'))
  const other = await saveOriginal(local.session(), second.file, second.bytes)
  assert.ok(storeDesignBackup(alice, undefined, { document: sample(), target: { id: designId } }))
  const transfers = transferClient(db, local.clock.now)
  const screen = render(h('div'))
  let revision = 0
  const mount = async (enabled = true) => {
    await act(async () => {
      screen.rerender(h(DesignerTransfers.Provider, {
        key: ++revision, value: enabled ? transfers : undefined, children: h(Customize),
      }))
    })
    await wait(() => body().includes('Modules'))
  }
  const buttons = () => Array.from(document.querySelectorAll('button'))
  function button(label: string) {
    const el = buttons().find(item => (item.getAttribute('aria-label') ?? item.textContent?.trim()) === label)
    assert.ok(el, 'Missing ' + label + ' in ' + buttons().map(b => b.getAttribute('aria-label') ?? b.textContent).join(', '))
    return el
  }
  const click = (label: string) => act(async () => {
    const el = button(label)
    assert.equal(el.disabled, false, label)
    fireEvent.click(el)
  })
  const images = () => Array.from(document.querySelectorAll('img[src^="blob:"]'))
  const name = input.file.name
  const ready = () => wait(() => buttons().some(item => item.textContent === name && !item.disabled))
  const library = async () => {
    await click('Modules')
    await click('Images')
    await ready()
  }
  const closed = () => {
    assert.equal(urls.size, 0)
    assert.doesNotMatch(document.body.innerHTML, /Sample #|Private scene|Cloudscape|Quiet scene|Meadow|blob:|demo-|yls:artwork|data:image/)
  }
  async function saved() {
    const count = requests.length
    await click('Save design')
    await wait(() => requests.length > count)
    const backup = loadDesignBackup(alice, undefined)
    assert.equal(backup?.document.designId, designId)
    assert.deepEqual(backup?.document, { ...JSON.parse(requests.at(-1)!).designState, designId })
    return backup!.document as unknown as DesignerDocument
  }
  const select = (file: File) => act(async () => {
    fireEvent.change(screen.getByLabelText('PNG or JPEG file'), { target: { files: [file] } })
  })
  const rename = (value: string) => act(async () => {
    fireEvent.change(screen.getByLabelText('Image name'), { target: { value } })
  })
  const label = () => (screen.getByLabelText('Image name') as HTMLInputElement).value
  const placementGuard = () => {
    for (const choice of ['Save design', 'Preview', 'Next']) assert.equal(button(choice).disabled, true, choice)
  }
  const drag = async () => {
    const data = new Map<string, string>()
    const transfer = {
      setData: (key: string, value: string) => data.set(key, value),
      getData: (key: string) => data.get(key) ?? '',
    }
    await act(async () => { fireEvent.dragStart(button(name), { dataTransfer: transfer }) })
    assert.equal(data.size, 1)
    assert.deepEqual(Object.keys(JSON.parse(data.get(DND_MIME)!)).sort(), ['key', 'kind'])
    assert.doesNotMatch(JSON.stringify([...data]), /Sample|artwork|blob:|data:image/)
    return async (x: number, y: number) => act(async () => {
      const board = document.querySelector('div.relative.bg-white.text-gray-950')!
      const rect = { left: 170, top: 46, width: 420, height: 280, right: 590, bottom: 326 }
      Object.defineProperty(board, 'getBoundingClientRect', { configurable: true, value: () => rect })
      const event = new dom.window.MouseEvent('drop', { clientX: x, clientY: y, bubbles: true, cancelable: true })
      Object.defineProperty(event, 'dataTransfer', { value: transfer })
      fireEvent(board, event)
    })
  }
  async function holdNext(step: 'read' | 'verify' | 'upload', label: string) {
    let release: (() => void) | undefined
    db.after = async (action, response) => {
      if (action === step && !release) await new Promise<void>(resolve => { release = resolve })
      return response
    }
    await click(label)
    await wait(() => !!release)
    placementGuard()
    db.after = undefined
    return () => act(async () => { release!() })
  }

  try {
    await mount(false)
    await click('Images')
    assert.match(body(), /Saved images and uploads are paused/)
    assert.equal(document.querySelector('input[type="file"]'), null)
    assert.equal(db.requests.length, 0)
    await mount()
    await library()
    assert.equal(button(name).draggable, true)
    assert.equal(images().length, 0)
    const stale = await drag()
    await click('BackBack')
    await stale(380, 186)
    assert.deepEqual(db.requests, [])
    await click('Background')
    await ready()
    await select(selected(await imageData(301, 121), 'Unused.png'))
    await click('Upload image')
    await wait(() => body().includes('Keep the mailing area clear'))
    assert.deepEqual(db.operations, [])
    await library()
    await click('FrontFront')
    await ready()
    await (await drag())(169, 200)
    assert.deepEqual(db.requests, [])

    const drop = await drag()
    await drop(310, 151)
    await wait(() => images().length === 1)
    await drop(310, 151)
    const one = await saved()
    assert.equal(one.pages.front.length, 1)
    assert.equal(one.pages.back.length, 0)
    const layer = one.pages.front[0]
    assert.ok(layer.type === 'image')
    assert.deepEqual(sourceReference(layer), first.artwork)
    assert.deepEqual([layer.x, layer.y], [70, 60])
    assert.equal(layer.name, 'Image')
    await click('Undo')
    await wait(() => !images().length)
    await click('Redo')
    await wait(() => images().length === 1)
    await click('Replace image')
    await ready()
    assert.equal(button(name).draggable, false)
    const prior = images()[0].getAttribute('src')
    await click(second.file.name)
    await wait(() => images().length === 1 && images()[0].getAttribute('src') !== prior &&
      buttons().some(item => item.textContent === 'Replace image'))
    const replacement = (await saved()).pages.front[0]
    assert.ok(replacement.type === 'image')
    assert.equal(replacement.id, layer.id)
    assert.deepEqual(sourceReference(replacement), other.artwork)
    const after = images()[0].getAttribute('src')
    await click('Undo')
    await wait(() => images().length === 1 && images()[0].getAttribute('src') !== after)
    assert.deepEqual((await saved()).pages.front, one.pages.front)

    // Simulate a lost reply after durable acceptance. Recover by choosing
    // the same file again after reloading the saved design in this browser.
    const file = selected(await imageData(300, 305), 'Private scene.png')
    await click('Background')
    await ready()
    await select(file)
    await rename('Cloudscape')
    db.after = (action, response) => action === 'upload' ? new Response(null, { status: 503 }) : response
    await click('Upload image')
    await wait(() => body().includes('recover an interrupted upload'))
    db.after = undefined
    await ready()
    assert.equal(local.store.creations, 3)
    assert.equal(db.storage.values.size, 1)
    assert.equal(label(), 'Cloudscape')
    await select(file)
    assert.equal(label(), 'Cloudscape')
    assert.equal((await saved()).backgrounds?.front?.image, undefined)
    await mount()
    await click('Background')
    await ready()
    await select(file)
    await rename('Cloudscape')
    await click('Recover upload')
    await wait(() => images().length >= 2)
    const withBackground = await saved()
    const background = withBackground.backgrounds?.front?.image
    assert.ok(background && sourceReference(background))
    assert.equal(withBackground.pages.front.length, 1)
    assert.equal(db.storage.values.size, 0)
    assert.equal(db.operations.length, 2)
    assert.equal(new Set(db.operations).size, 1)
    assert.equal(local.store.creations, 3)
    assert.equal(local.store.acceptances, 3)
    await ready()
    await select(file)
    await rename('Cloudscape')
    await click('Recover upload')
    await wait(() => body().includes('That name is in use'))
    assert.equal(db.operations.length, 2)
    assert.equal((await saved()).backgrounds?.front?.image?.src, background.src)

    // A late response must not land on the other side or replace a later edit.
    await library()
    const late = await holdNext('read', name)
    await click('BackBack')
    await late()
    await ready()
    assert.equal((await saved()).pages.back.length, 0)
    await click('FrontFront')
    await wait(() => images().length === 2)
    await ready()
    const undo = await holdNext('verify', name)
    await click('Undo')
    await undo()
    assert.equal((await saved()).backgrounds?.front?.image, undefined)
    await click('Redo')
    await wait(() => images().length === 2)
    await library()
    const switching = await holdNext('read', name)
    await click('Text')
    await switching()
    assert.equal((await saved()).pages.front.length, 1)
    await library()
    const expired = await holdNext('verify', name)
    local.now += artworkLifetime
    await expired()
    await wait(() => body().includes('Could not verify'))
    assert.equal((await saved()).pages.front.length, 1)

    await library()
    await select(file)
    await visible(false)
    closed()
    await visible(true)
    await ready()
    assert.equal((screen.getByLabelText('Image name') as HTMLInputElement).value, '')
    await click(name)
    await wait(() => images().length >= 3)
    const final = await saved()
    assert.equal(final.pages.front.length, 2)
    assert.equal(final.pages.back.length, 0)
    assert.doesNotMatch(JSON.stringify(requests), /Sample #|Private scene|Cloudscape|Quiet scene|Meadow|blob:|data:image|base64|demo-|token|https?:/)
    assert.doesNotMatch(JSON.stringify(loadDesignBackup(alice)), /Sample #|Private scene|Cloudscape|Quiet scene|Meadow|blob:|base64|demo-|token|https?:/)
    assert.equal(loadDesignBackup(bob), null)
    await mount()
    await wait(() => images().length === 3)
    await library()
    // Holding Next's save must block selection even before linking starts.
    let rejectSave: (() => void) | undefined
    interruptSave = () => new Promise(resolve => { rejectSave = () => resolve(new Response(null, { status: 503 })) })
    const before = db.requests.length
    await click('Next')
    await wait(() => !!rejectSave)
    assert.equal(button(name).disabled, true)
    await act(async () => { fireEvent.click(button(name)) })
    assert.equal(db.requests.length, before)
    await act(async () => { rejectSave!() })
    interruptSave = undefined
    await ready()
    assert.deepEqual(redirects, [])

    // A verified upload can fail its last placement check after its ticket
    // is gone. Choose the saved file instead of creating a new operation.
    await select(selected(await imageData(212, 185), 'Quiet scene.png'))
    await rename('Meadow')
    let releaseUpload: (() => void) | undefined
    db.after = async (action, response) => {
      if (action === 'upload') await new Promise<void>(resolve => { releaseUpload = resolve })
      return action === 'verify' ? new Response(null, { status: 503 }) : response
    }
    await click('Upload image')
    await wait(() => !!releaseUpload)
    placementGuard()
    await act(async () => { releaseUpload!() })
    await wait(() => body().includes('Image saved. Select it'))
    db.after = undefined
    await ready()
    assert.equal(label(), '')
    assert.equal(db.storage.values.size, 0)
    assert.equal(images().length, 3)
    assert.equal(db.operations.length, 3)
    await click('Meadow.png')
    await wait(() => images().length === 4)
    assert.equal(db.operations.length, 3)
    await library()
    const delayed = await holdNext('read', name)
    const count = requests.length
    await act(async () => { await new Promise(resolve => setTimeout(resolve, 3150)) })
    assert.equal(requests.length, count)
    await delayed()
    await wait(() => images().length === 5)
    await wait(() => requests.length > count)
    const automatic = JSON.parse(requests.at(-1)!).designState
    assert.equal(automatic.pages.front.length, 4)
    assert.deepEqual(loadDesignBackup(alice)?.document, { ...automatic, designId })
    assert.doesNotMatch(requests.at(-1)!, /Meadow|Quiet scene|Cloudscape|blob:|base64|demo-|token|https?:/)
    await library()
    const out = await holdNext('read', name)
    await changeUser(bob)
    await out()
    closed()
    assert.equal(loadDesignBackup(bob), null)
    assert.deepEqual(redirects, [])
    assert.equal(local.store.creations, 4)
    db.verify()
  } finally {
    cleanup()
    dom.window.close()
  }
  assert.equal(urls.size, 0)
  assert.equal(listeners.size, 0)
  console.log('Verified private image placement')
}
run().catch(error => {
  console.error(String(error).slice(0, 650), String(error?.stack).split('\n').filter(line => line.includes('fixture.ts:')).slice(0, 4))
  process.exitCode = 1
})
