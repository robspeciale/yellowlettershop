import { NextRequest, NextResponse } from 'next/server'
import { z } from 'zod'
import { REQUIRED_FIELDS } from '@/components/shared/column-mapping/types'
import type { AuthenticatedRequest } from '@/lib/auth/middleware'
import { privateOrderRequest } from '@/lib/orders/private-request'
import { createClient } from '@/utils/supabase/service'
import { noCache } from '@/lib/orders/history-page'
import { isDeepStrictEqual } from 'node:util'
import { uploadClaim, uploadRecord, recoverUpload, uploadTeam, verifyUpload } from '@/lib/orders/upload-recovery'
import { uniqueUploadHeaders, damagedCell } from '@/lib/orders/upload-headers'
import { MAX_ROWS, readAllPages } from '@/lib/orders/accuzip-intake'

function reply(body: unknown, options?: { status: number }) {
  return NextResponse.json(body, { ...options, headers: noCache })
}

export const GET = privateOrderRequest(async (_req, { userId }) => {
  try {
    const db = createClient()
    const lists = await readAllPages((from, to) =>
      db.from('mailing_lists')
        .select('id,name', { count: 'exact' })
        .eq('created_by', userId).eq('is_active', true).is('metadata->orderUploadStage', null)
        .order('created_at', { ascending: false }).order('id')
        .range(from, to)
    )
    return reply({ lists })
  } catch {
    return reply({ error: 'Could not load mailing lists.' }, { status: 500 })
  }
})

const BATCH_SIZE = 500
const cell = z.union([z.string(), z.number().finite(), z.boolean(), z.null()]).refine(value => !damagedCell(value))
// Check raw names before record parsing can discard reserved keys.
const rowInput = z.custom<Record<string, unknown>>(value => !!value && typeof value === 'object' &&
  !Array.isArray(value) && uniqueUploadHeaders(Object.keys(value))).pipe(z.record(cell))

const UploadListSchema = z.object({
  uploadId: z.string().uuid().optional(),
  name: z.string().trim().min(1).max(255).optional(),
  mappedFields: z.record(z.string().trim().min(1).nullable()),
  rows: z.array(rowInput).min(1).max(MAX_ROWS),
}).refine(({ mappedFields, rows }) => {
  // A blank cell is valid input for review. A missing source column is not.
  const columns = Object.values(mappedFields).filter((column): column is string => column !== null)
  const headers = Object.keys(rows[0] ?? {})
  return REQUIRED_FIELDS.every(field => mappedFields[field]) && uniqueUploadHeaders(columns) &&
    columns.every(column => headers.includes(column)) &&
    rows.every(row => Object.keys(row).length === headers.length && headers.every(key => Object.hasOwn(row, key)))
})

export const POST = privateOrderRequest(async (req: NextRequest, { userId }: AuthenticatedRequest) => {
  try {
    const body = UploadListSchema.safeParse(await req.json().catch(() => null))
    if (!body.success) return reply({ error: 'Invalid request' }, { status: 400 })
    const { name, uploadId, rows } = body.data

    const supabase = createClient()

    const teamId = await uploadTeam(supabase, userId)

    const listName =
      name && name.length > 0
        ? name
        : `Order upload ${new Date().toISOString().slice(0, 10)}`

    // Older callers without an attempt ID still create a new list.
    const claim = uploadId ? uploadClaim(uploadId, body.data) : null
    const metadata = { ...claim?.metadata, orderUploadStage: 'pending' }
    const { data: list, error: listError } = await supabase
      .from('mailing_lists')
      .insert({
        ...claim,
        metadata,
        name: listName,
        created_by: userId,
        team_id: teamId,
        record_count: 0,
        source_type: 'upload',
        is_active: false,
        created_at: new Date().toISOString(),
        updated_at: new Date().toISOString(),
      })
      .select('id,updated_at')
      .single()

    if (claim && listError?.code === '23505') {
      const prior = await recoverUpload(supabase, userId, teamId, claim, body.data)
      return prior
        ? reply(prior)
        : reply({ error: 'Could not verify this upload.' }, { status: 409 })
    }
    if (listError || !list?.id || (claim && list.id !== claim.id)) {
      return reply({ error: 'Failed to create mailing list' }, { status: 500 })
    }

    // Only a newly reserved, still-empty shell can be discarded safely.
    // Keep any partial or ambiguous records unavailable for reconciliation.
    const discardEmptyUpload = async () => {
      if (!list.updated_at || await uploadTeam(supabase, userId) !== teamId) return
      const pending = supabase.from('mailing_lists').delete()
        .eq('id', list.id).eq('created_by', userId).eq('is_active', false)
        .eq('record_count', 0).eq('source_type', 'upload').eq('updated_at', list.updated_at)
        .eq('name', listName).eq('metadata', JSON.stringify(metadata))
      const { error } = await (teamId === null ? pending.is('team_id', null) : pending.eq('team_id', teamId))
      if (error) console.error('Could not discard an incomplete upload')
    }
    for (let i = 0; i < rows.length; i += BATCH_SIZE) {
      const batch = rows.slice(i, i + BATCH_SIZE).map((_, offset) => uploadRecord(list.id, body.data, i + offset))
      const { count, error } = await supabase.from('mailing_list_records').insert(batch, { count: 'exact' })
      if (error || count !== batch.length) {
        if (i === 0 && error) await discardEmptyUpload()
        return reply({ error: 'Failed to persist uploaded records' }, { status: 500 })
      }
    }

    // Validation reads only active rows. Check that set and the trigger-maintained total before publishing.
    const { count, error: countError } = await supabase.from('mailing_list_records')
      .select('id', { count: 'exact', head: true })
      .eq('mailing_list_id', list.id).eq('status', 'active')
    if (countError || count !== rows.length) {
      return reply({ error: 'Failed to persist uploaded records' }, { status: 500 })
    }

    const checked = await verifyUpload(supabase, userId, teamId, list.id, claim, {
      ...body.data, name: listName,
    }, false)
    if (!checked?.version) {
      // An unconfirmed stage might contain someone else's correction.
      // Leave it inactive. Never delete or publish it on a failed comparison.
      return reply({ error: 'Could not verify this upload.' }, { status: 409 })
    }

    const publish = supabase.from('mailing_lists')
      .update({ is_active: true, updated_at: new Date().toISOString(), metadata: claim?.metadata ?? null })
      .eq('id', list.id).eq('created_by', userId).eq('is_active', false).eq('record_count', count)
      .eq('source_type', 'upload').eq('updated_at', checked.updated).eq('name', listName)
      .eq('metadata->>orderUploadStage', checked.version)
    const scoped = teamId === null ? publish.is('team_id', null) : publish.eq('team_id', teamId)
    const { data: published, error: publishError } = await scoped
      .select('id,name,record_count,created_by,team_id,is_active,source_type,metadata').maybeSingle()
    if (publishError) return reply({ error: 'Failed to confirm uploaded list' }, { status: 500 })
    if (!published || published.id !== list.id || published.record_count !== count ||
        published.name !== listName || published.created_by !== userId || published.team_id !== teamId ||
        published.is_active !== true || published.source_type !== 'upload' ||
        !isDeepStrictEqual(published.metadata, claim?.metadata ?? null)) {
      return reply({ error: 'Could not verify this upload.' }, { status: 409 })
    }
    return reply({ mailingListId: list.id, recordCount: count, name: listName })
  } catch {
    return reply({ error: 'Failed to persist uploaded list' }, { status: 500 })
  }
})
