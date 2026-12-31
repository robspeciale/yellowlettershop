import assert from 'node:assert/strict'
import { test } from 'node:test'
import { request } from 'node:http'
import { once } from 'node:events'
import { build, previewEdit, current, change, fresh, frame, master, original, revision, type Fields, type Snapshot } from './model.ts'
import { storageKey, openLocal, commit } from './local-store.ts'
import { previewServer, host } from './serve.ts'

function start() { return change(fresh(), { type: 'start' }) }
function edit(headline: string) { return { type: 'save' as const, fields: { ...original, headline } } }
function memory() {
  const records = new Map([['unrelated', 'other work']])
  return { records, getItem: (key: string) => records.get(key) ?? null,
    setItem: (key: string, value: string) => { records.set(key, value) } }
}
function geometry(s: Snapshot) {
  const d = s.document
  assert.equal(d.formatId, 'postcard_4x6')
  assert.equal(d.orientation, 'landscape')
  assert.equal(d.templateId, revision)
  assert.deepEqual(d.pages.back, [])
  assert.deepEqual(d.backgrounds, { front: { color: '#FFFFFF' }, back: { color: '#FFFFFF' } })
  const front = d.pages.front
  for (const [k, el] of front.entries()) {
    assert.ok(el.x >= 25 && el.y >= 25 && el.x + el.width <= 575 && el.y + el.height <= 375)
    assert.equal(el.zIndex, k)
    for (const other of front.slice(k + 1)) {
      assert.ok(el.x + el.width <= other.x || other.x + other.width <= el.x ||
        el.y + el.height <= other.y || other.y + other.height <= el.y)
    }
    if (el.type === 'text') {
      assert.match(el.content, /^[ -~]+$/)
      assert.ok(el.height >= el.fontSize * 1.2 + 8)
    } else {
      assert.equal(el.type, 'graphic')
      assert.ok(['circle', 'rectangle'].includes(el.shape))
      assert.equal(el.locked, true)
    }
  }
}

test('exact trim, quarter-inch inset, bleed, fronts and protected white backs', () => {
  assert.deepEqual(frame, { width: 600, height: 400, bleed: 12.5, inset: 25 })
  const state = start()
  assert.equal(state.copies.length, 3)
  const docs = [master(), ...state.copies.map(copy => copy.snapshots[0])]
  docs.forEach(geometry)
  const ids = docs.flatMap(s => s.document.pages.front.map(el => el.id))
  assert.equal(new Set(ids).size, ids.length)
  assert.equal(new Set(docs.map(s => s.document.designId)).size, 4)
  assert.equal(new Set(docs.map(s => s.fields.headline)).size, 4)
})
test('read-only master, detached reads, blocked missing, repeat and stale selections', () => {
  const m = master()
  m.fields.headline = 'Changed'
  m.document.pages.back.push(m.document.pages.front[0])
  assert.equal(master().fields.headline, original.headline)
  assert.deepEqual(master().document.pages.back, [])
  assert.throws(() => change(fresh(), edit('No')), /editable/)
  assert.throws(() => change(fresh(), { type: 'undo' }))
  assert.throws(() => change(start(), { type: 'select', id: 'missing' }))
  assert.throws(() => change(start(), { type: 'start' }))
  assert.throws(() => build('', original, m.document.updatedAt))
})
test('all editable fields change independently and previous snapshots stay intact', () => {
  const source = start()
  const before = structuredClone(source)
  const fields: Fields = { business: 'Gulf Breeze Air', headline: 'Summer AC tune-up', service: 'Reserve a visit.',
    phone: '407-555-0143', palette: 'Indigo' }
  const after = change(source, { type: 'save', fields })
  geometry(current(after))
  assert.deepEqual(source, before)
  assert.deepEqual(after.copies[0].snapshots[0], before.copies[0].snapshots[0])
  assert.deepEqual(after.copies.slice(1), before.copies.slice(1))
  assert.deepEqual(current(after).fields, fields)
  const independent = change(after, { type: 'duplicate' })
  assert.notEqual(independent.selected, after.selected)
  assert.deepEqual(current(independent).fields, fields)
  const changed = change(independent, edit('A different question?'))
  assert.deepEqual(changed.copies.slice(0, 3), after.copies)
  assert.deepEqual(current(change(changed, { type: 'select', id: 'master' })), master())
})
test('undo and redo stay with each copy, branching after undo clears redo', () => {
  const source = start()
  const saved = change(source, edit('Summer AC tune-up'))
  const sibling = change(saved, { type: 'select', id: saved.copies[1].id })
  assert.throws(() => change(sibling, { type: 'undo' }))
  const returned = change(sibling, { type: 'select', id: saved.selected })
  const undo = change(returned, { type: 'undo' })
  assert.deepEqual(current(undo), current(source))
  assert.deepEqual(change(undo, { type: 'redo' }), saved)
  const branch = change(undo, edit('Stay cool'))
  assert.throws(() => change(branch, { type: 'redo' }))
  assert.deepEqual(current(saved).fields.headline, 'Summer AC tune-up')
})
test('unsupported edit fields cannot change the master layout or the white back', () => {
  const local = memory()
  const before = commit(local, openLocal(local), { type: 'start' })
  for (const override of [{ pages: { back: [{}] } }, { formatId: 'postcard_6x9' }, { x: 0 }, { hidden: true }]) {
    const fields = { ...original, ...override }
    assert.throws(() => commit(local, before, { type: 'save', fields }), /Only the four/)
    assert.deepEqual(openLocal(local), before)
  }
})
test('a fresh copy of the master preserves the template but has independent IDs', () => {
  const added = change(fresh(), { type: 'duplicate' })
  assert.deepEqual(current(added).fields, original)
  const edited = change(added, edit('A new invitation'))
  assert.equal(edited.copies.length, 1)
  assert.notEqual(current(edited).document.designId, master().document.designId)
  assert.deepEqual(current(change(edited, { type: 'undo' })).fields, original)
})
test('spaces between keystrokes preserve unsaved words, line breaks and raw input', () => {
  const saved = current(start())
  const { designId, updatedAt } = saved.document
  for (const key of ['headline', 'business', 'service'] as const) {
    const value = key === 'headline' ? 'Summer AC tune-up' : 'Stay cool'
    const first = { ...saved.fields, [key]: value }
    const before = previewEdit(designId!, first, updatedAt)
    assert.equal(before.spacing, undefined)
    assert.notDeepEqual(before.snapshot.document, saved.document)
    for (const typed of [value + ' ', value + '  ', ' ' + value, value.replace(' ', '  ')]) {
      const fields = { ...first, [key]: typed }
      const live = previewEdit(designId!, fields, updatedAt)
      assert.equal(live.spacing, key)
      assert.deepEqual(live.snapshot.document, before.snapshot.document)
      assert.equal(fields[key], typed)
      assert.throws(() => build(designId!, fields, updatedAt), /single spaces/)
    }
    const next = previewEdit(designId!, { ...first, [key]: value + ' t' }, updatedAt)
    assert.equal(next.spacing, undefined)
    assert.equal(next.snapshot.fields[key], value + ' t')
  }
})
test('preview spacing cannot bypass blank, unsupported, overflow or phone checks', () => {
  const saved = current(start())
  for (const patch of [{ headline: '   ' }, { headline: 'Résumé ' }, { headline: 'W'.repeat(50) + ' ' },
    { headline: 'Stay\t' }, { service: 'Visit ', phone: '407-' }]) {
    assert.throws(() => previewEdit(saved.document.designId!, { ...saved.fields, ...patch }, saved.document.updatedAt))
  }
})
test('two print lines retain all text, including words split by fitting', () => {
  for (const headline of ['Summer air conditioning check', 'Ready for your summer tune-up?']) {
    const draft = current(change(start(), edit(headline)))
    const lines = draft.document.pages.front.filter(x => x.type === 'text' && x.name.startsWith('Headline'))
    assert.equal(lines.length, 2)
    assert.equal(lines.map(x => x.type === 'text' && x.content).join(' '), headline)
    geometry(draft)
  }
})
for (const [key, text] of [['headline', 'W'.repeat(40)], ['headline', 'A\nB'], ['headline', '  '],
  ['business', 'Café'], ['business', 'a'.repeat(84)], ['service', '{name}'], ['phone', '407-555-0'],
  ['service', ' a'], ['service', 'a  b'], ['palette', 'invalid']]) {
  test('invalid ' + key + ' is held without writing ' + JSON.stringify(text).slice(0, 18), () => {
    const local = memory()
    const old = commit(local, openLocal(local), { type: 'start' })
    assert.throws(() => commit(local, old, { type: 'save', fields: { ...original, [key]: text } }))
    assert.deepEqual(openLocal(local), old)
  })
}
test('close and reopen keeps IDs, content, layout, history and selected copy', () => {
  const local = memory()
  const added = commit(local, openLocal(local), { type: 'start' })
  const saved = commit(local, added, edit('Is your AC ready?'))
  const recovered = openLocal(local)
  assert.deepEqual(recovered, saved)
  assert.notEqual(recovered.state, saved.state)
  const restored = commit(local, recovered, { type: 'undo' })
  assert.deepEqual(current(restored.state), current(added.state))
  assert.deepEqual(commit(local, openLocal(local), { type: 'redo' }), saved)
  assert.deepEqual([...local.records.keys()], ['unrelated', storageKey])
  assert.equal(local.records.get('unrelated'), 'other work')
})
test('an interrupted write or stale tab cannot replace the last durable state', () => {
  const local = memory()
  const start = commit(local, openLocal(local), { type: 'start' })
  const full = { ...local, setItem() { throw Error('Quota') } }
  assert.throws(() => commit(full, start, edit('Never committed')), /previous save/)
  assert.deepEqual(openLocal(local), start)
  const complete = commit(local, start, edit('Winner'))
  assert.throws(() => commit(local, start, edit('Stale')), /Another tab/)
  assert.deepEqual(openLocal(local), complete)
})
test('damaged or incompatible sessions never reset or silently accept layout changes', () => {
  const local = memory()
  const good = start()
  const bad = (alter: (value: ReturnType<typeof start>) => void) => {
    const copy = structuredClone(good)
    alter(copy)
    return JSON.stringify(copy)
  }
  for (const raw of ['{', 'null', bad(s => { s.master = 'different' }), bad(s => { s.selected = '' }),
    bad(s => { s.copies[0].cursor = 999 }), bad(s => { s.copies.push(s.copies[0]) }),
    bad(s => { s.copies[1].snapshots[0].document.pages.front[1].x = 0 }),
    bad(s => { s.copies[0].snapshots[0].document.pages.back.push(master().document.pages.front[0]) }),
    bad(s => { s.copies[0].snapshots[0].document.formatId = 'postcard_6x9' })]) {
    local.setItem(storageKey, raw)
    assert.throws(() => openLocal(local), /untouched/)
    assert.equal(local.getItem(storageKey), raw)
  }
})
test('preview binds loopback and exposes only static Studio assets, with no write or app path', async () => {
  const server = previewServer().listen(0, host)
  await once(server, 'listening')
  try {
    const addr = server.address()
    assert.ok(addr && typeof addr === 'object')
    assert.equal(addr.address, host)
    const get = (path: string, method = 'GET', authority = host + ':' + addr.port) =>
      new Promise<number | undefined>((resolve, reject) => {
        request({ host, port: addr.port, path, method, headers: { Host: authority } }, res => {
          res.resume()
          res.once('end', () => resolve(res.statusCode))
        }).on('error', reject).end()
      })
    for (const path of ['/', '/demo.ts', '/model.ts', '/local-store.ts', '/demo.css', '/yls-logo.png', '/components/designer/mail-spec.ts']) {
      assert.equal(await get(path), 200)
    }
    assert.equal(await get('/', 'POST'), 405)
    assert.equal(await get('/', 'GET', 'other.invalid'), 403)
    for (const path of ['/api/design/save', '/orders', '/serve.ts', '/README.md', '/index.html']) {
      assert.equal(await get(path), 404)
    }
  } finally {
    server.close()
    await once(server, 'close')
  }
})
