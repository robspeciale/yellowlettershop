import { strict as assert } from 'node:assert'
import type { DesignerDocument, TableDesignElement } from '@/types/designer'
import { tableCell, gridPath } from '@/components/designer/table-layout'
import { layoutText } from '@/components/designer/text-layout'
import { simulatedEditor } from './placement-exercise'
import { sample } from './image-samples'

async function run() {
  const { h, render, fireEvent, cleanup, dom, act, db } = await simulatedEditor()
  const { useState } = await import('react')
  const { useDesignerShortcuts } = await import('@/hooks/use-designer-shortcuts')
  const { useDesignerHistory } = await import('@/hooks/use-designer-history')
  const { RenderElement } = await import('@/components/designer/canvas/render-element')
  const { TableInspector } = await import('@/components/designer/inspector/panels/table-inspector')
  const { DESIGNER_FONTS } = await import('@/components/designer/designer-fonts')
  const first: TableDesignElement = {
    id: 'fictional', name: 'Example', type: 'table', x: 70, y: 70, width: 300, height: 160, zIndex: 1,
    rows: 2, columns: 2, cells: [['Label', 'Value'], ['Name', '{{full_name}}']], headerRow: true,
  }
  let history!: ReturnType<typeof useDesignerHistory>
  let edits = 0
  const shortcuts: string[] = []
  function Demo() {
    useDesignerShortcuts({
      selectedElement: 'another',
      onClearSelection: () => {}, onDelete: id => shortcuts.push('delete-' + id),
      onDuplicate: id => shortcuts.push('duplicate-' + id), onNudge: id => shortcuts.push('move-' + id),
      onUndo: () => { shortcuts.push('undo') }, onRedo: () => { shortcuts.push('redo') },
    })
    history = useDesignerHistory(() => { edits++ })
    const [editing, setEditing] = useState(false)
    const doc = history.documentState
    const item = doc.pages.front[0]
    if (item?.type !== 'table') return null
    const update = (change: Partial<TableDesignElement>) => {
      history.commitDocument({ ...doc, pages: { ...doc.pages, front: [{ ...item, ...change }] } })
    }
    return h('div', null,
      h(RenderElement, {
        element: item, fonts: DESIGNER_FONTS, editing, onEdit: () => setEditing(true),
        onFinishEdit: () => setEditing(false), onUpdate: change => update(change as Partial<TableDesignElement>),
      }),
      h(TableInspector, { element: item, onUpdate: update }),
    )
  }

  try {
    const view = render(h(Demo))
    const load = async (doc: DesignerDocument) => {
      await act(async () => { history.hydrate(doc) })
    }
    const current = () => history.documentState.pages.front[0] as TableDesignElement
    const field = () => view.getByRole('textbox') as HTMLTextAreaElement
    const focus = (r: number, c: number) => view.getByRole('button', {
      name: new RegExp('^Row ' + r + ', column ' + c + ','),
    })
    await load(sample([first]))
    assert.equal(view.getAllByRole('columnheader').length, 2)
    const header = view.getAllByRole('columnheader')[0]
    const label = header.querySelector('text')!
    const spec = tableCell(first, 0, 0)
    const line = layoutText(spec, spec.content).lines[0]
    assert.equal(Number(label.getAttribute('x')), line.x)
    assert.equal(Number(label.getAttribute('y')), line.baseline)
    assert.equal(Number(label.getAttribute('textLength')), line.width)
    assert.equal(header.querySelector('svg')?.style.fontWeight, 'bold')
    assert.equal(view.getByRole('table').querySelector('path')?.getAttribute('d'), gridPath(first))
    await act(async () => { fireEvent.keyDown(focus(2, 2), { key: 'Enter' }) })
    assert.equal(document.activeElement, field())
    assert.equal(field().value, '{{full_name}}')
    assert.equal(field().getAttribute('aria-label'), 'Row 2, column 2')
    const exact = 'Hi {{first_name}}\n\nSecond line'
    await act(async () => {
      fireEvent.change(field(), { target: { value: exact } })
      fireEvent.blur(field())
    })
    assert.equal(view.queryByRole('textbox'), null)
    assert.deepEqual(current().cells, [['Label', 'Value'], ['Name', exact]])
    assert.equal(first.cells[1][1], '{{full_name}}')
    await act(async () => { fireEvent.click(view.getByText('+ Row')) })
    assert.deepEqual(current().cells[2], ['', ''])
    assert.equal(current().cells[1][1], exact)
    await act(async () => { history.handleUndo() })
    assert.equal(current().rows, 2)
    assert.equal(current().cells[1][1], exact)
    await act(async () => { history.handleUndo() })
    assert.deepEqual(current(), first)
    await act(async () => { history.handleRedo() })
    assert.equal(current().cells[1][1], exact)
    await load(JSON.parse(JSON.stringify(history.documentState)))
    assert.equal(current().cells[1][1], exact)
    await act(async () => { fireEvent.doubleClick(focus(2, 1)) })
    const before = edits
    const rich = '<a href="#fiction">Hi</a><img alt="fictional">'
    await act(async () => {
      fireEvent.change(field(), { target: { value: rich } })
      fireEvent.keyDown(field(), { key: 'Escape' })
    })
    assert.equal(view.queryByRole('textbox'), null)
    assert.equal(document.activeElement, focus(2, 1))
    await act(async () => {
      for (const key of ['Backspace', 'Delete', 'ArrowLeft', 'ArrowDown', 'd', 'z', 'y']) {
        fireEvent.keyDown(focus(2, 1), { key, ctrlKey: key.length === 1 })
      }
    })
    assert.deepEqual(shortcuts, [])
    fireEvent.keyDown(document.body, { key: 'Delete' })
    assert.deepEqual(shortcuts, ['delete-another'])
    assert.equal(current().cells[1][0], 'Name')
    assert.equal(edits, before)
    await act(async () => { fireEvent.keyDown(focus(2, 1), { key: ' ' }) })
    await act(async () => {
      fireEvent.change(field(), { target: { value: rich } })
      fireEvent.blur(field())
    })
    assert.equal(current().cells[1][0], rich)
    assert.equal(view.container.querySelector('a,img'), null)
    await act(async () => { fireEvent.click(view.getByLabelText('Header row')) })
    assert.equal(view.queryAllByRole('columnheader').length, 0)
    await act(async () => { fireEvent.click(view.getByText('+ Column')) })
    assert.equal(current().columns, 3)
    assert.deepEqual(current().cells[1], [rich, exact, ''])
    await load(sample([{ ...first, locked: true }]))
    const saved = edits
    assert.equal(view.queryAllByRole('button', { name: /^Row \d/ }).length, 0)
    await act(async () => {
      fireEvent.doubleClick(view.getAllByRole('cell')[0])
      fireEvent.click(view.getByText('+ Row'))
      fireEvent.click(view.getByLabelText('Header row'))
    })
    assert.equal(edits, saved)
    assert.equal(view.queryByRole('textbox'), null)
    await load(sample([{ ...first, rows: 1, columns: 1, cells: [['']] }]))
    for (const label of ['− Row', '− Column']) assert.ok(view.getByText(label).hasAttribute('disabled'))
    const broken = { ...first, cells: [['Label'], ['Name', 'Rin']] }
    await load(sample([broken]))
    assert.ok(view.getAllByRole('alert').every(item => item.textContent?.includes('Restore')))
    assert.deepEqual(current(), broken)
    assert.deepEqual(db.requests, [])
    console.log('Verified table editing and recovery')
  } finally {
    cleanup()
    dom.window.close()
  }
}
run().catch(error => { console.error(error); process.exitCode = 1 })
