import { strict as assert } from 'node:assert'
import { describe, it } from 'mocha'
import { getMailingList, getMailingListRecords, getMailingLists } from '@/lib/supabase/mailing-lists'

// Exercise the installed Supabase query builder without a database or a user session.
async function captureReads(read: () => Promise<unknown>, missingTags = false) {
  const requests: URL[] = []
  const previous = {
    NEXT_PUBLIC_SUPABASE_URL: process.env.NEXT_PUBLIC_SUPABASE_URL,
    NEXT_PUBLIC_SUPABASE_ANON_KEY: process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY,
  }
  const original = globalThis.fetch
  try {
    process.env.NEXT_PUBLIC_SUPABASE_URL = 'https://lists.invalid'
    process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY = 'local-test'
    globalThis.fetch = async input => {
      const url = new URL(input instanceof Request ? input.url : input.toString())
      requests.push(url)
      if (missingTags && requests.length === 1) {
        return Response.json({ message: 'Missing relationship mailing_list_tags' }, { status: 400 })
      }
      return Response.json(url.searchParams.has('id') ? { id: 'saved' } : [], {
        headers: { 'content-range': '*/0' },
      })
    }
    await read()
    return requests.map(url => url.searchParams)
  } finally {
    globalThis.fetch = original
    for (const [name, value] of Object.entries(previous)) {
      if (value === undefined) delete process.env[name]
      else process.env[name] = value
    }
  }
}

describe('Published mailing lists', () => {
  it('filters both the list picker and its missing-tag fallback', async () => {
    const requests = await captureReads(() => getMailingLists(), true)
    assert.equal(requests.length, 2)
    for (const params of requests) {
      assert.equal(params.get('is_active'), 'eq.true')
      assert.equal(params.get('metadata->orderUploadStage'), 'is.null')
    }
  })

  it('requires an active list when reloading by ID', async () => {
    const [params] = await captureReads(() => getMailingList('saved'))
    assert.equal(params.get('id'), 'eq.saved')
    assert.equal(params.get('metadata->orderUploadStage'), 'is.null')
    assert.equal(params.get('is_active'), 'eq.true')
  })

  it('limits browsing and counts to records in active lists without filtering out opt-outs', async () => {
    for (const list of [undefined, 'saved']) {
      const [params] = await captureReads(() => getMailingListRecords(list))
      assert.match(params.get('select') ?? '', /mailing_lists!inner\(\)/)
      assert.doesNotMatch(params.get('select') ?? '', /record_tags/)
      assert.equal(params.get('mailing_lists.is_active'), 'eq.true')
      assert.equal(params.get('mailing_lists.metadata->orderUploadStage'), 'is.null')
      assert.equal(params.get('mailing_list_id'), list ? 'eq.saved' : null)
      assert.equal(params.has('status'), false)
      assert.equal(params.get('order'), 'created_at.desc,id.desc')
    }
  })
})
