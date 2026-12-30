import { z } from 'zod'
import type { ListDataSelection } from '../../types/orders'
import type { AccuzipRecord } from './accuzip-processor'

export const MAX_ROWS = 100_000

export function validationSource(list: ListDataSelection | undefined) {
  if (!list || list.uploadedFile) return null
  if (list.selectedListId) {
    return { source: 'saved_list' as const, mailingListId: list.selectedListId, expectedCount: list.totalRecords }
  }
  if (list.manualRecords?.length) return { source: 'list_builder' as const, records: list.manualRecords }
  return null
}

export const uploadSchema = z.object({
  columnMapping: z.object({
    firstName: z.string().optional(), lastName: z.string().optional(),
    address: z.string().min(1), address2: z.string().optional(),
    city: z.string().min(1), state: z.string().min(1), zipCode: z.string().min(1),
    email: z.string().optional(), phone: z.string().optional(), company: z.string().optional(),
  }),
  listData: z.discriminatedUnion('source', [
    z.object({
      source: z.literal('saved_list'),
      mailingListId: z.string().uuid(),
      expectedCount: z.number().int().positive().max(MAX_ROWS).optional(),
    }).strict(),
    z.object({
      source: z.literal('list_builder'),
      records: z.array(z.record(z.unknown())).min(1).max(MAX_ROWS),
    }).strict(),
  ]),
}).strict()

export function mapDirectRecords(
  rows: Record<string, unknown>[],
  mapping: z.infer<typeof uploadSchema>['columnMapping']
): AccuzipRecord[] {
  return rows.map((row, i) => {
    const value = (key?: string) => key && typeof row[key] === 'string' ? row[key].trim() : ''
    return {
      id: value('id') || String(i),
      first_name: value(mapping.firstName), last_name: value(mapping.lastName),
      address_line_1: value(mapping.address), address_line_2: value(mapping.address2),
      city: value(mapping.city), state: value(mapping.state), zip: value(mapping.zipCode),
      email: value(mapping.email), phone: value(mapping.phone), company: value(mapping.company),
    }
  })
}

type Page<T> = { data: T[] | null; count: number | null; error: unknown }

// Count exact rows on every page. Never rely on cached counts or the API's default row cap.
export async function readAllPages<T extends { id: string }>(
  fetchPage: (from: number, to: number) => PromiseLike<Page<T>>,
): Promise<T[]> {
  const rows: T[] = []
  let expected: number | undefined
  do {
    const { data, count, error } = await fetchPage(rows.length, rows.length + 499)
    if (error || !data || count == null || count > MAX_ROWS) throw new Error('Cannot load the complete list')
    expected ??= count
    if (count !== expected || (!data.length && rows.length < count)) throw new Error('List changed')
    rows.push(...data)
  } while (rows.length < expected)
  if (new Set(rows.map(r => r.id)).size !== expected || rows.length !== expected) throw new Error('List changed')
  return rows
}
