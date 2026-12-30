import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { isDeepStrictEqual } from 'node:util'
import type { AccuzipRecord } from './accuzip-processor'
import { mapDirectRecords, readAllPages, uploadSchema } from './accuzip-intake'
import { savedRecipients } from './saved-recipients'

type Input = z.infer<typeof uploadSchema>
type Failure = { error: string; status: 400 | 404 | 409 }
type Selection = { records: AccuzipRecord[]; mailingListId: string | null }

// Only these existing customer-list sources may supply a designer sample.
export const sampleRecordSource = z.enum(['order_upload', 'manual', 'imported', 'upload']).nullable()

const activeOwner = z.object({ id: z.string().uuid(), created_by: z.string(), is_active: z.literal(true) })

export function sameSavedInput(
  job: { column_mapping: unknown; records_data: unknown },
  selection: Selection, columns: Input['columnMapping'],
) {
  const meta = z.object({ mailingListId: z.string().uuid().nullable() }).safeParse(job.column_mapping)
  const mapping = uploadSchema.shape.columnMapping.safeParse(job.column_mapping)
  return meta.success && meta.data.mailingListId === selection.mailingListId &&
    mapping.success && isDeepStrictEqual(mapping.data, columns) && isDeepStrictEqual(job.records_data, selection.records)
}

// Rebuild the same input for the initial check and a later read-only review.
// Never rely on a matching count to prove the list is unchanged.
export async function validationSelection(
  supabase: SupabaseClient, userId: string, { listData, columnMapping }: Input, purpose: 'mailing' | 'designer' = 'mailing',
): Promise<Selection | Failure> {
  let records: AccuzipRecord[]
  if (listData.source === 'saved_list') {
    // Match the designer picker. Team membership alone never grants access to a list.
    const { data: list, error } = await supabase.from('mailing_lists')
      .select('id')
      .eq('id', listData.mailingListId)
      .eq('created_by', userId)
      .eq('is_active', true)
      .is('metadata->orderUploadStage', null)
      .maybeSingle()
    if (error) throw error
    if (!list || list.id !== listData.mailingListId) return { error: 'Mailing list not found', status: 404 }

    const rows = await readAllPages((from, to) =>
      supabase.from('mailing_list_records')
        .select('id,address_line1,address_line2,city,state,zip_code,first_name,last_name,email,phone,additional_data,metadata,data_source,mailing_lists!inner(id,created_by,is_active)', { count: 'exact' })
        .eq('mailing_lists.created_by', userId)
        .eq('mailing_lists.is_active', true)
        .is('mailing_lists.metadata->orderUploadStage', null)
        .eq('mailing_list_id', list.id)
        .eq('status', 'active')
        .order('created_at').order('id')
        .range(from, to)
    )
    for (const row of rows) {
      const parent = activeOwner.safeParse(row.mailing_lists)
      if (!parent.success || parent.data.id !== list.id || parent.data.created_by !== userId ||
          (purpose === 'designer' && !sampleRecordSource.safeParse(row.data_source).success)) {
        return { error: 'Review the selected mailing list.', status: 409 }
      }
    }
    if (listData.expectedCount != null && rows.length !== listData.expectedCount) {
      return { error: 'The list changed. Select it again before you continue.', status: 409 }
    }
    const saved = savedRecipients(rows)
    if (!saved) return { error: 'Review the uploaded columns and row order.', status: 409 }
    records = saved
  } else {
    records = mapDirectRecords(listData.records, columnMapping)
  }
  if (!records.length || new Set(records.map(r => r.id.toLowerCase())).size !== records.length) {
    return { error: 'Use a nonempty list with unique record IDs.', status: 400 }
  }
  const mailingListId = listData.source === 'saved_list' ? listData.mailingListId : null
  return { records, mailingListId }
}
