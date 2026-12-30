import { strict as assert } from 'node:assert'
import { describe, it } from 'mocha'
import { randomUUID } from 'node:crypto'
import { v5 } from 'uuid'
import { persistUploadedList } from '@/lib/orders/persist-upload'

function sample() {
  return Object.assign(new Blob(['Name,Street\nExample,1 Test Rd\n']), {
    name: 'sample.csv', lastModified: 0, webkitRelativePath: '',
  })
}

describe('Recover a lost list confirmation', () => {
  it('keeps the same attempt through rejection, remapping and interruption for a single selected file', async () => {
    const file = sample()
    const attempts: string[] = []
    const request = async (path: string, options?: RequestInit) => {
      assert.equal(path, '/api/orders/upload-list')
      const input = JSON.parse(String(options?.body))
      attempts.push(input.uploadId)
      if (attempts.length === 1) throw new Error('No reply')
      if (attempts.length === 2) return Response.json({}, { status:409 })
      return Response.json({ mailingListId: v5('urn:yls:order-upload:' + input.uploadId, v5.URL), recordCount:1, name:file.name })
    }
    const save = (value = file, company: string | null = null) =>
      persistUploadedList(value, { address_line_1:'Street', company }, undefined, undefined, request)
    await assert.rejects(save(), /No reply/)
    await assert.rejects(save(file, 'Name'), /verify/i)
    assert.equal((await save()).recordCount, 1)
    await save(sample())
    assert.match(attempts[0], /^[a-f0-9-]{36}$/)
    assert.deepEqual(attempts.slice(0,3), Array(3).fill(attempts[0]))
    assert.notEqual(attempts[3], attempts[0])
  })

  it('links only the exact selected file confirmation after parsing the entire response', async () => {
    const first = sample(), second = sample()
    let firstId: string | undefined
    let wrong: unknown
    let controller = new AbortController()
    let cancelReading = false
    const save = (file = first) => persistUploadedList(file, { address_line_1: 'Street' }, '  New list  ',
      controller.signal, async (_, options) => {
        const input = JSON.parse(String(options?.body))
        assert.equal(input.name, 'New list')
        const id = v5('urn:yls:order-upload:' + input.uploadId, v5.URL)
        if (file === first) {
          firstId ??= id
          assert.equal(id, firstId)
        } else assert.notEqual(id, firstId)
        const good = { mailingListId: id, recordCount: 1, name: input.name }
        if (cancelReading) {
          const reply = Response.json(good)
          reply.json = async () => { controller.abort(); return good }
          return reply
        }
        if (wrong === 'invalid') return new Response('{')
        return Response.json(wrong == null ? good : { ...good, ...Object(wrong) })
      })
    assert.equal((await save()).mailingListId, firstId)
    for (wrong of [
      { mailingListId: randomUUID() }, { mailingListId: '' }, { recordCount: '1' }, { recordCount: 2 },
      { name: 'Another list' }, { name: undefined }, { rows: [{}] }, 'invalid',
    ]) await assert.rejects(save(), /does not match/)
    wrong = { mailingListId: firstId }
    await assert.rejects(save(second), /does not match/)
    wrong = undefined
    cancelReading = true
    await assert.rejects(save(), { name: 'AbortError' })
    controller = new AbortController()
    cancelReading = false
    assert.equal((await save()).mailingListId, firstId)
  })

  it('never sends a file from a closed editor after parsing finishes', async () => {
    const file = sample()
    const controller = new AbortController()
    let calls = 0
    const pending = persistUploadedList(file, {}, undefined, controller.signal,
      async () => { calls++; throw Error('Unexpected upload') })
    controller.abort()
    await assert.rejects(pending, { name:'AbortError' })
    assert.equal(calls, 0)
  })
})
