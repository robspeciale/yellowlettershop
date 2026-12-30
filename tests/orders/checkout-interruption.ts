// This helper runs after the isolated checkout installs its local services.
import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { NextRequest } from 'next/server'

type Row = Record<string, unknown>
type Stage = 'preview' | 'reserve' | 'customer' | 'intent' | 'card' | 'confirm' | 'submit'

export function checkoutInterruption(owner: string) {
  let active: { stage: Stage; controller: AbortController } | undefined
  function pause(stage: Stage) {
    if (stage === active?.stage) active.controller.abort()
  }

  const endpoint: Record<Stage, string> = {
    preview:'orders/proof/approve', reserve:'payments/intent', customer:'payments/intent', intent:'payments/intent',
    card:'payments/authorize', confirm:'payments/authorize', submit:'orders/submit',
  }
  async function send(stage: Stage, body: Row, mismatch = false) {
    assert.ok(!active)
    const path = endpoint[stage]
    const api = await import('../../app/api/' + path + '/route')
    const controller = new AbortController()
    if (!mismatch) active = { stage, controller }
    try {
      const request = new NextRequest('http://localhost/api/' + path, {
        method:'POST', body:JSON.stringify(body), signal:controller.signal,
        headers:{ 'X-YLS-Viewer':mismatch ? randomUUID() : owner },
      })
      const result = await api.POST(request, {})
      assert.equal(controller.signal.aborted, !mismatch, 'Expected interruption at ' + stage)
      assert.equal(result.status, 409, stage)
      assert.equal(result.headers.get('Cache-Control'), 'private, no-store')
      assert.deepEqual(await result.json(), { error: mismatch ? 'Open this mailing again.' : 'Review interrupted.' })
    } finally { active = undefined }
  }

  return { pause, send }
}
