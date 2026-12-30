import { parse } from 'csv-parse/sync'
import { recipientCellsSupported } from './dispatch-core'
import { redstonePreservesRecipients } from './redstone-core'

type Row = Record<string, unknown>
type Channel = 'redstone' | 'email'

// Read the finished file independently of the writer. Never use an incoming
// header as an object key or treat the supplier file as the source of truth.
const headings = {
  redstone: ['First', 'Last', 'address', 'address2', 'City', 'State', 'zip', 'Company'],
  email: ['Record_ID', 'First_Name', 'Last_Name', 'Address_1', 'Address_2', 'City', 'State', 'Zip_Code', 'Company'],
}
const fields = ['first_name', 'last_name', 'address_line_1', 'address_line_2', 'city', 'state', 'zip_code', 'company']

function same(a: string[], b: string[]) {
  return a.length === b.length && a.every((value, i) => value === b[i])
}

// Only call with a separately verified, ordered selection. Return the exact
// eight imprint cells or hold the entire file, without logging any cell data.
export function readRecipientFile(channel: Channel, records: Row[], file: string | Uint8Array) {
  if ((channel !== 'redstone' && channel !== 'email') || !records.length ||
      !recipientCellsSupported(records) || (channel === 'redstone' && !redstonePreservesRecipients(records))) {
    return null
  }
  let table: string[][]
  try {
    const text = typeof file === 'string' ? file :
      new TextDecoder('utf-8', { fatal: true, ignoreBOM: true }).decode(file)
    if (!text.endsWith('\n') || text.includes('\r') || (channel === 'redstone' && text.includes('"'))) return null
    table = parse(text, {
      columns: false, cast: false, trim: false, skip_empty_lines: false,
      record_delimiter: '\n', to: records.length + 2,
    })
  } catch {
    // Decoder and parser errors can contain the private address or raw row.
    return null
  }
  if (table.length !== records.length + 1 || !same(table[0], headings[channel])) return null
  const rows = table.slice(1)
  for (const [index, row] of rows.entries()) {
    if (channel === 'email' && row.shift() !== String(index + 1)) return null
    if (!same(row, fields.map(key => String(records[index][key] ?? '')))) return null
  }
  return rows
}
