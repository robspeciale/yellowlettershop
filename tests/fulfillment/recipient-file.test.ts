import { strict as assert } from 'node:assert'
import { describe, it } from 'mocha'
import { createHash } from 'node:crypto'
import { buildRecipientCsv, recipientCellsSupported } from '@/lib/fulfillment/dispatch-core'
import { buildRedstoneCsv } from '@/lib/fulfillment/redstone-core'
import { readRecipientFile } from '@/lib/fulfillment/recipient-file'
import { verifiedCsv } from '@/lib/fulfillment/dispatch-package'

const a = { id: 'private-ref', first_name: 'Jordan & Jo', last_name: 'Sample',
  address_line_1: '12 EXAMPLE ST', address_line_2: 'UNIT 01', city: 'BOSTON', state: 'MA',
  zip_code: '02108-0005', company: 'Example Club', email: 'secret@example.invalid', phone: '202-555-0000' }
const b = { ...a, id: 'private-ref-2', first_name: '', last_name: '', address_line_2: 'UNIT 02', company: 'Mock Inc.' }
const rows = [a,b]
const sha = (s: string) => createHash('sha256').update(s).digest('hex')

describe('Read back the frozen mailing file', () => {
  for (const channel of ['email', 'redstone'] as const) {
    const write = channel === 'redstone' ? buildRedstoneCsv : buildRecipientCsv
    it('matches every ' + channel + ' field by position while omitting contact and internal data', () => {
      const csv = write(rows)
      assert.doesNotMatch(csv, /secret|202-555|private-ref/)
      const result = readRecipientFile(channel, rows, Buffer.from(csv))
      assert.deepEqual(result, [
        ['Jordan & Jo', 'Sample', '12 EXAMPLE ST', 'UNIT 01', 'BOSTON', 'MA', '02108-0005', 'Example Club'],
        ['', '', '12 EXAMPLE ST', 'UNIT 02', 'BOSTON', 'MA', '02108-0005', 'Mock Inc.'],
      ])
      assert.ok(verifiedCsv(Buffer.from(csv), sha(csv)))
      assert.equal(readRecipientFile(channel, [], csv), null)
      assert.equal(readRecipientFile(channel === 'redstone' ? 'email' : 'redstone', rows, csv), null)
    })

    it('holds the entire ' + channel + ' file for a missing, repeated, reordered or changed cell or row', () => {
      const csv = write(rows)
      const [header, first, second] = csv.split('\n')
      for (const damaged of [
        csv.replace('State', 'City'), csv.replace('City,State', 'State,City'),
        csv.replace('Company', 'email'), csv.replace('Company', 'Company,Phone'),
        csv.replace('UNIT 02', 'UNIT 01'), csv.replace('02108-0005', '2108-0005'),
        csv.replace('Jordan & Jo', 'Jordan'), csv.replace('Mock Inc.', '=2+1'),
        csv.replace('UNIT 02', '"UNIT 02'), csv.replace('UNIT 02', 'UNIT,02'),
        '\uFEFF' + csv, csv.trimEnd(), csv + '\n', csv + second + '\n',
        header + '\n' + first + '\n', [header,first,first,''].join('\n'),
        [header,second,first,''].join('\n'), write([b,a]),
      ]) {
        assert.notEqual(damaged, csv)
        assert.equal(readRecipientFile(channel, rows, damaged), null)
        assert.equal(verifiedCsv(Buffer.from(damaged), sha(csv)), false)
      }
      const broken = Buffer.from(csv)
      broken[broken.indexOf('Sample')] = 0xff
      assert.equal(readRecipientFile(channel, rows, broken), null)
      if (channel === 'email') assert.equal(readRecipientFile(channel, rows, csv.replace('\n2,', '\n1,')), null)
      else assert.equal(readRecipientFile(channel, rows, csv.replace('Sample', '"Sample"')), null)
    })
  }

  it('keeps distinct Unicode spellings, apostrophes and quoted company names with no printer fallback', () => {
    const original = [{ ...a, first_name: 'Renée & 李', last_name: "O'Hara", company: 'École "Deux", Inc.' }]
    const csv = buildRecipientCsv(original)
    const parsed = readRecipientFile('email', original, Buffer.from(csv))
    assert.ok(parsed)
    assert.deepEqual(parsed[0].slice(0, 2), ['Renée & 李', "O'Hara"])
    assert.equal(parsed[0][7], original[0].company)
    assert.equal(readRecipientFile('email', original, csv.normalize('NFD')), null)
    assert.throws(() => buildRedstoneCsv(original), /review/)
    assert.equal(readRecipientFile('redstone', original, buildRedstoneCsv([a])), null)
  })

  it('holds spreadsheet hazards, malformed values and hidden direction changes in every printable field', () => {
    for (const key of ['first_name','last_name','company','address_line_1','address_line_2','city','state','zip_code']) {
      for (const value of ['=1', '+1', '-1', '@x', '\u200b =1', ' \uFF1D1', '\tdata', 'text\nline',
        'a\u2028b', 'a\u2029b', 'a\u202Eb', '\uFFFD', '\uD800', 1234]) {
        const invalid = [{ ...a, [key]: value }]
        assert.equal(recipientCellsSupported(invalid), false)
        assert.equal(readRecipientFile('email', invalid, buildRecipientCsv(invalid)), null)
      }
    }
  })
})
