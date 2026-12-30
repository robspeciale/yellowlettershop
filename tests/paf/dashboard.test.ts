import { strict as assert } from 'node:assert'
import { mock } from 'node:test'
import { JSDOM } from 'jsdom'
import { describe, it } from 'mocha'
import { createElement } from 'react'
import type { StaffQueue, StaffRow } from '@/lib/paf/contract'

const ready: StaffRow = {
  ref: 'fc508732-778a-4440-9489-c95a2a912492', revision: 2, status: 'ready', app: 'tessaras', scope: 'workspace-a',
  details: {
    company: 'Example Grove', firstName: 'Robin', lastName: 'Example', title: 'Director',
    email: 'robin@example.invalid', phone: '202-555-0176', naics: '111110', street: '42 Example St',
    city: 'Example City', state: 'VA', zip: '22000',
  },
  supplier: 'supplier-a', assignee: null, sentAt: null, lastCheck: null, expiresAt: null,
  reason: null, nextAction: 'Claim this request.', actions: ['claim'],
}
const pending: StaffRow = {
  ...ready, ref: 'd03eed32-6b0c-4216-802b-6a0b5be86552', scope: 'team-b', app: 'yls',
  supplier: 'supplier-b', details: null, status: 'pending', assignee: 'staff-b', sentAt: '2026-12-19T10:30:00.000Z',
  nextAction: 'Check the pending request.', actions: ['check', 'approve'],
}
const queue = (rows: StaffRow[], paused = false): StaffQueue => ({ actor: 'staff-a', rows, paused })

async function mount(replies: Response[], run: (view: import('@testing-library/react').RenderResult,
  click: (name: string) => void, sends: unknown[], change: (label: string, value: string) => void) => Promise<void>) {
  const dom = new JSDOM('<!doctype html><body></body>', { url: 'http://localhost:3010' })
  const globals = ['window', 'document', 'Node', 'HTMLElement', 'HTMLInputElement', 'MutationObserver', 'getComputedStyle'] as const
  const original = Object.getOwnPropertyDescriptors(globalThis)
  const sends: unknown[] = []
  const paths: string[] = []
  const request = mock.method(globalThis, 'fetch', async (path: string, options: RequestInit) => {
    paths.push(path)
    if (options.method === 'POST') sends.push(JSON.parse(String(options.body)))
    return replies.shift()
  })
  try {
    for (const key of globals) Object.defineProperty(globalThis, key, { configurable: true, value: dom.window[key] })
    const { render, fireEvent } = await import('@testing-library/react/pure')
    const { PafDashboard } = await import('@/components/admin/paf/dashboard')
    const view = render(createElement(PafDashboard))
    try {
      const click = (name: string) => fireEvent.click(view.getByRole('button', { name }))
      const change = (label: string, value: string) => fireEvent.change(view.getByLabelText(label), { target: { value } })
      await run(view, click, sends, change)
      assert(paths.every(path => path === '/api/admin/paf'))
      assert.equal(replies.length, 0)
    } finally {
      view.unmount()
    }
  } finally {
    request.mock.restore()
    dom.window.close()
    for (const key of globals) {
      if (original[key]) Object.defineProperty(globalThis, key, original[key])
      else Reflect.deleteProperty(globalThis, key)
    }
  }
}

describe('Local PAF dashboard', () => {
  it('uses only current server actions for owner linking, workstation claims and uncertain sends', async () => {
    const steps: StaffRow[] = [
      { ...ready, revision: 1, status: 'needs_details', actions: ['link'] },
      ready,
      { ...ready, revision: 3, assignee: 'staff-a', actions: ['begin'] },
      { ...ready, revision: 4, status: 'review', actions: ['sent', 'uncertain'] },
      { ...ready, revision: 5, status: 'review', reason: 'Check the original request.', actions: ['resolve'] },
      { ...ready, revision: 6, status: 'pending', nextAction: 'Waiting for owner approval.', actions: ['check'] },
    ]
    await mount(steps.map(row => Response.json(queue([row]))), async (view, click, sends) => {
      await view.findByText('Verify owner and link')
      click('Verify owner and link')
      click('Confirm')
      await view.findByText('Assign to me')
      click('Assign to me')
      await view.findByText('Start simulated send')
      click('Start simulated send')
      click('Confirm')
      await view.findByText('Flag uncertain send')
      click('Flag uncertain send')
      await view.findByText('Check the original request.')
      assert.equal(view.queryByText('Start simulated send'), null)
      assert.equal(view.queryByText('Mark as sent'), null)
      click('Confirm existing request')
      click('Confirm')
      await view.findByText('Waiting for owner approval.')
      assert.deepEqual(sends, ['link', 'claim', 'begin', 'uncertain', 'resolve'].map((action, i) =>
        ({ ref: ready.ref, revision: i + 1, action })))
    })
  })

  it('explains the hold before starting an early renewal', async () => {
    const verified: StaffRow = { ...ready, status: 'verified', actions: ['renew','withdraw'] }
    await mount([Response.json(queue([verified])), Response.json(queue([{...ready,revision:3}]))], async (view,click,sends)=>{
      await view.findByText('Start renewal')
      click('Start renewal')
      assert.ok(view.getByText(/unused days/i))
      click('Cancel')
      assert.equal(sends.length,0)
      click('Start renewal')
      click('Confirm')
      await view.findByText('Assign to me')
      assert.deepEqual(sends,[{ref:ready.ref,revision:ready.revision,action:'renew'}])
    })
  })

  it('filters the queue, confirms an action and keeps the same request selected through status changes', async () => {
    const verified: StaffRow = { ...pending, status: 'verified', revision: 3, nextAction: 'No action needed.', actions: ['withdraw'] }
    await mount([Response.json(queue([ready,pending])), Response.json(queue([ready,verified]))], async (view, click, sends, change) => {
      await view.findByText('robin@example.invalid')
      assert.ok(view.getByText('Local simulation'))
      assert.ok(view.getByText('Tessaras · workspace-a · supplier-a · Revision 2'))
      change('Filter by status', 'expired')
      assert.ok(view.getByText('No matching requests'))
      click('Clear filters')
      change('Filter by status', 'pending')
      assert.equal(view.queryByText('robin@example.invalid'), null)
      assert.ok(view.getByText('Check the pending request.'))
      assert.ok(view.getByText('YLS · team-b · supplier-b · Revision 2'))
      click('Record verified approval')
      assert.ok(view.getByText(/transaction ID alone is insufficient/))
      click('Cancel')
      assert.equal(sends.length, 0)
      click('Record verified approval')
      click('Confirm')
      await view.findByText('Local review saved.')
      assert.ok(view.getByText('No action needed.'))
      assert.deepEqual(sends, [{ ref: pending.ref, revision: 2, action: 'approve' }])
      click('Withdraw approval')
      assert.ok(view.getByText(/blocks every linked workspace/))
      click('Cancel')
      assert.equal(sends.length, 1)
    })
  })

  it('locks stale and uncertain responses, never retries a submission, and prevents edits while paused', async () => {
    const initial = () => Response.json(queue([ready]))
    await mount([initial(), new Response(null, { status: 409 }), initial(), new Response(null, { status: 503 }),
      Response.json(queue([ready], true)), Response.json(queue([]))], async (view, click, sends) => {
      await view.findByText('Assign to me')
      click('Assign to me')
      await view.findByText(/This request changed/)
      assert.equal(view.queryByText('Assign to me'), null)
      click('Reload')
      await view.findByText('Assign to me')
      click('Assign to me')
      await view.findByText(/Save result unknown/)
      assert.equal(view.queryByText('Assign to me'), null)
      click('Reload')
      await view.findByText(/Review paused/)
      assert.equal(view.queryByText('Assign to me'), null)
      click('Reload')
      await view.findByText('No requests yet')
      assert.equal(sends.length, 2)
    })
  })

  it('clears unauthorized data and rejects unexpected supplier fields', async () => {
    await mount([Response.json(queue([ready])), new Response(null, { status: 403 }),
      Response.json(queue([{ ...ready, pafId: 'synthetic-id' } as StaffRow]))], async (view, click, sends) => {
      await view.findByText('robin@example.invalid')
      click('Reload')
      await view.findByText(/cannot review these requests/)
      assert.equal(view.queryByText('robin@example.invalid'), null)
      click('Reload')
      await view.findByText(/Cannot verify the local queue/)
      assert.equal(view.queryByText('robin@example.invalid'), null)
      assert.equal(view.queryByText('synthetic-id'), null)
      assert.equal(sends.length, 0)
    })
  })
})
