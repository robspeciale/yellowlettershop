import { describe, it } from 'mocha'
import { strict as assert } from 'assert'
import {
  assertPublicFileUrl,
  buildOrderPayload,
  buildRawResponse,
  buildRedstoneCsv,
  classifyRedstoneResponse,
  deriveDueDate,
  mapDistType,
  mapJobType,
  mapPostage,
  sanitizeRedstoneCell,
  MAX_RAW_BODY_CHARS,
} from '../../lib/fulfillment/redstone-core'

describe('classifyRedstoneResponse', () => {
  const live = { orderId:'order-123', apiTest:false }
  const test = { ...live, apiTest:true }
  const production = { success:true, environment:'production', data:{ ext_id:live.orderId } }
  const sandbox = { success:true, environment:'sandbox', data:{ ext_id:test.orderId, job_id:'simulation', api_test:true } }
  const classify = (receipt:unknown, expected=live, status=201) =>
    classifyRedstoneResponse(status, JSON.stringify(receipt), expected)

  it('matches the original order and server environment on a created job', () => {
    assert.equal(classify(production).kind, 'accepted')
    assert.equal(classify({ ...production, data:{ ...production.data, api_test:false } }).kind, 'accepted')
    assert.equal(classify(sandbox, test).kind, 'accepted')
    assert.equal(classify(sandbox).kind, 'permanent')
    assert.equal(classify(production, test).kind, 'permanent')
  })

  it('requires a trusted order, an exact nested ID and an explicit success', () => {
    assert.equal(classifyRedstoneResponse(201, JSON.stringify(production)).kind, 'permanent')
    assert.equal(classify({ ...production, data:{ ext_id:'' } }, { ...live, orderId:'' }).kind, 'permanent')
    for (const receipt of [
      null, [], {}, { success:true, data:production.data }, { ...production, success:'true' },
      { ...production, success:false }, { ...production, data:null }, { ...production, data:[production.data] },
      { ...production, ext_id:live.orderId, data:{} }, { ...production, data:{ ext_id:'other' } },
      { ...production, data:{ ext_id:live.orderId + ' ' } }, { ...production, data:{ ext_id:123 } },
    ]) assert.equal(classify(receipt).kind, 'permanent')
  })

  it('rejects mixed modes, conflicting results and incomplete sandbox evidence', () => {
    for (const api_test of [true, 0, 'false', null]) {
      assert.equal(classify({ ...production, data:{ ...production.data, api_test } }).kind, 'permanent')
    }
    for (const change of [
      { api_test:false }, { api_test:'true' }, { api_test:undefined }, { job_id:undefined }, { job_id:0 },
      { job_id:' ' }, { ext_id:'other' }, { environment:'production' },
    ]) assert.equal(classify({ ...sandbox, data:{ ...sandbox.data, ...change } }, test).kind, 'permanent')
    for (const change of [
      { fail:true }, { api_test:true }, { environment:'sandbox' }, { error:'private' },
      { errors:['private'] }, { message:'Job failed' }, { data:{ ...production.data, environment:'sandbox' } },
      { data:{ ...production.data, success:false } }, { data:{ ...production.data, fail:true } },
      { ext_id:'other' }, { message:'Test order created' }, { data:{ ...production.data, test_mode:true } },
      { status:'rejected' }, { sandbox:true },
    ]) assert.equal(classify({ ...production, ...change }).kind, 'permanent')
  })

  it('never confirms duplicates or echoes a provider message', () => {
    for (const result of [
      classify(production, live, 409), classify({ fail:true, msg:'Order already exists private' }, live, 200),
      classify({ ...production, message:'Duplicate order private' }),
    ]) {
      assert.equal(result.kind, 'duplicate')
      assert.doesNotMatch(result.message, /private/)
    }
    const rejection = classify({ fail:true, msg:'Where did you come from? private' }, live, 200)
    assert.equal(rejection.kind, 'permanent')
    assert.match(rejection.message, /API key/i)
    assert.doesNotMatch(rejection.message, /private/)
  })

  it('holds legacy, malformed and uncertain responses without suggesting a retry', () => {
    for (const status of [0, 200, 202, 204, 422, 429, 500, 503]) {
      assert.equal(classify(production, live, status).kind, 'permanent')
    }
    for (const status of [200, 201]) {
      for (const raw of ['', '<html>private', '{', '{"fail":false,"msg":"ok"}']) {
        const result = classifyRedstoneResponse(status, raw, live)
        assert.equal(result.kind, 'permanent')
        assert.doesNotMatch(result.message, /private/)
      }
    }
  })
})

describe('assertPublicFileUrl', () => {
  it('accepts a public https URL with a signed-token query', () => {
    assert.doesNotThrow(() =>
      assertPublicFileUrl('https://abc.supabase.co/storage/v1/object/sign/x.csv?token=eyJ', 'Data')
    )
  })

  it('rejects local and private hosts Redstone cannot reach', () => {
    for (const url of [
      'http://localhost:3010/f.csv',
      'http://127.0.0.1:62440/f.csv',
      'http://192.168.1.10/f.csv',
      'http://10.0.0.4/f.csv',
      'http://172.16.5.9/f.csv',
    ]) {
      assert.throws(() => assertPublicFileUrl(url, 'Data'), /cannot reach/i, `expected reject: ${url}`)
    }
  })

  it('rejects embedded credentials and non-http schemes', () => {
    assert.throws(() => assertPublicFileUrl('https://u:p@host.com/f.csv', 'Data'), /credentials/i)
    assert.throws(() => assertPublicFileUrl('ftp://host.com/f.csv', 'Data'), /http/i)
  })

  it("rejects URLs past Redstone's 2048-character limit", () => {
    const long = 'https://host.com/f.csv?token=' + 'a'.repeat(2100)
    assert.throws(() => assertPublicFileUrl(long, 'Data'), /2048/)
  })
})

describe('buildRedstoneCsv', () => {
  it('emits headers Redstone actually recognizes', () => {
    const header = buildRedstoneCsv([]).split('\n')[0]
    // Our own vendor CSV uses Address_1/Zip_Code, which are NOT synonyms there.
    assert.equal(header, 'First,Last,address,address2,City,State,zip,Company')
  })

  it('holds lossy output and excludes unrelated private fields', () => {
    for (const value of ['Renée Muñoz', "O'Hara", 'Apt 5, "B" Bldg']) {
      assert.throws(() => buildRedstoneCsv([{ first_name: value }]), /review/)
    }
    const csv = buildRedstoneCsv([{ first_name: 'Ann', zip_code: '02108', email: 'private', phone: 'private' }])
    assert.doesNotMatch(csv, /private/)
    assert.match(csv, /02108/)
    assert.equal(csv.split('\n')[1].split(',').length, 8)
  })

  it('folds non-ASCII down instead of emitting it', () => {
    assert.equal(sanitizeRedstoneCell('Renée Muñoz'), 'Renee Munoz')
    assert.equal(sanitizeRedstoneCell('a—b'), 'a b')
    assert.equal(sanitizeRedstoneCell(null), '')
  })

  // The apostrophe strip above runs before the guard, so this only holds if
  // the guard is applied last (CWE-1236).
  it('defuses spreadsheet formulas after stripping', () => {
    assert.equal(sanitizeRedstoneCell('=SUM(A1)'), "'=SUM(A1)")
    assert.equal(sanitizeRedstoneCell('@import'), "'@import")
    assert.equal(sanitizeRedstoneCell('=cmd|\'/C calc\'!A0'), "'=cmd| /C calc !A0")
    // Ordinary values keep their exact shape.
    assert.equal(sanitizeRedstoneCell('Ann'), 'Ann')
    assert.equal(sanitizeRedstoneCell('33601'), '33601')
  })

  it('holds spreadsheet formulas for review', () => {
    assert.throws(() => buildRedstoneCsv([{ first_name: '=SUM(A1)' }]), /review/)
  })
})

describe('deriveDueDate', () => {
  const from = new Date('2026-08-01T12:00:00Z')

  it('is always in the future — Redstone rejects past due dates', () => {
    for (const level of ['full_service', 'ship_processed', 'print_only', undefined]) {
      assert.ok(deriveDueDate(from, level) > '2026-08-01', `level ${level} produced a past date`)
    }
  })

  it('uses the service level lead time', () => {
    assert.equal(deriveDueDate(from, 'full_service'), '2026-08-08')
    assert.equal(deriveDueDate(from, 'ship_processed'), '2026-08-06')
    assert.equal(deriveDueDate(from, 'print_only'), '2026-08-04')
  })

  it('rolls the month over correctly', () => {
    assert.equal(deriveDueDate(new Date('2026-08-28T00:00:00Z'), 'full_service'), '2026-09-04')
  })
})

describe('field mapping', () => {
  it('never substitutes a default 4×6, stamp or service for an unknown print instruction', () => {
    for (const value of [undefined, null, '', 'unsupported']) {
      assert.throws(() => mapJobType(value))
      assert.throws(() => mapPostage(value))
      assert.throws(() => mapDistType(value))
    }
  })

  it('maps postcard formats to Post Card with dimensions', () => {
    assert.deepEqual(mapJobType('postcard_4x6'), {
      jobtype: 'Post Card',
      postcardH: '4',
      postcardW: '6',
    })
    assert.equal(mapJobType('letter_8_5x11').jobtype, 'Letter')
  })

  it('splits our postage option into Redstone class + type', () => {
    assert.deepEqual(mapPostage('first_class_forever'), {
      postage_class: 'Full Rate (Stamp Only)',
      postage_type: 'Stamp',
    })
    assert.deepEqual(mapPostage('standard'), {
      postage_class: 'Standard',
      postage_type: 'Permit Imprint',
    })
  })

  it('maps non-mailing service levels to Will Call', () => {
    assert.equal(mapDistType('full_service'), 'None')
    assert.equal(mapDistType('print_only'), 'Will Call')
  })
})

describe('buildOrderPayload', () => {
  const base = {
    orderId: 'a1b2c3d4-0000-0000-0000-000000000000',
    campaignName: 'Spring Farm',
    recordCount: 500,
    dataUrl: 'https://abc.supabase.co/x.csv?token=t',
    artUrl: 'https://abc.supabase.co/x.pdf?token=t',
    mailPieceFormat: 'postcard_4x6',
    printColor: '4/1' as const,
    postageType: 'first_class_forever',
    serviceLevel: 'full_service',
    dueDate: '2026-08-08',
    apiTest: true,
  }

  it('carries every field Redstone requires', () => {
    const p = buildOrderPayload(base)
    for (const key of ['id', 'name', 'duedate', 'jobtype', 'qty_est', 'notes', 'files']) {
      assert.ok(p[key] !== undefined, `missing required field: ${key}`)
    }
    assert.equal(p.id, base.orderId)
    assert.equal(p.qty_est, 500)
    assert.deepEqual([p.postcardH,p.postcardW,p.color,p.bleeds],[4,6,'4/1',true])
    assert.deepEqual(p.files, [{ type:'data', url:base.dataUrl }, { type:'art', url:base.artUrl }])
    for (const key of ['api_type','streetview','response_boost','dist_type','purpose','approved']) {
      assert.equal(key in p,false)
    }
  })

  it('requires the artwork, validated identifier and postcard color even for a simulation', () => {
    assert.equal(buildOrderPayload({ ...base, printColor:'4/4' }).color, '4/4')
    for (const change of [{ printColor:undefined },{ artUrl:'' },{ orderId:' ' },{ orderId:'x'.repeat(101) }]) {
      assert.throws(() => buildOrderPayload({ ...base, ...change }))
    }
  })

  it('propagates test mode so a live order is never sent by accident', () => {
    assert.equal(buildOrderPayload(base).api_test, true)
    assert.equal(buildOrderPayload({ ...base, apiTest: false, notes: 'Verified option' }).api_test, false)
  })

  it('requires artwork and explicit instructions for a live handoff', () => {
    assert.throws(() => buildOrderPayload({ ...base, artUrl: null, apiTest: false, notes: 'Verified option' }))
    assert.throws(() => buildOrderPayload({ ...base, apiTest: false }))
    assert.throws(() => buildOrderPayload({ ...base, apiTest: false, notes: 'x'.repeat(501) }))
    assert.throws(() => buildOrderPayload({ ...base, apiTest: false, notes: 'Confirmed', serviceLevel: 'ship_processed' }))
  })

  it('refuses to build a payload pointing at unreachable storage', () => {
    assert.throws(
      () => buildOrderPayload({ ...base, dataUrl: 'http://127.0.0.1:62440/x.csv' }),
      /cannot reach/i
    )
  })

  it('truncates over-long names and notes to the documented limits', () => {
    const p = buildOrderPayload({ ...base, campaignName: 'x'.repeat(400), notes: 'y'.repeat(900) })
    assert.equal(String(p.name).length, 255)
    assert.equal(String(p.notes).length, 500)
  })
})

describe('buildRawResponse', () => {
  const base = {
    status: 500,
    headers: { 'Content-Type': 'text/html', 'X-Trace': 'abc' },
    body: '<html>Server Error</html>',
    apiKey: 'SECRET-KEY-VALUE',
    at: '2026-08-03T00:00:00.000Z',
  }

  it('keeps the response verbatim', () => {
    const r = buildRawResponse(base)
    assert.equal(r.status, 500)
    assert.equal(r.body, '<html>Server Error</html>')
    assert.equal(r.truncated, false)
    assert.equal(r.at, '2026-08-03T00:00:00.000Z')
  })

  it('lowercases header names so lookups are predictable', () => {
    const r = buildRawResponse(base)
    assert.equal(r.headers['content-type'], 'text/html')
    assert.equal(r.headers['x-trace'], 'abc')
  })

  it('redacts the API key from the body', () => {
    // The key travels in the query string, so an echoed URL would leak it into
    // anything we persist or paste into a vendor email.
    const r = buildRawResponse({
      ...base,
      body: 'error calling /createOrder?API=SECRET-KEY-VALUE at line 3',
    })
    assert.ok(!r.body.includes('SECRET-KEY-VALUE'), 'key must not survive')
    assert.ok(r.body.includes('***'))
  })

  it('redacts the API key from headers too', () => {
    const r = buildRawResponse({
      ...base,
      headers: { Location: 'https://x.test/retry?API=SECRET-KEY-VALUE' },
    })
    assert.ok(!r.headers['location'].includes('SECRET-KEY-VALUE'))
  })

  it('bounds an unbounded HTML error page', () => {
    const r = buildRawResponse({ ...base, body: 'x'.repeat(MAX_RAW_BODY_CHARS + 500) })
    assert.equal(r.truncated, true)
    assert.equal(r.body.length, MAX_RAW_BODY_CHARS)
  })

  it('does not mark an exactly-at-limit body as truncated', () => {
    const r = buildRawResponse({ ...base, body: 'x'.repeat(MAX_RAW_BODY_CHARS) })
    assert.equal(r.truncated, false)
  })

  it('tolerates an empty api key without mangling the body', () => {
    const r = buildRawResponse({ ...base, apiKey: '' })
    assert.equal(r.body, base.body)
  })
})
