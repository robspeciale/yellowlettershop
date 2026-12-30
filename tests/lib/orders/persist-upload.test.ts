import { strict as assert } from 'assert'
import ExcelJS from 'exceljs'
import { v5 } from 'uuid'
import { describe, it } from 'mocha'
import { persistUploadedList, readUpload } from '../../../lib/orders/persist-upload'
import { dbRecordToAccuzip, mapRowToRecord } from '../../../lib/orders/upload-list-mapper'

async function workbookFile(fill: (sheet: ExcelJS.Worksheet) => void): Promise<File> {
  const workbook = new ExcelJS.Workbook()
  fill(workbook.addWorksheet('Addresses'))
  const bytes = new Uint8Array(await workbook.xlsx.writeBuffer())
  return Object.assign(new Blob([bytes]), {
    name: 'addresses.xlsx', lastModified: 0, webkitRelativePath: '',
  })
}

describe('readUpload', () => {
  function csv(...parts: BlobPart[]): File {
    return Object.assign(new Blob(parts), {
      name: 'addresses.csv', lastModified: 0, webkitRelativePath: '',
    })
  }

  it('preserves UTF-8, quotes, joint names, unit labels and ZIPs without a conversion', async () => {
    const rows = await readUpload(csv('\uFEFFGiven,Surname,Org,Unit,Postal\r\n' +
      '"Jo & Áine","O’Neill, Jr.","Club ""Two"", Inc.",UNIT 02,01234-0005\r\n'))
    assert.deepEqual(rows, [{ Given: 'Jo & Áine', Surname: 'O’Neill, Jr.', Org: 'Club "Two", Inc.',
      Unit: 'UNIT 02', Postal: '01234-0005' }])
  })

  it('blocks ambiguous names, damaged text and hidden columns before saving', async () => {
    const invalid = [
      csv('City, CITY \nA,B'), csv('ＺＩＰ,ZIP\n01234,01235'),
      csv('A\u0301,Á\nA,B'), csv('First,\u200BFirst\nA,B'),
      csv('Name,Postal\n', new Uint8Array([0xc3, 0x28]), ',01234'),
      csv('Name,Postal\nA\uFFFD,01234'), csv('Name,Postal\nA,01234,UNLABELED'),
      await workbookFile(sheet => { sheet.addRow(['Town', ' TOWN ']); sheet.addRow(['A', 'B']) }),
      await workbookFile(sheet => { sheet.addRow(['Street', 'Town']); sheet.addRow(['1 TEST', 'Example', 0]) }),
    ]
    const previous = globalThis.fetch
    let posts = 0
    try {
      globalThis.fetch = async () => { posts++; throw Error('Unexpected save') }
      for (const file of invalid) {
        await assert.rejects(readUpload(file))
        await assert.rejects(persistUploadedList(file, { city: 'Town' }))
      }
      assert.equal(posts, 0)
    } finally { globalThis.fetch = previous }
  })

  it('preserves formatted ZIPs through preview, save and recipient mapping', async () => {
    const file = await workbookFile(sheet => {
      sheet.addRow(['Postal', 'Unit'])
      sheet.addRow([1234, 'Apt 02']).getCell(1).numFmt = '00000'
      sheet.addRow([12345678, 'B']).getCell(1).numFmt = '00000\\-0000'
      sheet.addRow([12340001, 'C']).getCell(1).numFmt = '00000"-"0000'
      sheet.addRow([12340002, 'D']).getCell(1).numFmt = '00000-0000'
      sheet.addRow([12340003, 'E']).getCell(1).numFmt = '000000000'
    })
    const mappedFields = { zip_code: 'Postal', address_line_2: 'Unit' }
    const preview = await readUpload(file)
    assert.deepEqual(preview.map(row => row.Postal), [
      '01234', '01234-5678', '01234-0001', '01234-0002', '012340003',
    ])
    const originalFetch = globalThis.fetch
    let submitted: Record<string, string>[] = []
    try {
      globalThis.fetch = async (url, init) => {
        assert.equal(url, '/api/orders/upload-list')
        const payload = JSON.parse(String(init?.body))
        assert.deepEqual(payload.mappedFields, mappedFields)
        submitted = payload.rows
        const mailingListId = v5('urn:yls:order-upload:' + payload.uploadId, v5.URL)
        return Response.json({ mailingListId, recordCount: submitted.length, name: file.name })
      }
      await persistUploadedList(file, mappedFields)
    } finally {
      globalThis.fetch = originalFetch
    }
    assert.deepEqual(submitted, preview)
    for (const row of submitted) {
      const saved = mapRowToRecord(row, mappedFields, 'list')
      const recipient = dbRecordToAccuzip({ ...saved }, 'recipient')
      assert.equal(recipient.zip, row.Postal)
      assert.equal(recipient.address_line_2, row.Unit)
    }
  })

  it('leaves text, blanks and unformatted numbers alone and never rounds or truncates', async () => {
    const file = await workbookFile(sheet => {
      sheet.addRow(['Postal', 'Index'])
      for (const value of ['00123', null, 0, 123456, -1, 123.45]) {
        sheet.addRow([value, 'row']).getCell(1).numFmt = '00000'
      }
      sheet.addRow([1234, 'plain'])
      sheet.addRow([1234, 'decimal']).getCell(1).numFmt = '0.00'
    })
    const rows = await readUpload(file)
    assert.deepEqual(rows.map(row => row.Postal), ['00123', '', '00000', '123456', '-1', '123.45', '1234', '1234'])
  })

  it('still rejects formulas even when a cached result has a ZIP format', async () => {
    const file = await workbookFile(sheet => {
      sheet.addRow(['Postal'])
      sheet.addRow([{ formula: '1000+234', result: 1234 }]).getCell(1).numFmt = '00000'
    })
    await assert.rejects(readUpload(file), /Export the worksheet as CSV/)
  })

  it('rejects empty, ambiguous and duplicate-header worksheets', async () => {
    const empty = await workbookFile(sheet => { sheet.addRow(['ZIP']) })
    await assert.rejects(readUpload(empty), /Upload 1 to/)
    const duplicate = await workbookFile(sheet => {
      sheet.addRow([' ZIP', 'ZIP'])
      sheet.addRow(['01234', '98765'])
    })
    await assert.rejects(readUpload(duplicate), /unique name/)
    const multiple = await workbookFile(sheet => {
      sheet.addRow(['ZIP'])
      sheet.workbook.addWorksheet('Second').addRow(['ZIP'])
    })
    await assert.rejects(readUpload(multiple), /one worksheet/)
  })

  it('reports a failed, interrupted or incomplete save instead of returning a list', async () => {
    const file = await workbookFile(sheet => {
      sheet.addRow(['Postal'])
      sheet.addRow([1234]).getCell(1).numFmt = '00000'
    })
    const save = () => persistUploadedList(file, { zip_code: 'Postal' })
    const originalFetch = globalThis.fetch
    try {
      globalThis.fetch = async () => new Response(null, { status: 500 })
      await assert.rejects(save(), /Unable to save/)
      globalThis.fetch = async () => { throw new Error('interrupted') }
      await assert.rejects(save(), /interrupted/)
      globalThis.fetch = async () => Response.json({ mailingListId: 'list', recordCount: 0 })
      await assert.rejects(save(), /does not match/)
    } finally {
      globalThis.fetch = originalFetch
    }
  })
})
