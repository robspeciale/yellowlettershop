import { strict as assert } from 'node:assert'
import { JSDOM } from 'jsdom'
import sharp from 'sharp'
import { alice } from '../tags/examples'
import { stub, TransferTest } from '../media/transfer-examples'

type Session = { user: { id: string }; access_token: string }
const login = (id: string): Session => ({ user: { id }, access_token: 'demo-' + id })

export async function simulatedEditor() {
  const db = new TransferTest()
  await db.start()
  const { local } = db
  const dom = new JSDOM('<!doctype html><body></body>', {
    url: 'http://127.0.0.1:3010/design/customize', pretendToBeVisual: true,
  })
  const win = dom.window
  for (const key of ['localStorage', 'document', 'window', 'Element', 'DocumentFragment', 'NodeFilter', 'HTMLSelectElement',
    'HTMLElement', 'HTMLInputElement', 'HTMLTextAreaElement', 'Event', 'Node', 'MutationObserver',
    'getComputedStyle', 'requestAnimationFrame', 'cancelAnimationFrame', 'CustomEvent', 'MouseEvent'] as const) {
    Object.defineProperty(globalThis, key, { configurable: true, value: win[key] })
  }
  let session: Session | null = login(alice)
  const listeners = new Set<(event: string, session: Session | null) => void>()
  let sessionCheck: (() => Promise<void>) | undefined
  const auth = {
    getUser: async () => ({ data: { user: session?.user ?? null } }),
    getSession: async () => {
      if (sessionCheck) await sessionCheck()
      return { data:{ session } }
    },
    onAuthStateChange(fn: (event: string, s: Session | null) => void) {
      listeners.add(fn)
      return { data: { subscription: { unsubscribe() { listeners.delete(fn) } } } }
    },
  }
  const redirects: string[] = []
  const router = { replace(url: string) { redirects.push(url) } }
  stub('@/utils/supabase/client', { createClient: () => ({ auth }) })
  stub('next/navigation', { useRouter: () => router, useSearchParams: () => new URLSearchParams(win.location.search) })
  const { createElement: h } = await import('react')
  const { act, render, fireEvent, cleanup } = await import('@testing-library/react/pure')

  // Node exercises the real React surfaces without loading browser styles.
  require.extensions['.css'] = () => {}
  const urls = new Map<string, Blob>()
  let count = 0, decodeFailed = false
  URL.createObjectURL = blob => {
    assert.ok(blob instanceof Blob)
    const url = 'blob:example-' + ++count
    urls.set(url, blob)
    return url
  }
  URL.revokeObjectURL = value => { assert.ok(urls.delete(value)) }
  // Simulate the image element's lifecycle while decoding the real pixels
  // from the original PNG or JPEG. The DOM fixture performs no networking.
  class Probe {
    naturalWidth = 0
    naturalHeight = 0
    onload?: () => void
    onerror?: () => void
    removeAttribute() { this.onload = this.onerror = undefined }
    set src(url: string) {
      const blob = urls.get(url)
      if (!blob || decodeFailed) {
        queueMicrotask(() => this.onerror?.())
        return
      }
      void blob.arrayBuffer().then(bytes => sharp(Buffer.from(bytes)).autoOrient().png()
        .toBuffer({ resolveWithObject: true })).then(({ info }) => {
        this.naturalWidth = info.width
        this.naturalHeight = info.height
        this.onload?.()
      }).catch(() => this.onerror?.())
    }
  }
  Object.assign(globalThis, { Image: Probe, ResizeObserver: class { observe() {} unobserve() {} disconnect() {} } })

  const body = () => document.body.textContent ?? ''
  const silentChange = (id: string | null) => {
    local.viewer = id
    session = id ? login(id) : null
  }
  const changeUser = (id: string | null) => act(async () => {
    silentChange(id)
    for (const fn of listeners) fn(id ? 'SIGNED_IN' : 'SIGNED_OUT', session)
  })
  const visible = (show: boolean) => act(async () => {
    Object.defineProperty(document, 'hidden', { configurable: true, value: !show })
    document.dispatchEvent(new win.Event('visibilitychange'))
  })
  const wait = async (condition: () => boolean) => {
    const limit = Date.now() + 8000
    while (!condition() && Date.now() < limit) {
      await act(async () => { await new Promise(resolve => setTimeout(resolve, 10)) })
    }
    assert.ok(condition(), 'Timed out waiting for ' + String(condition) + ' in ' + body().slice(-300))
  }

  return {
    db, local, dom, h, act, render, fireEvent, cleanup, urls, listeners, body, wait, redirects, visible, changeUser, silentChange,
    onSession(check?: () => Promise<void>) { sessionCheck = check },
    failDecoding(failed: boolean) { decodeFailed = failed },
  }
}
