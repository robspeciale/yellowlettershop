// Fixture for the regular upload handler. The only database and Auth binding
// is the isolated Docker service. Reuse the application auth and owner filters.
import { randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { strict as assert } from 'node:assert'
import { isDeepStrictEqual } from 'node:util'
import { NextRequest } from 'next/server'
import { handleValidationRequest } from '@/lib/orders/validation-request'
import type { createClient } from '@/utils/supabase/service'

type Row = Record<string, string>
type Services = {
  from: ReturnType<typeof createClient>['from']
  access: { getUser: (token: string) => Promise<unknown> }
}

export const headings = ['First Name', 'Last Name', 'Street', 'Unit', 'City', 'State', 'ZIP', 'Organization', '備考']
const values = [
  ['Renée & Jo', 'O’Neill, Jr.', '12 EXAMPLE ST', 'UNIT 01', 'BOSTON', 'MA', '02108-0005', 'Group "One", LLC', 'Private'],
  ['Avery', 'Example', '12 EXAMPLE ST', 'UNIT 02', 'BOSTON', 'MA', '02108-0005', '', 'Private'],
  ['李', 'Sample', '34 MOCK RD', '', 'BOSTON', 'MA', '02108-0006', 'Group Two', 'Private'],
]
const mapping = { first_name: 'First Name', last_name: 'Last Name', address_line_1: 'Street',
  address_line_2: 'Unit', city: 'City', state: 'State', zip_code: 'ZIP', company: 'Organization' }
const rows = values.map(cells => Object.fromEntries(headings.map((key,i) => [key,cells[i]])))
export const input = { uploadId: randomUUID(), name: 'Fictional mailing.csv', rows, mappedFields: mapping }
export const csv = [headings,...values].map(line => line.map(cell =>
  '"' + cell.replaceAll('"', '""') + '"').join(',')).join('\r\n') + '\r\n'

export async function workbook() {
  const { default: Excel } = await import('exceljs')
  const book = new Excel.Workbook()
  const sheet = book.addWorksheet('Mailing')
  sheet.addRow(headings)
  for (const cells of values) {
    const zip = sheet.addRow(cells).getCell(7)
    zip.value = Number(cells[6].replace('-', ''))
    zip.numFmt = '00000-0000'
  }
  return book.xlsx.writeBuffer()
}

export async function bindUpload(db: Services) {
  const service = { from: db.from, auth: { getUser: db.access.getUser } }
  const client = (() => service) as unknown as typeof createClient
  const id = require.resolve('@/utils/supabase/service')
  require.cache[id] = { id, filename:id, loaded:true, exports: {
    createClient: client, createServiceClient: client,
  } } as NodeModule
  const { GET, POST } = await import('@/app/api/orders/upload-list/route')
  const { getAuthenticatedUser } = await import('@/lib/auth/middleware')
  const request = (token: string, payload?: unknown) => new NextRequest('http://127.0.0.1:3010/api/orders/upload-list', {
    headers: { authorization: token ? 'Bearer ' + token : 'Missing' },
    method: payload ? 'POST' : 'GET', body: payload ? JSON.stringify(payload) : undefined,
  })
  let stored: string | undefined
  return {
    async list(token: string) {
      const result = await GET(request(token), undefined)
      if (result.status !== 200) return { status: result.status, count: 0 }
      const data = await result.json()
      assert.ok(data.lists.every((item: {id:string}) => item.id === stored))
      return { status: result.status, count: data.lists.length }
    },
    async upload(token: string, payload: typeof input) {
      const selected = Object.fromEntries(Object.entries(payload.mappedFields ?? {}).filter(([,label]) => label))
      if (!payload.uploadId || ![input.name, 'Fictional mailing.xlsx'].includes(payload.name) || !isDeepStrictEqual(payload.rows, rows) ||
          !isDeepStrictEqual(selected, mapping)) return Response.json({ error: 'Use the unchanged example.' },{status:400})
      const result = await POST(request(token, payload), undefined)
      if (result.ok) {
        const value = await result.clone().json()
        assert.ok(value.mailingListId && value.recordCount === rows.length)
        assert.ok(!stored || stored === value.mailingListId, 'Fictional retry created a second list')
        stored = value.mailingListId
      }
      return result
    },
    async verify(token: string) {
      if (!stored) return 404
      const req = request(token, {
        listData:{ source:'saved_list', mailingListId:stored, expectedCount:rows.length },
        columnMapping:{ address:'Street', address2:'Unit', city:'City', state:'State', zipCode:'ZIP' },
      })
      const user = await getAuthenticatedUser(req)
      if (!user) return 401
      const result = await handleValidationRequest(req, user.id, client, async () => {
        throw Error('Forbidden provider request')
      }, { NODE_ENV:'test', ACCUZIP_SKIP_VALIDATION:'true', NEXT_PUBLIC_SUPABASE_URL:'http://127.0.0.1',
        STRIPE_SECRET_KEY:'sk_test_fixture', NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY:'pk_test_fixture' })
      if (!result.ok) return result.status
      const receipt = await result.json()
      assert.equal(receipt.validationMode,'skipped_dev')
      const { data, error } = await db.from('accuzip_validation_jobs').select('records_data')
        .eq('id',receipt.jobId).eq('user_id',user.id).single()
      assert.ok(!error && data?.records_data)
      const actual = data.records_data as Row[]
      assert.equal(actual.length,values.length)
      for (const [index,row] of actual.entries()) {
        assert.ok(row.id && !row.email && !row.phone && !JSON.stringify(row).includes('Private'))
        const fields = [row.first_name,row.last_name,row.address_line_1,row.address_line_2,
          row.city,row.state,row.zip,row.company]
        assert.deepEqual(fields,values[index].slice(0,8))
      }
      const storedRows = await db.from('mailing_list_records').select('*').eq('mailing_list_id',stored)
      assert.ok(!storedRows.error && storedRows.data)
      const restart = execFileSync(process.execPath, [
        '-r','./tests/setup/register.js','tests/orders/upload-restart.ts',
      ], {
        input: JSON.stringify({ stored:storedRows.data, approved:actual }), encoding:'utf8',
        env:{ PATH:process.env.PATH, SystemRoot:process.env.SystemRoot, NODE_ENV:'test' },
        stdio:'pipe', windowsHide:true, timeout:60000,
      })
      assert.match(restart,/Verified fictional reload in another process/)
      return result.status
    },
  }
}
