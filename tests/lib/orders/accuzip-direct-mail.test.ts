import { strict as assert } from 'node:assert'
import { describe, it } from 'mocha'
import { addressFile, BatchInputError, DirectMail, ProviderError } from '../../../lib/api/accuzip/direct-mail'
import { cassResults } from '../../../lib/api/accuzip/cass-results'
import { assembleBatch, type AccuzipRecord } from '../../../lib/orders/accuzip-processor'
import { evaluateOwnedFinishedJob } from '../../../lib/orders/validation-job'

const guid = 'f16dd39c-a039-4c6b-badd-1bfde6b74ff1'
const rows = [
  { id: 'private-1', address_line_1: '1 "Main", St', address_line_2: 'Unit 5', city: 'Boston',
    state: 'MA', zip: '02108', email: 'private@example.com', first_name: 'private' },
  { id: 'private-2', address_line1: '2 Second St', city: 'Miami', state: 'FL', zip_code: '33101' },
]
const asap = async () => {}

describe('AccuZIP Direct Mail', () => {
  it('sends only quoted address fields and stable row references', () => {
    const csv = addressFile(rows)
    assert.ok(!csv.includes('private'))
    assert.ok(csv.includes('"1 ""Main"", St","Unit 5","Boston","MA","02108"'))
    assert.ok(csv.includes('"2 Second St","","Miami","FL","33101"'))
    assert.equal(csv.trim().split('\r\n').length, 3)
    assert.throws(() => addressFile(rows.slice(0, 1)), BatchInputError)
    assert.throws(() => addressFile([rows[0], rows[0]]), BatchInputError)
    assert.throws(() => addressFile([{ ...rows[0], city: 'x\ny' }, rows[1]]), BatchInputError)
  })

  it('uploads once, polls the same job, runs CASS only and downloads once', async () => {
    const calls: string[] = []
    const delays: number[] = []
    const replies = [
      { success360Import: true, guid, quote_started: true },
      { success: false, message: 'QUOTE is still processing.' },
      { success: true, total_records: '2' },
      { success: true },
      { success: true, task_name: 'CASS' },
      { success: true, task_name: 'FINISHED' },
    ]
    const client = new DirectMail('mock-secret', async (url, init) => {
      calls.push(new URL(url).pathname.split('/').pop()!)
      assert.equal(new URL(url).origin, 'https://cloud2.iaccutrace.com')
      assert.equal(init.redirect, 'error')
      assert.ok(!url.includes('mock-secret'))
      if (init.method === 'POST') {
        const form = init.body as FormData
        assert.equal(form.get('apiKey'), 'mock-secret')
        assert.equal(await (form.get('file') as Blob).text(), addressFile(rows))
      } else assert.ok(url.includes(guid))
      if (!replies.length) assert.ok(url.endsWith('&ftype=json'))
      return replies.length ? Response.json(replies.shift()) : new Response('results')
    }, async ms => { delays.push(ms) })
    const events: string[] = []
    const record = async (stage: string, id: string) => {
      assert.equal(id, guid)
      events.push(stage)
    }
    const job = await client.upload(rows, record)
    await client.process(job, 2, record)
    assert.deepEqual(events, ['uploaded','requested','confirmed'])
    assert.equal(await client.download(job), 'results')
    assert.deepEqual(calls, ['uploadProcess.jsp', 'QUOTE', 'QUOTE', 'CASS', 'QUOTE', 'QUOTE', 'download.jsp'])
    assert.deepEqual(delays, [10000, 5000, 5000, 5000, 5000])
  })

  it('rejects a duplicate destination before upload but accepts distinct apartment numbers', async () => {
    let calls = 0
    const client = new DirectMail('fixture', async () => {
      calls++
      return Response.json({ success360Import: true, guid })
    }, asap)
    const copy = { ...rows[0], id: 'another', address_line_1: '1 "MAIN" STREET', address_line_2: 'APT 5' }
    await assert.rejects(client.upload([rows[0], copy]), BatchInputError)
    assert.equal(calls, 0)
    assert.doesNotThrow(() => addressFile([rows[0], { ...copy, address_line_2: 'APT 6' }]))
  })

  it('checks a ready quote immediately and keeps all three safety waits', async () => {
    const events: (string | number)[] = []
    const client = new DirectMail('mock', async url => {
      events.push(url.split('/').pop()!)
      return Response.json({ success: true, task_name: 'FINISHED' })
    }, async ms => { events.push(ms) })
    await client.process(guid, 2)
    assert.deepEqual(events, ['QUOTE', 5000, 'CASS', 5000, 'QUOTE', 5000])
  })

  it('waits for the quote before requesting certification exactly once', async () => {
    const events: string[] = []
    const replies = [
      { success: true, task_name: 'QUOTE', task_state: 'PROCESSING' },
      { success: true },
      { success: true },
      { success: true, task_name: 'FINISHED', task_state: 'PENDING' },
      { success: true, task_state: 'FINISHED' },
    ]
    const client = new DirectMail('fixture', async url => {
      events.push(new URL(url).pathname.split('/').pop()!)
      return Response.json(replies.shift())
    }, asap)
    await client.process(guid, 2, async stage => { events.push(stage) })
    assert.deepEqual(events, ['QUOTE', 'QUOTE', 'requested', 'CASS', 'confirmed', 'QUOTE', 'QUOTE'])
  })

  it('waits on a pending quote before certification even with a success response', async () => {
    for (const status of [{ task_state: 'PROCESSING' }, { message: 'QUOTE is still processing.' }, { message: 'Pending' },
      { message: 'Processing...' }, { task_percentage_completed: '0' }]) {
      const events: string[] = []
      const client = new DirectMail('fixture', async url => {
        events.push(new URL(url).pathname.split('/').pop()!)
        return Response.json({ success: true, ...status })
      }, asap)
      await assert.rejects(client.process(guid, 2, async stage => { events.push(stage) }),
        (error: unknown) => error instanceof ProviderError && error.phase === 'timeout')
      assert.deepEqual(events, Array(8).fill('QUOTE'))
    }
  })

  it('stops on an explicit quote failure despite a finished state', async () => {
    const calls: string[] = []
    const client = new DirectMail('fixture', async url => {
      calls.push(new URL(url).pathname.split('/').pop()!)
      return Response.json({ success: true, task_state: 'FINISHED', message: 'Job failed.' })
    }, asap)
    await assert.rejects(client.process(guid, 2),
      (error: unknown) => error instanceof ProviderError && error.phase === 'quote')
    assert.deepEqual(calls, ['QUOTE'])
  })

  it('stops on rejection, throttling or ambiguous upload instead of retrying', async () => {
    for (const response of [Response.json({ success: false }), new Response('private-key', { status: 409 }),
      Response.json({ success360Import: true, guid: 'bad' }), new Response('<html>')]) {
      let calls = 0
      const client = new DirectMail('mock', async () => { calls++; return response }, asap)
      await assert.rejects(client.upload(rows), ProviderError)
      assert.equal(calls, 1)
    }
  })

  it('never downloads a partial job or a timed out job', async () => {
    for (const reply of [{ success: true, total_records: '3' }, { success: false, message: 'processing' }]) {
      const client = new DirectMail('mock', async url => {
        assert.ok(url.endsWith('/QUOTE'))
        return Response.json(reply)
      }, asap)
      await assert.rejects(client.process(guid, 2), ProviderError)
    }
  })
})

const good = {
  ylsref: 'YLS000002', status_: 'V', dpv_: 'YNNNN', dpvnotes_: 'AABB', dpvext_: 'Y', vacant_: 'N',
  address: '1600 PENNSYLVANIA AVE NW', address2: '', city: 'WASHINGTON', st: 'DC',
  zip: '20500-0005', zip4: '0005',
}
const bad = { ...good, ylsref: 'YLS000001', status_: 'N', dpv_: '', dpvext_: '', vacant_: '' }
const body = (values: unknown[]) => JSON.stringify({
  success: true, TotalRows: '2', NoFilteredRows: '0', Addresses: { Rows: values },
})

describe('AccuZIP Direct Mail results', () => {
  it('rejoins reordered rows and uses only the corrected recipient with ZIP+4 for checkout', () => {
    const records: AccuzipRecord[] = rows.map((r, i) => ({
      id: r.id, address_line_1: 'Original', address_line_2: '', city: 'Test', state: 'DC',
      zip: '20500', first_name: 'Test' + i, last_name: '', email: '', phone: '',
    }))
    const result = assembleBatch(records, cassResults(body([good, bad]), records.map(row => ({ ...row }))))
    assert.equal(result.deliverableCount, 1)
    assert.equal(result.validatedRecords[0].is_deliverable, false)
    const checked = evaluateOwnedFinishedJob({
      id: guid, user_id: 'owner', status: 'completed', deliverable_count: 1,
      total_records: 2, column_mapping: { validationMode: 'live' }, validated_records: result.validatedRecords,
    }, 'owner')
    assert.ok(checked.ok)
    assert.equal(checked.recipients.length, 1)
    assert.equal(checked.recipients[0].first_name, 'Test1')
    assert.equal(checked.recipients[0].address_line_1, good.address)
    assert.equal(checked.recipients[0].zip_code, '20500-0005')
  })
  it('excludes missing units, invalid units, false positives, vacant and no-stat addresses', () => {
    for (const flags of ['DNNNY', 'SNNNN', 'YNYNN', 'YNNYN', 'YNNNY', 'Y', '']) {
      assert.equal(cassResults(body([{ ...good, dpv_: flags }, bad]), rows)[1].valid, false)
    }
    const vacant = { ...good, vacant_: 'Y' }
    assert.equal(cassResults(body([vacant, bad]), rows)[1].valid, false)
    assert.equal(cassResults(body([{ ...good, dpv_: 'YNNNY', dpvnotes_: 'AABB04' }, bad]), rows)[1].valid, true)
  })
  it('holds an address if the returned record lost a unit', () => {
    const records = [rows[0], { ...rows[1], address_line_2: 'STE 100' }]
    assert.equal(cassResults(body([good, bad]), records)[1].valid, false)
    assert.equal(cassResults(body([{ ...good, address2: 'STE 101' }, bad]), records)[1].valid, false)
    assert.equal(cassResults(body([{ ...good, address2: 'STE 100' }, bad]), records)[1].valid, true)
  })
  it('rejects missing, duplicate, unrelated or ambiguous results and invalid provider responses', () => {
    for (const value of [body([good]), body([good, good]), body([{ ...bad, ylsref: 'other' }, good]),
      body([bad, { ...good, zip4: '4444' }]), body([bad, { ...good, dpv_: undefined }]),
      '{"success":false}', '<html>', '']) {
      assert.throws(() => cassResults(value, rows), ProviderError)
    }
  })
})

describe('Supplier job recovery', () => {
  it('uses the explicit job state to resume and download once, even when the task name differs', async () => {
    const calls: string[] = []
    const client = new DirectMail('fixture', async url => {
      calls.push(new URL(url).pathname.split('/').pop()!)
      if (url.includes('download.jsp')) return new Response('ready')
      return Response.json(calls.length === 1
        ? { success: true, task_name: 'FINISHED', task_state: 'PROCESSING' }
        : { success: true, task_name: 'CASS CERTIFY', task_state: 'FINISHED',
          task_percentage_completed: '100', message: 'Processing complete.' })
    }, asap)
    assert.equal(await client.resumeConfirmed(guid, 2), 'ready')
    assert.deepEqual(calls, ['QUOTE', 'QUOTE', 'download.jsp'])
  })

  it('never downloads on an unfinished job, missing progress or an explicit failure', async () => {
    for (const [status, phase] of [
      [{ task_name: 'FINISHED', task_state: 'WAITING' }, 'timeout'],
      [{ task_state: 'FINISHED', task_percentage_completed: 0 }, 'timeout'],
      [{ task_name: 'FINISHED', task_percentage_completed: '99' }, 'timeout'],
      [{ task_state: 'FINISHED', message: 'QUOTE is still processing.' }, 'timeout'],
      [{ task_state: 'FINISHED', message: 'Processing...' }, 'timeout'],
      [{ task_state: 'FINISHED', message: 'Job failed.' }, 'quote'],
      [{ task_name: 'FINISHED', task_state: '' }, 'timeout'],
      [{}, 'timeout'],
      [{ task_name: 'FINISHED', task_state: 'FAILED' }, 'quote'],
      [{ task_name: 'CANCELLED', task_state: 'FINISHED' }, 'quote'],
    ] as const) {
      const calls: string[] = []
      const client = new DirectMail('fixture', async url => {
        calls.push(new URL(url).pathname.split('/').pop()!)
        return Response.json({ success: true, ...status })
      }, asap)
      await assert.rejects(client.resumeConfirmed(guid, 2),
        (error: unknown) => error instanceof ProviderError && error.phase === phase)
      assert.deepEqual(calls, Array(phase === 'timeout' ? 7 : 1).fill('QUOTE'))
    }
  })

  it('recovers a confirmed job without a second upload or CASS request', async () => {
    const calls: string[] = []
    const client = new DirectMail('fixture', async (url, init) => {
      assert.equal(init.method, 'GET')
      calls.push(new URL(url).pathname.split('/').pop()!)
      return Response.json({ success: true, task_name: 'FINISHED', total_records: '2' })
    }, asap)
    await client.resumeConfirmed(guid, 2)
    assert.deepEqual(calls, ['QUOTE','download.jsp'])
  })
  it('never starts CASS when saving the upload reference fails', async () => {
    const calls: string[] = []
    const client = new DirectMail('fixture', async (url) => {
      calls.push(new URL(url).pathname.split('/').pop()!)
      return Response.json({ success360Import: true, guid, quote_started: false })
    }, asap)
    await assert.rejects(client.upload(rows, async (_, id) => {
      assert.equal(id, guid)
      throw Error('Receipt unavailable')
    }), /Receipt unavailable/)
    assert.deepEqual(calls, ['uploadProcess.jsp'])
  })
})
