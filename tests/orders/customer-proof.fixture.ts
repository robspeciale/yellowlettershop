// Run in a separate process to keep the fake database and auth out of other tests.
import { strict as assert } from 'node:assert'
import { randomUUID, createHash } from 'node:crypto'
import { NextRequest } from 'next/server'

function stub(name: string, exports: unknown) {
  const id = require.resolve(name)
  require.cache[id] = { id, filename: id, loaded: true, exports } as NodeModule
}

async function run() {
  global.fetch = async () => { throw Error('No network in this test') }
  const owner = randomUUID()
  const id = randomUUID()
  const pdf = '%PDF-1.7\nFICTIONAL ONLY'
  const hash = createHash('sha256').update(pdf).digest('hex')
  const prefix = owner + '/proofs/order-' + id
  const legacy = prefix + '.pdf'
  const current = prefix + '-' + hash + '.pdf'
  const record = { id, created_by: owner, proof_urls: [current], metadata: { proof_sha256: hash } }
  let user: string | null = owner
  let row: typeof record | null = record
  let fail = ''
  let content = pdf
  let type = 'application/pdf'
  let queries = 0
  const paths: string[] = []
  const db = {
    from(table: string) {
      queries++
      assert.equal(table, 'orders')
      const filters: Record<string, string> = {}
      return {
        select() { return this },
        eq(k: string, v: string) { filters[k] = v; return this },
        maybeSingle() {
          assert.deepEqual(filters, { id, created_by: user })
          return { data: row, error: fail === 'database' ? Error('private detail') : null }
        },
      }
    },
    storage: { from(bucket: string) {
      assert.equal(bucket, 'design-previews')
      return { download(path: string) {
        paths.push(path)
        if (fail === 'offline') throw Error('private detail')
        return { data: new Blob([content], { type }), error: fail === 'storage' ? Error('private detail') : null }
      } }
    } },
  }
  stub('@/utils/supabase/server', { createClient: () => ({ auth: {
    getUser: () => ({ data: { user: user && { id: user } } }),
  } }) })
  stub('@/utils/supabase/service', { createClient: () => db })
  stub('@/lib/orders/generate-proof', { generateProofForOrder: () => { throw Error('Read only') } })
  stub('@/lib/orders/proof-storage', { PROOF_BUCKET: 'design-previews' })
  const { GET } = await import('@/app/api/orders/[orderId]/proof/route')
  const base = 'http://localhost/api/orders/' + id + '/proof'
  const url = base + '?revision=' + hash
  async function read(status: number, address = url) {
    const response = await GET(new NextRequest(address), {})
    assert.equal(response.status, status)
    assert.equal(response.headers.get('location'), null)
    const body = await response.text()
    if (status === 200) {
      assert.equal(response.headers.get('content-type'), 'application/pdf')
      assert.equal(response.headers.get('cache-control'), 'private, no-store')
      assert.equal(response.headers.get('cross-origin-resource-policy'), 'same-origin')
      assert.equal(body, pdf)
    } else {
      assert.ok(!body.includes(owner))
      assert.doesNotMatch(body, /private detail|%PDF|storage|proofs\//i)
    }
  }
  await read(200)
  user = randomUUID()
  await read(404) // Even an unexpected row from a privileged query must fail.
  user = null
  await read(401)
  assert.equal(queries, 2)
  user = owner
  row = null
  await read(404)
  row = { ...record, id: randomUUID() }
  await read(404)
  row = { ...record, proof_urls: [current.replace(owner, randomUUID())] }
  await read(404)
  row = record
  for (const path of [base, base.replace(id, 'bad'), url + '&revision=' + hash,
    url + '&path=other.pdf', url.replace(hash, 'b'.repeat(64)), base + '?revision=bad']) await read(404, path)
  assert.deepEqual(paths, [current])
  content += ' changed'
  await read(503)
  content = pdf
  for (fail of ['database', 'storage', 'offline']) await read(503)
  fail = ''
  row = { ...record, metadata: {} as typeof record.metadata, proof_urls: [legacy] }
  await read(404)
  await read(200, base)
  assert.equal(paths.at(-1), legacy)
  type = 'text/html'
  await read(503, base)
  type = 'application/pdf'
  content = 'not a PDF'
  await read(503, base)
  console.log('Owner-only proof reads passed')
}

run().catch(error => { console.error(error); process.exitCode = 1 })
