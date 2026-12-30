import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { JSDOM } from 'jsdom'
import { describe, it } from 'mocha'

if (require.main === module) {
  void run().catch(error => { console.error(String(error).slice(0, 320)); process.exitCode = 1 })
} else {
  describe('Standalone list controls', () => {
    it('keeps the order link and prevents false saves through all seven dialog paths', function () {
      this.timeout(120000)
      const result = execFileSync(process.execPath, ['-r', './tests/setup/register.js', __filename], {
        timeout: 110000, windowsHide: true, stdio: 'pipe', encoding: 'utf8',
      })
      assert.match(result, /Verified standalone dialogs/)
    })
  })
}

async function run() {
  const dom = new JSDOM('<body></body>', { url: 'http://127.0.0.1:3010/', pretendToBeVisual: true })
  const win = dom.window
  for (const key of ['window','self','document','HTMLElement','Element','HTMLInputElement','MutationObserver',
    'Node','Event','CustomEvent','NodeFilter','DocumentFragment','getComputedStyle','requestAnimationFrame',
    'cancelAnimationFrame','localStorage','sessionStorage'] as const) {
    Object.defineProperty(globalThis, key, { configurable: true, value: win[key] })
  }
  Object.defineProperty(win.HTMLCanvasElement.prototype, 'getContext', { value: () => null })
  let requests = 0
  globalThis.fetch = async () => { requests++; throw Error('No networking in this rehearsal') }
  const { createElement } = await import('react')
  const { render, fireEvent, cleanup, within } = await import('@testing-library/react/pure')
  const { ListExample } = await import('./standalone-list-client')
  try {
    const id = randomUUID()
    const view = render(createElement(ListExample, { id }))
    assert.ok(view.getByText('Campaigns'))
    assert.ok(view.getByText('Records'))
    assert.equal(view.getByRole('button', { name: 'No campaigns shown' }).textContent, 'None shown')
    const checkNoSaves = () => {
      assert.equal(view.queryByRole('button', { name: /^(Edit|Upload List|Add List|Add Record|Save Changes)$/i }), null)
      assert.ok(view.getByText(/file imports and list settings are paused/))
      assert.ok(view.getByText('Unexpected actions · 0'))
      assert.equal(requests, 0)
    }
    checkNoSaves()
    const name = 'Fictional list ' + id.slice(0, 8)
    assert.ok(view.getByRole('button', { name }))
    assert.equal(view.queryByRole('button', { name: 'Delete list ' + name }), null)
    assert.equal(view.queryByRole('button', { name: 'Deduplicate ' + name }), null)
    assert.ok(view.getByRole('button', { name: 'Rename ' + name }))
    assert.ok(view.getByRole('button', { name: 'Version history for ' + name }))
    assert.equal(view.queryByRole('button', { name: 'Data Operations' }), null)
    assert.ok(view.getByText('Bulk edits are paused.'))
    assert.ok(view.getByRole('button', { name: 'Table Settings' }))
    assert.ok(view.getByText('Saved example tag'))
    assert.equal(view.queryByRole('button', { name: 'Add tag' }), null)
    fireEvent.click(view.getByRole('button', { name: 'View records in ' + name }))
    assert.equal(view.getByRole('link', { name: 'Create Order' }).getAttribute('href'),
      '/orders/new?listId=' + id + '&source=mailing_list_manager')
    checkNoSaves()
    fireEvent.keyDown(view.getByRole('button', { name: 'Add tag' }), { key: 'Enter' })
    assert.equal(view.getAllByRole('menuitem').length, 1)
    fireEvent.click(view.getByRole('menuitem', { name: 'Existing example tag' }))
    assert.ok(view.getByText('Existing tag selected locally'))
    checkNoSaves()
    fireEvent.click(view.getByRole('button', { name: 'View Lists' }))
    for (const option of ['Create list', 'Add record', 'List settings', 'CSV import', 'Delete', 'Deduplicate']) {
      fireEvent.click(view.getByRole('button', { name: 'Try ' + option }))
      const dialog = view.getByRole('dialog', { name: 'This option is paused' })
      assert.ok(dialog.hasAttribute('aria-describedby'))
      assert.equal(dialog.querySelector('input, textarea, form, select, [contenteditable]'), null)
      assert.ok(!dialog.textContent?.includes(id.slice(0, 8)))
      assert.deepEqual(within(dialog).getAllByRole('button').map(button => button.textContent), ['Go back', 'Close'])
      fireEvent.click(within(dialog).getByRole('button', { name: 'Go back' }))
      assert.equal(view.queryByRole('dialog'), null)
      checkNoSaves()
    }
    fireEvent.click(view.getByRole('button', { name: 'Try Restore' }))
    const history = view.getByRole('dialog', { name: 'Version history' })
    assert.ok(history.hasAttribute('aria-describedby'))
    assert.match(history.textContent ?? '', /could not verify/)
    assert.ok(!history.textContent?.includes(id.slice(0, 8)))
    assert.doesNotMatch(history.textContent ?? '', /1234/)
    assert.deepEqual(within(history).getAllByRole('button').map(button => button.textContent), ['Done', 'Close'])
    fireEvent.click(within(history).getByRole('button', { name: 'Done' }))
    checkNoSaves()
    for (const option of ['Create list', 'Add record', 'List settings', 'CSV import', 'Delete', 'Deduplicate', 'Restore']) {
      fireEvent.click(view.getByRole('button', { name: 'Try ' + option }))
      fireEvent.keyDown(view.getByRole('dialog'), { key: 'Escape', code: 'Escape' })
      assert.equal(view.queryByRole('dialog'), null)
      checkNoSaves()
    }
    cleanup()
    const { MobileListCard } = await import('@/components/mailing-list-manager/mobile-list-card')
    const { MobileRecordCard } = await import('@/components/mailing-list-manager/mobile-record-card')
    const denied = () => assert.fail('An older card must not change list data')
    const tags = [{ id: randomUUID(), name: 'Sample tag' }]
    const card = render(createElement(MobileListCard, {
      list: { id, name, createdAt: '2026-01-01', recordCount: 1, campaigns: [], tags },
      onEdit: denied, onDelete: denied, onUseInOrder: denied, onNameEdit: denied, onAddTag: denied, onRemoveTag: denied,
    }))
    fireEvent.click(card.getByRole('button', { name: 'Expand' }))
    fireEvent.click(card.getByText(name))
    assert.equal(card.queryByRole('textbox'), null)
    assert.equal(card.queryByRole('button', { name: /delete|edit|add tag|remove/i }), null)
    assert.ok(card.getByRole('button', { name: 'Use in Order' }))
    assert.ok(card.getByText('Sample tag'))
    cleanup()
    for (const status of ['doNotContact', 'returnedMail', 'active', 'review'] as const) {
      const contact = render(createElement(MobileRecordCard, {
        record: { id: randomUUID(), firstName: 'Cedar', listId: id, status, address: '7 Sample St', addressLine2: 'Unit 16', tags },
        onDelete: denied, onAddTag: denied, onRemoveTag: denied, onUpdateStatus: denied, onFieldEdit: denied,
        isSelected: false, onToggleSelect: denied,
      }))
      assert.equal(contact.queryByRole('button'), null)
      assert.equal(Boolean(contact.queryByRole('checkbox')), status === 'active')
      fireEvent.click(contact.getByText('Cedar'))
      assert.ok(contact.getByText('7 Sample St Unit 16'))
      assert.ok(contact.getByText('Sample tag'))
      assert.ok(contact.getByText(({ doNotContact: 'Do Not Contact', returnedMail: 'Returned Mail',
        active: 'Active', review: 'Status needs review' })[status]))
      cleanup()
    }
    assert.equal(requests, 0)
    console.log('Verified standalone dialogs, saved list and order link with zero requests')
  } finally {
    cleanup()
    win.close()
  }
}
