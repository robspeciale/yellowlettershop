import { v4 } from 'uuid'
import { z } from 'zod'
import { orderUploadId } from './upload-id'
import { parse } from 'csv-parse/browser/esm/sync'
import { MAX_ROWS } from './accuzip-intake'
import { uploadObjects } from './upload-headers'

export interface PersistUploadResult {
  mailingListId: string
  recordCount: number
  name: string
}

/** The mapping preview and final upload must parse exactly the same rows. */
export async function readUpload(file: File): Promise<Record<string, string>[]> {
  let table: string[][]
  if (/\.xlsx$/i.test(file.name)) {
    const { parseExcelBuffer } = await import('../utils/excel-parser')
    const workbook = await parseExcelBuffer(await file.arrayBuffer())
    const sheets = workbook.sheets.filter(s => s.data.length)
    if (sheets.length !== 1) throw new Error('Use one worksheet per upload.')
    table = sheets[0].data.map(row => row.map(value => {
      if (value != null && typeof value === 'object') throw new Error('Export the worksheet as CSV before uploading.')
      return String(value ?? '')
    }))
  } else if (/\.csv$/i.test(file.name)) {
    const bytes = await file.arrayBuffer()
    const text = new TextDecoder('utf-8', { fatal: true }).decode(bytes)
    table = parse(text, { skip_empty_lines: true })
  } else {
    throw new Error('Upload a CSV or XLSX file.')
  }
  if (table.length < 2 || table.length - 1 > MAX_ROWS) throw new Error('Upload 1 to 100,000 records.')
  return uploadObjects(table)
}

// Retry the same selected File, even after remounting the mapping step.
// Keep neither the file nor a list of customer attempts in browser storage.
const attempts = new WeakMap<File, string>()
export class UploadConflict extends Error {}

const confirmation = z.object({
  mailingListId: z.string().uuid(), name: z.string().min(1).max(255),
  recordCount: z.number().int().positive().max(MAX_ROWS),
}).strict()

export async function persistUploadedList(
  file: File,
  mappedFields: Record<string, string | null>,
  name?: string,
  signal?: AbortSignal,
  request: (path: string, options?: RequestInit) => Promise<Response> = fetch,
): Promise<PersistUploadResult> {
  const rows = await readUpload(file)
  signal?.throwIfAborted()
  const uploadId = attempts.get(file) ?? v4()
  attempts.set(file, uploadId)
  const listName = (name ?? file.name).trim()
  const res = await request('/api/orders/upload-list', {
    method: 'POST',
    headers: { 'Content-Type': 'application/json' },
    body: JSON.stringify({ uploadId, name: listName, mappedFields, rows }),
    signal,
  })
  signal?.throwIfAborted()
  if (res.status === 409) throw new UploadConflict("We could not verify this save. Check your saved lists before trying again.")
  if (!res.ok) throw new Error('Unable to save the full list. Check your file and try again.')
  const result = confirmation.safeParse(await res.json().catch(() => null))
  signal?.throwIfAborted()
  if (!result.success || result.data.mailingListId !== orderUploadId(uploadId) ||
      result.data.recordCount !== rows.length || result.data.name !== listName) {
    throw new UploadConflict('The saved list does not match the uploaded file. Check your saved lists before trying again.')
  }
  return result.data
}
