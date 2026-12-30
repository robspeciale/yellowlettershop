import { strict as assert } from 'node:assert'
import type { DesignElement, TextDesignElement } from '@/types/designer'
import { layoutText } from '@/components/designer/text-layout'
import { simulatedEditor } from './placement-exercise'

async function run() {
  const { h, render, fireEvent, cleanup, dom, act, db } = await simulatedEditor()
  const { RenderElement } = await import('@/components/designer/canvas/render-element')
  const { TextInspector } = await import('@/components/designer/inspector/panels/text-inspector')
  const { DESIGNER_FONTS } = await import('@/components/designer/designer-fonts')
  const copy: TextDesignElement = {
    type: 'text', id: 'test', name: 'Message', content: 'Top\n\nBottom', x: 100, y: 80, width: 300, height: 110,
    fontSize: 20, fontFamily: 'times', fontStyle: 'italic', fontWeight: 'bold', textAlign: 'right', zIndex: 0,
  }
  const changes: string[] = []
  let finished = 0
  const display = (item: TextDesignElement, editing = false, pilot = false) => h(RenderElement, {
    element: item, fonts: DESIGNER_FONTS, editing, pilot,
    onEdit() {}, onFinishEdit() { finished++ },
    onUpdate(delta: Partial<DesignElement>) { if ('content' in delta && delta.content) changes.push(delta.content) },
  })
  try {
    const view = render(display(copy))
    const svg = view.getByRole('img')
    const rows = layoutText(copy, copy.content).lines
    const shown = Array.from(svg.querySelectorAll('text'))
    assert.equal(shown.length, 2)
    for (const [index, node] of shown.entries()) {
      const row = rows[index * 2]
      assert.equal(node.textContent, row.copy)
      assert.equal(Number(node.getAttribute('x')), row.x)
      assert.equal(Number(node.getAttribute('y')), row.baseline)
      assert.equal(Number(node.getAttribute('textLength')), row.width)
      assert.equal(row.x + row.width, copy.width - 4)
    }
    view.rerender(display(copy, true))
    const box = view.getByRole('textbox')
    assert.equal(document.activeElement, box)
    const changed = 'First\nSecond\n\nFourth'
    assert.ok(box instanceof dom.window.HTMLTextAreaElement)
    const rich = '<a href="#sample">Sample</a><img alt="sample">'
    await act(async () => {
      fireEvent.paste(box, { clipboardData: { getData: (type: string) => type === 'text/html' ? rich : changed } })
      fireEvent.change(box, { target: { value: changed } })
    })
    assert.equal(view.container.querySelector('a,img'), null)
    await act(async () => { fireEvent.blur(box) })
    assert.deepEqual(changes, [changed])
    assert.equal(finished, 1)
    const panel = (item: TextDesignElement) => h(TextInspector, {
      element: item, fonts: DESIGNER_FONTS,
      onUpdate(delta: Partial<TextDesignElement>) { if (delta.content) changes.push(delta.content) },
    })
    view.rerender(panel(copy))
    const input = view.getByLabelText('Text')
    assert.ok(input instanceof dom.window.HTMLTextAreaElement)
    assert.equal(input.value, copy.content)
    const updated = copy.content + ' row'
    await act(async () => { fireEvent.change(input, { target: { value: updated } }) })
    assert.equal(changes.at(-1), updated)
    const reopened = JSON.parse(JSON.stringify({ ...copy, content: changes.at(-1) }))
    view.rerender(display(reopened))
    assert.equal(view.getByRole('img').getAttribute('aria-label'), updated)
    assert.equal(view.container.querySelectorAll('text').length, 2)
    for (const item of [{ ...copy, content: 'Dear {{first_name}}' }, { ...copy, height: 8 }, { ...copy, fontFamily: 'georgia' }]) {
      view.rerender(display(item))
      assert.equal(view.queryByRole('img'), null)
      assert.equal(document.body.textContent, item.content)
    }
    view.rerender(display(copy, false, true))
    assert.equal(view.queryByRole('img'), null)
    assert.deepEqual(db.requests, [])
    console.log('Verified text layout and editing')
  } finally {
    cleanup()
    dom.window.close()
  }
}
run().catch(error => { console.error(error); process.exitCode = 1 })
