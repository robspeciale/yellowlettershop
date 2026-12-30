import { strict as assert } from 'node:assert'
import { createElement } from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { initialCriteria } from '@/app/mailing-services/build-lists/config/initialCriteria'
import { ListSourcingUnavailable } from '@/components/list-builder/unavailable'
import { useListEstimate } from '@/hooks/use-list-estimate'

describe('Paused list sourcing', () => {
  it('offers no estimate for ZIP 02108, a cleared search or a retry', async () => {
    for (const zipCodes of [['02108'], [], ['02108', '90210']]) {
      const criteria = { ...initialCriteria, geography: { ...initialCriteria.geography, zipCodes } }
      function Probe() {
        const estimate = useListEstimate(criteria, { enableRealTimeAPI: true })
        assert.equal(estimate.recordCount, null)
        assert.equal(estimate.cost, null)
        assert.equal(estimate.loading, false)
        return null
      }
      renderToStaticMarkup(createElement(Probe))
    }
  })

  it('replaces both price displays and all sourcing actions with the ordinary order link', () => {
    const html = renderToStaticMarkup(createElement(ListSourcingUnavailable))
    assert.match(html, /estimates and purchases are unavailable/)
    assert.match(html, /href="\/orders\/new"/)
    assert.doesNotMatch(html, /\$|[0-9] Records|Purchase List|Save Criteria|source=list_builder/)
  })

  it('refuses retired helpers before accessing a list, making a prediction or looking up rows', async () => {
    const criteria = Object.defineProperty({ ...initialCriteria }, 'geography', {
      get() { throw Error('Unexpected criteria read') },
    })
    const unsupported = { message: 'List estimates and purchases are unavailable.' }
    const originalFetch = globalThis.fetch
    let calls = 0
    const unexpected = async (): Promise<never> => {
      calls++
      throw Error('Unexpected supplier or storage operation')
    }
    try {
      globalThis.fetch = unexpected
      const { estimateRecordCount } = await import('@/lib/api/accuzip/count')
      const { fetchRecords } = await import('@/lib/api/accuzip/fetch')
      await assert.rejects(estimateRecordCount(criteria), unsupported)
      await assert.rejects(fetchRecords(criteria, 3, 0), unsupported)
      const api = await import('@/lib/api/accuzip-integration')
      const created = await api.createListFromAccuZIPCriteria('Fictional example', criteria, {}, {
        createMailingList: unexpected, bulkImportRecords: unexpected,
      })
      assert.deepEqual(created, {
        success: false, error: unsupported.message, listId: '', recordCount: 0, estimatedTotal: 0,
      })
      assert.deepEqual(await api.previewRecordsFromCriteria(criteria), {
        success: false, error: unsupported.message, records: [], estimatedTotal: 0,
      })
      await assert.rejects(api.fetchMoreRecordsForList('fixture', criteria), unsupported)
      await assert.rejects(api.validateListRecords('fixture', 'address', { createBackup: true, updateInvalid: true }),
        { message: 'Standalone address validation is unavailable.' })
      assert.equal(calls, 0)
    } finally {
      globalThis.fetch = originalFetch
    }
  })

  it('validates the shape of older criteria without promising a count, even on a valid search', async () => {
    const { buildCriteria, validateCriteria, criteriaTomMelissaDataFormat } = await import('@/lib/list-builder/criteria-builder')
    const cases = [
      buildCriteria({}, {}, {}),
      buildCriteria({ age_range: [25, 42] }, { zip_codes: ['02108'] }, {}),
      buildCriteria({ age_range: [55, 20] }, { states: ['MA'] }, {}),
    ]
    for (const [index, criteria] of cases.entries()) {
      const result = validateCriteria(criteria)
      assert.equal(result.isValid, index === 1)
      assert.equal('estimatedCount' in result, false)
    }
    assert.equal(criteriaTomMelissaDataFormat(cases[1]).zip_codes, '02108')
  })

  it('keeps dormant clients, services and retries offline, even when called directly', async () => {
    let requests = 0, reads = 0
    const unsupported = { message: 'List estimates and purchases are unavailable.' }
    const originalFetch = globalThis.fetch
    const unread = new Proxy({}, {
      get() { reads++; throw Error('Unnecessary private input') },
      ownKeys() { reads++; throw Error('Unnecessary personal records') },
    }) as never
    globalThis.fetch = async () => {
      requests++
      return new Response(null, { status: 503 })
    }
    try {
      const { createMelissaDataClient, MelissaDataClient } = await import('@/lib/api/melissa-data')
      const { ListBuilderService } = await import('@/lib/list-builder/list-builder-service')
      const { useListBuilder } = await import('@/hooks/use-list-builder')
      let tools: ReturnType<typeof useListBuilder> | undefined
      function Probe() {
        tools = useListBuilder()
        return null
      }
      renderToStaticMarkup(createElement(Probe))
      assert.ok(tools)
      assert.equal(tools.estimate, null)
      assert.equal(tools.isEstimating || tools.isBuilding, false)
      const service = new ListBuilderService()
      const client = new MelissaDataClient(unread)
      const rejected = { success: false, error: unsupported.message, recordCount: 0 }
      for (let attempt = 0; attempt < 2; attempt++) {
        assert.throws(() => createMelissaDataClient(), unsupported)
        await assert.rejects(client.estimateCount(unread), unsupported)
        await assert.rejects(client.buildList(unread), unsupported)
        await assert.rejects(client.validateAddresses(unread), unsupported)
        await assert.rejects(service.estimateListBuild(unread), unsupported)
        assert.deepEqual(await service.buildList(unread), rejected)
        await assert.rejects(service.getUsageStats('other'), unsupported)
        await assert.rejects(tools.estimateList(unread), unsupported)
        assert.deepEqual(await tools.buildList(unread), rejected)
        await assert.rejects(tools.getUsageStats(), unsupported)
        tools.clearEstimate()
      }
      assert.equal(requests, 0)
      assert.equal(reads, 0)
    } finally {
      globalThis.fetch = originalFetch
    }
  })

  it('refuses direct and stale requests before parsing input or contacting a supplier', async () => {
    const routes = [
      (await import('@/app/api/list-builder/estimate/route')).POST,
      (await import('@/app/api/list-builder/usage/route')).GET,
      (await import('@/app/api/accuzip/count/route')).POST,
      (await import('@/app/api/accuzip/search/route')).POST,
      (await import('@/app/api/accuzip/create-list/route')).POST,
    ]
    for (const [i, handler] of routes.entries()) {
      for (const body of ['{}', '{', '{"criteria":{"zipCodes":["02108"]}}']) {
        const request = new Request('http://localhost/disabled', i === 1 ? {} : { method: 'POST', body })
        const response = await handler(request)
        assert.equal(request.bodyUsed, false)
        assert.equal(response.status, 503)
        assert.equal(response.headers.get('cache-control'), 'no-store')
        assert.deepEqual(Object.keys(await response.json()).sort(), ['code', 'error'])
      }
    }
  })
})
