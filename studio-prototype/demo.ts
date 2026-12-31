import { previewEdit, current, FieldError, frame, palettes, type Action, type Fields, type Snapshot } from './model.ts'
import { commit, openLocal, storageKey, type Opened } from './local-store.ts'

function element<T extends HTMLElement>(id: string) {
  const node = document.getElementById(id)
  if (!node) throw Error('Missing screen element ' + id)
  return node as T
}
const btn = (id: string) => element<HTMLButtonElement>(id)
const input = (id: string) => element<HTMLInputElement>(id)
const select = (id: string) => element<HTMLSelectElement>(id)
const choose = select('choose')
const controls = element<HTMLFieldSetElement>('fields')
const form = element<HTMLFormElement>('editor')
const status = element('status')
const message = element('notice')
const card = document.querySelector<SVGSVGElement>('#card')!
const names = ['business', 'headline', 'service', 'phone', 'palette'] as const
const palette = select('palette')
for (const name of Object.keys(palettes)) palette.add(new Option(name, name))
let session: Opened
let face: 'front' | 'back' = 'front'
let dirty = false
let saving = false
let valid = true
let showingSaved = false
let preview: Snapshot

function svg(name: string, attrs: Record<string, string | number>, text?: string) {
  const node = document.createElementNS('http://www.w3.org/2000/svg', name)
  for (const [key, value] of Object.entries(attrs)) node.setAttribute(key, String(value))
  if (text) node.textContent = text
  card.append(node)
}

// These are on-screen guides. The underlying back always contains zero elements.
function addressSide() {
  const guide = (x: number, y: number, width: number, height: number, label: string) => {
    svg('rect', { x, y, width, height, fill: '#edf3f8', stroke: '#8da2b8', 'stroke-dasharray': '4 3' })
    svg('text', { x: x + width / 2, y: y + height / 2 + (label === 'Delivery address' ? 35 : 5), fill: '#435971',
      'text-anchor': 'middle', 'font-size': 15 }, label)
  }
  guide(25, 25, 262, 95, 'Return address')
  guide(495, 25, 80, 84, 'Postage')
  guide(200, 200, 400, 200, 'Delivery address')
  svg('rect', { x: 85, y: 183, width: 432, height: 113, fill: 'none', stroke: '#788da7', 'stroke-dasharray': '5 4' })
}

function render() {
  if (!preview) return
  card.replaceChildren()
  const descriptions: string[] = []
  for (const el of preview.document.pages[face]) {
    const { x, y, width, height } = el
    if (el.type === 'text') {
      descriptions.push(el.content)
      svg('text', { x: x + 4, y: y + height / 2 + el.fontSize * 0.355, 'font-family': 'Arial, sans-serif',
        'font-weight': el.fontWeight, 'font-size': el.fontSize, fill: el.color! }, el.content)
    } else if (el.type === 'graphic') {
      if (el.shape === 'circle') svg('circle', { cx: x + width / 2, cy: y + height / 2, r: width / 2, fill: el.fill })
      else svg('rect', { x, y, width, height, fill: el.fill })
    }
  }
  if (face === 'back') addressSide()
  if (input('guides').checked) {
    const i = frame.inset
    svg('rect', { x: i, y: i, width: frame.width - i * 2, height: frame.height - i * 2,
      stroke: '#7492a9', 'stroke-width': 0.9, 'stroke-dasharray': '4 5', fill: 'none' })
  }
  card.setAttribute('aria-label', face === 'front' ? descriptions.join(' · ') : 'White address side, mailing areas locked')
  btn('front').setAttribute('aria-pressed', String(face === 'front'))
  btn('back').setAttribute('aria-pressed', String(face === 'back'))
  element('sideNote').textContent = face === 'back' ? 'Mailing guides only · Back locked' : showingSaved ? 'Last saved design' : 'Screen preview only'
}

function updateButtons() {
  const { selected, copies } = session.state
  const active = copies.find(copy => copy.id === selected)
  controls.disabled = saving || !active
  choose.disabled = saving || dirty || !copies.length
  btn('copy').disabled = saving || dirty
  btn('copy').textContent = !copies.length ? 'Create 3 copies' : active ? 'Duplicate this copy' : 'Copy master'
  element('actions').hidden = !active
  btn('undo').hidden = btn('redo').hidden = dirty
  btn('undo').disabled = saving || !active?.cursor
  btn('redo').disabled = saving || !active || active.cursor >= active.snapshots.length - 1
  btn('cancel').hidden = !dirty
  btn('cancel').disabled = saving
  btn('save').disabled = saving || !dirty || !valid
}

function sync() {
  const { selected, copies } = session.state
  const index = copies.findIndex(item => item.id === selected)
  const active = copies[index]
  choose.replaceChildren(new Option('Master', 'master'))
  copies.forEach((item, i) => choose.add(new Option('Copy ' + (i + 1), item.id)))
  choose.value = selected
  element('title').textContent = active ? 'Edit copy ' + (index + 1) : 'Original master'
  element('badge').textContent = active ? (active.cursor ? 'Edit ' + active.cursor : 'Initial copy') : 'Read only'
  element('help').textContent = active ? 'Change the front text or palette. The master and layout stay locked.'
    : 'Make independent copies to try different headlines and colors.'
  const { fields } = current(session.state)
  for (const name of names) element<HTMLInputElement | HTMLSelectElement>(name).value = fields[name]
  inspect()
}

function inspect() {
  const saved = current(session.state)
  const read = (id: string) => element<HTMLInputElement | HTMLSelectElement>(id).value
  dirty = names.some(name => read(name) !== saved.fields[name])
  for (const name of names) {
    element(name).removeAttribute('aria-invalid')
    element(name).removeAttribute('aria-describedby')
  }
  status.classList.remove('problem')
  try {
    const fields: Fields = { business: read('business'), headline: read('headline'),
      service: read('service'), phone: read('phone'), palette: palette.value as Fields['palette'] }
    const result = dirty ? previewEdit(session.state.selected, fields, saved.document.updatedAt) : undefined
    preview = result?.snapshot ?? saved
    showingSaved = false
    valid = !result?.spacing
    const lines = preview.document.pages.front.filter(el => el.name.startsWith('Headline ')).length
    status.textContent = (dirty ? 'Unsaved preview' : session.state.selected === 'master' ? 'Protected' : 'Saved locally')
      + ' · Headline fits ' + (lines === 1 ? 'one line' : 'two lines')
    if (result?.spacing) {
      const field = result.spacing
      const label = { business: 'business name', headline: 'headline', service: 'service message' }[field]
      element(field).setAttribute('aria-describedby', 'status')
      status.textContent = fields[field] === preview.fields[field] + ' '
        ? 'Continue typing or remove the final space to save.'
        : 'Remove extra spaces in the ' + label + ' to save.'
    }
  } catch (error) {
    if (!(error instanceof FieldError)) throw error
    valid = false
    preview = saved
    showingSaved = true
    element(error.field).setAttribute('aria-invalid', 'true')
    element(error.field).setAttribute('aria-describedby', 'status')
    status.classList.add('problem')
    status.textContent = error.message
  }
  updateButtons()
  render()
}

function warn(error: unknown) {
  message.hidden = false
  message.textContent = error instanceof Error ? error.message : 'Local storage is unavailable. No changes were saved.'
}

async function run(action: Action) {
  if (saving || !valid || (dirty && action.type !== 'save')) return
  saving = true
  updateButtons()
  try {
    const result = await navigator.locks.request(storageKey, () => commit(localStorage, session, action))
    session = result
    message.hidden = true
    face = 'front'
    sync()
  } catch (error) {
    choose.value = session.state.selected
    warn(error)
  } finally {
    saving = false
    updateButtons()
  }
}

form.addEventListener('submit', event => {
  event.preventDefault()
  if (dirty && valid) void run({ type: 'save', fields: preview.fields })
})
try {
  if (!navigator.locks) throw Error('Use a browser with local locking support to protect saved work.')
  session = openLocal(localStorage)
  sync()
  controls.oninput = () => { face = 'front'; inspect() }
  choose.onchange = () => void run({ type: 'select', id: choose.value })
  btn('copy').onclick = () => void run({ type: session.state.copies.length ? 'duplicate' : 'start' })
  btn('undo').onclick = () => void run({ type: 'undo' })
  btn('redo').onclick = () => void run({ type: 'redo' })
  btn('cancel').onclick = sync
  btn('front').onclick = () => { face = 'front'; render() }
  btn('back').onclick = () => { face = 'back'; render() }
  input('guides').onchange = render
  window.addEventListener('storage', event => {
    if (event.key === storageKey || event.key === null) warn(Error('Another tab changed this session. Copy any unsaved text before reloading.'))
  })
  window.addEventListener('beforeunload', event => {
    if (dirty || saving) { event.preventDefault(); event.returnValue = true }
  })
} catch (error) {
  element('help').textContent = 'Editing is paused to protect local work.'
  controls.disabled = btn('copy').disabled = choose.disabled = true
  warn(error)
}
