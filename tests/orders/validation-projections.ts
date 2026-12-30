// Only imported by the isolated validation fixture after all transports are replaced.
import { strict as assert } from 'node:assert'
import { NextRequest } from 'next/server'
import { viewerHeader } from '@/lib/orders/history-page'

type Endpoint = 'status' | 'report' | 'recipients'

export async function createProjectionCheck(
  owner: string, other: string, jobId: string, calls: string[], link: { draftId: string; revision: string },
) {
  const status = await import('@/app/api/accuzip/status/[jobId]/route')
  const report = await import('@/app/api/accuzip/report/[jobId]/route')
  const recipients = await import('@/app/api/designer/recipients/route')
  async function read(
    endpoint: Endpoint, expected: number,
    options: { viewer?: string; user?: string; id?: string; query?: string; abort?: boolean
      search?: string; draftId?: string; revision?: string; legacy?: boolean } = {},
  ) {
    const { user = owner, viewer = user, id = jobId, query = '', abort = false } = options
    const headers = { authorization: 'Bearer ' + user, [viewerHeader]: viewer }
    const post = endpoint === 'recipients' && !options.legacy
    const queryBody = { kind: 'order', jobId: id, search: options.search ?? '',
      draftId: options.draftId ?? link.draftId, revision: options.revision ?? link.revision }
    const address = endpoint === 'recipients' ? '/designer/recipients' + query : '/accuzip/' + endpoint + '/' + id
    const signal = new AbortController()
    if (abort) signal.abort()
    const request = new NextRequest('http://localhost/api' + address, {
      headers, signal: signal.signal, ...(post ? { method: 'POST', body: JSON.stringify(queryBody) } : {}),
    })
    const before = calls.length
    const context = { params: Promise.resolve({ jobId: id }) }
    const response = post ? await recipients.POST(request, context) :
      await (endpoint === 'status' ? status : endpoint === 'report' ? report : recipients).GET(request, context)
    assert.equal(response.status, expected, endpoint + ' response')
    assert.equal(response.headers.get('cache-control'), 'private, no-store')
    assert.equal(response.headers.get('content-disposition'), null)
    assert.match(response.headers.get('content-type') ?? '', /application\/json/)
    if (endpoint === 'report' || user === 'signed-out' || viewer !== user || abort || expected === 400 || options.legacy) {
      assert.equal(calls.length, before, 'no database read')
    }
    const raw = await response.text()
    assert.doesNotMatch(raw, /private diagnostic|private warning|private failure|validation_errors|records_data|validated_records|user_id/)
    if (endpoint === 'recipients') assert.doesNotMatch(raw, /private-phone|@|addressValidation|manualRecords/)
    if (endpoint !== 'recipients' || expected !== 200) {
      assert.doesNotMatch(raw, /private-phone|@|Example Ave|01234|Fictional|Neighbor/)
    }
    if (expected === 200) assert.equal(response.headers.get(viewerHeader), 'matched')
    const body = JSON.parse(raw)
    if (expected >= 400) assert.deepEqual(Object.keys(body), ['error'])
    return body
  }

  for (const endpoint of ['status', 'report', 'recipients'] as const) {
    await read(endpoint, 401, { user: 'signed-out' })
    await read(endpoint, 409, { viewer: other })
    await read(endpoint, 409, { abort: true })
  }
  const retired = await read('report', 410)
  assert.deepEqual(await read('report', 410, { user: other }), retired)
  assert.deepEqual(await read('report', 410, { id: 'unknown' }), retired)
  for (const endpoint of ['status', 'recipients'] as const) {
    await read(endpoint, 400, { id: 'invalid' })
    await read(endpoint, 404, { user: other })
  }
  for (const query of ['&kind=records', '&jobId=' + jobId, '&listId=' + jobId, '&limit=1000']) {
    await read('recipients', 400, { query: '?kind=order' + query })
  }
  await read('recipients', 400, { search: 'x'.repeat(201) })
  await read('recipients', 409, { legacy: true, query: '?kind=order&jobId=' + jobId })
  await read('recipients', 409, { legacy: true, query: '?search=sample' })
  return read
}
