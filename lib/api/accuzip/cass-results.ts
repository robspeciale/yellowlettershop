import { z } from 'zod'
import type { RecordVerdict } from '../../orders/accuzip-processor'
import { type BatchRow, ProviderError, rowRef } from './direct-mail'

const resultRow = z.object({
  ylsref: z.string().trim().min(1),
  address: z.string().trim(), address2: z.string().trim(), city: z.string().trim(),
  st: z.string().trim(), zip: z.string().trim(), zip4: z.string().trim(),
  status_: z.string().trim(), dpv_: z.string(), vacant_: z.string().trim(),
  dpvnotes_: z.string(), dpvext_: z.string(),
})
const count = z.union([z.string().regex(/^\d+$/), z.number().int().nonnegative()]).transform(Number)
const envelope = z.object({
  success: z.literal(true), TotalRows: count, NoFilteredRows: count,
  Addresses: z.object({ Rows: z.array(resultRow) }),
})

function reject(reason: string): RecordVerdict {
  return { valid: false, errors: [reason] }
}

function verdict(row: z.infer<typeof resultRow>, source: BatchRow): RecordVerdict {
  // AccuZIP can mark the street valid even when the unit is missing or the building is vacant.
  const dpv = row.dpv_
  if (dpv[0] === 'D') return reject('Apartment or suite number required')
  if (dpv[0] === 'S') return reject('Apartment or suite number could not be confirmed')
  if (dpv[0] !== 'Y' || row.status_ !== 'V') return reject('Delivery point could not be confirmed')
  if (dpv[2] === 'Y') return reject('Delivery point flagged as a false positive')
  if (dpv[3] === 'Y' || row.vacant_ === 'Y') return reject('Address is vacant')
  if (!/^Y[YN ]N[N ][YN ]/.test(dpv) || row.vacant_ !== 'N' || row.dpvext_ !== 'Y') {
    return reject('Incomplete delivery confirmation')
  }
  // No-stat code 04 denotes an active college, military or other USPS delivery point.
  if (dpv[4] === 'Y' && !row.dpvnotes_.includes('04')) return reject('Delivery is not confirmed at this location')

  const zip = /^(\d{5})(?:-(\d{4}))?$/.exec(row.zip)
  if (!row.address || !row.city || !/^[A-Z]{2}$/.test(row.st) || !zip ||
      !/^\d{4}$/.test(row.zip4) || (zip[2] && zip[2] !== row.zip4)) {
    throw new ProviderError('incomplete standardized address')
  }
  const second = String(source.address_line_2 ?? source.address_line2 ?? '').trim()
  const unit = (first: string, extra: string) => {
    const token = /(?:\b(?:UNIT|SUITE|STE|APARTMENT|APT)\.?\s*#?|#)\s*([\w-]+)$/i
    const line = (extra || first).trim().toUpperCase()
    return line.match(token)?.[1] ?? (extra ? line : '')
  }
  const original = String(source.address_line_1 ?? source.address_line1 ?? '')
  if (unit(original, second) !== unit(row.address, row.address2)) return reject('Check the second address line')
  return {
    valid: true,
    standardized: {
      line1: row.address, line2: row.address2, city: row.city, state: row.st,
      zip: zip[1], plus4: row.zip4,
    },
  }
}

export function cassResults(raw: string, records: BatchRow[]) {
  let payload: unknown
  try {
    payload = JSON.parse(raw)
  } catch {
    throw new ProviderError('invalid results')
  }
  const result = envelope.safeParse(payload)
  if (!result.success || result.data.TotalRows !== records.length || result.data.NoFilteredRows !== 0 ||
      result.data.Addresses.Rows.length !== records.length) throw new ProviderError('partial results')
  const rows = new Map(result.data.Addresses.Rows.map(row => [row.ylsref, row]))
  return records.map((source, i) => {
    const row = rows.get(rowRef(i))
    if (!row) throw new ProviderError('unmatched row')
    return { recordId: source.id, ...verdict(row, source) }
  })
}
