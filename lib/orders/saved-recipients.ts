import { z } from 'zod'
import { dbRecordToAccuzip } from './upload-list-mapper'
import { damagedCell, uniqueUploadHeaders } from './upload-headers'

type Row = Record<string, unknown>
const object = (v: unknown): Row =>
  v && typeof v === 'object' && !Array.isArray(v) ? v as Row : {}

const details = z.object({
  uploadRow: z.number().int().safe().nonnegative(),
  uploadVersion: z.literal(1),
  uploadCompany: z.string().refine(key => uniqueUploadHeaders([key])).nullable(),
})

export function uploadMetadata(index: number, company: string | null | undefined) {
  return { uploadRow: index, uploadVersion: 1, uploadCompany: company ?? null }
}

// The order wizard saves mapped addresses in typed columns. Its unused source
// columns stay private even if their names resemble printed address fields.
function savedAddress(row: Row) {
  const meta = object(row.metadata)
  const uploaded = row.data_source === 'order_upload' || Object.hasOwn(meta, 'uploadRow') ||
    Object.hasOwn(meta, 'uploadVersion') || Object.hasOwn(meta, 'uploadCompany')
  return dbRecordToAccuzip(uploaded ? { ...row, additional_data: {} } : row, '')
}

// For a historical suppression retain both plausible destinations. Only the
// confirmed mapping can supply a new piece, but either address must block it.
export function savedExclusions(row: Row) {
  const current = savedAddress(row)
  if ('uploadVersion' in object(row.metadata)) return [{ ...current }]
  const legacy = dbRecordToAccuzip(row, '')
  if (legacy.address_line_1 === current.address_line_1 && legacy.address_line_2 === current.address_line_2 &&
      legacy.zip === current.zip) return [{ ...current }]
  return [{ ...current }, { ...legacy }]
}

function readRow(row: Row) {
  const meta = object(row.metadata)
  const extra = object(row.additional_data)
  const address = savedAddress(row)
  if (!address.id || Object.values(address).some(damagedCell)) return null
  if ('uploadVersion' in meta || 'uploadCompany' in meta) {
    const result = details.safeParse(meta)
    if (!result.success) return null
    const { uploadRow: position, uploadCompany: column } = result.data
    // The selected column is preserved even when a customer left it blank.
    if (column !== null && (!Object.hasOwn(extra, column) || typeof extra[column] !== 'string')) return null
    const company = column === null ? '' : extra[column] as string
    if (damagedCell(company)) return null
    return { position, column, format: 'selected', record: { ...address, company } }
  }

  const company = String(extra.company ?? extra.Company ?? '')
  if ('uploadRow' in meta || row.data_source === 'order_upload') {
    // An old upload has no durable distinction between a selected business
    // name and an extra called Company. Never infer an optional mapping.
    const position = meta.uploadRow
    if (typeof position !== 'number' || !Number.isSafeInteger(position) || position < 0 ||
        company || (!address.address_line_2 && extra.address_line_2) ||
        (!address.address_line_1 && (extra.address_line_1 || extra.address)) ||
        (!address.zip && (extra.zip || extra.zipcode))) return null
    return { position, column: null, format: 'legacy', record: { ...address, company: '' } }
  }
  return { position: null, column: null, format: 'saved', record: { ...address, company } }
}

// Validation and every later recipient recheck use this same reconstruction.
// Exclusions can leave gaps in upload positions, but never allow ties.
export function savedRecipients(rows: readonly Row[]) {
  const positions = new Set<number>()
  const selected: NonNullable<ReturnType<typeof readRow>>[] = []
  for (const row of rows) {
    const item = readRow(row)
    if (!item || (selected.length && (item.format !== selected[0].format ||
        item.column !== selected[0].column))) return null
    if (item.position !== null) {
      if (positions.has(item.position)) return null
      positions.add(item.position)
    }
    selected.push(item)
  }
  if (positions.size) selected.sort((a, b) => Number(a.position) - Number(b.position))
  return selected.map(item => item.record)
}
