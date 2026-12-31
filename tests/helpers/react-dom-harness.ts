import { act, type ReactNode } from 'react'
import { createRoot } from 'react-dom/client'
import { JSDOM } from 'jsdom'

/** Each test restores DOM globals and unmounts effects before closing its fake page. */
export function createReactDomHarness() {
  const dom = new JSDOM('<!doctype html><div id="test-root"></div>', {
    url: 'https://example.test/',
  })
  const replacements: Record<string, unknown> = {
    window: dom.window,
    document: dom.window.document,
    navigator: dom.window.navigator,
    HTMLElement: dom.window.HTMLElement,
    Node: dom.window.Node,
    IS_REACT_ACT_ENVIRONMENT: true,
  }
  const originals = new Map(Object.keys(replacements).map(key => [
    key, Object.getOwnPropertyDescriptor(globalThis, key),
  ]))
  for (const [key, value] of Object.entries(replacements)) {
    Object.defineProperty(globalThis, key, { configurable: true, writable: true, value })
  }
  const container = dom.window.document.getElementById('test-root')!
  const root = createRoot(container)

  return {
    container,
    render(node: ReactNode) {
      act(() => root.render(node))
    },
    click(selector: string) {
      const button = container.querySelector<HTMLElement>(selector)
      if (!button) throw new Error(`Missing test control: ${selector}`)
      act(() => button.click())
    },
    dispose() {
      try {
        act(() => root.unmount())
      } finally {
        dom.window.close()
        for (const [key, descriptor] of originals) {
          if (descriptor) Object.defineProperty(globalThis, key, descriptor)
          else Reflect.deleteProperty(globalThis, key)
        }
      }
    },
  }
}
