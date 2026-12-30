import { NextRequest, NextResponse } from 'next/server'
import { sampleQuery } from '@/lib/orders/sample-reference'
import { findSamples } from '@/lib/orders/sample-recipient'
import { privateOrderRequest } from '@/lib/orders/private-request'
import type { AuthenticatedRequest } from '@/lib/auth/middleware'
import { createClient } from '@/utils/supabase/service'
import {
  mapRowToRecipientDTO,
  parseRecipientsQuery,
} from '@/components/designer/preview/recipient-dto'

// Free text stays in the private body. Only this route resolves the
// authenticated editor's source into a selectable recipient reference.
export const POST = privateOrderRequest(async (request: NextRequest, { userId }) => {
  const query = sampleQuery.safeParse(await request.json().catch(() => null))
  if (!query.success || request.nextUrl.search || request.signal.aborted) {
    return NextResponse.json({ error: 'Invalid recipient request' }, { status: 400 })
  }
  try {
    return await findSamples({ db: createClient(), req: request, owner: userId }, query.data)
  } catch {
    return NextResponse.json({ error: 'Unable to check these recipients.' }, { status: 503 })
  }
})

// Legacy owner directory reads cannot produce a personalized proof.
// Keep their existing paging. Never use a job ID alone as an order selector.
export const GET = privateOrderRequest(
  async (request: NextRequest, { userId }: AuthenticatedRequest): Promise<NextResponse> => {
    try {
      const params = request.nextUrl.searchParams
      if (['kind', 'jobId', 'listId', 'search', 'limit', 'offset'].some(k => params.getAll(k).length > 1)) {
        return NextResponse.json({ error: 'Invalid recipient request' }, { status: 400 })
      }
      if (params.get('kind') === 'order' || params.has('jobId') || params.has('search')) {
        return NextResponse.json({ error: 'Open the current design to select a recipient.' }, { status: 409 })
      }
      const supabase = createClient()
      const query = parseRecipientsQuery(params)
      if (query.kind === 'lists') {
        const { data, error } = await supabase
          .from('mailing_lists')
          .select('id,name,record_count')
          .eq('created_by', userId)
          .eq('is_active', true).is('metadata->orderUploadStage', null)
          .order('created_at', { ascending: false })
          .order('id', { ascending: false })
        if (error) throw error
        const lists = (data ?? []).map((row: Record<string, unknown>) => ({
          id: String(row.id ?? ''),
          name:
            typeof row.name === 'string' && row.name.trim() ? row.name : 'Untitled list',
          recordCount:
            typeof row.record_count === 'number' ? row.record_count : undefined,
        }))
        return NextResponse.json({ lists }, { headers: { 'Cache-Control': 'private, no-store' } })
      }

      if (!query.listId) {
        return NextResponse.json(
          { error: 'listId is required for records' },
          { status: 400 },
        )
      }

      // Defense-in-depth: the service client bypasses RLS, so confirm the
      // list belongs to this user before exposing its records.
      const { data: listRow, error: listError } = await supabase
        .from('mailing_lists')
        .select('id')
        .eq('id', query.listId)
        .eq('created_by', userId)
        .eq('is_active', true).is('metadata->orderUploadStage', null)
        .maybeSingle()
      if (listError) throw listError
      if (!listRow) {
        return NextResponse.json({ error: 'List not found' }, { status: 404 })
      }

      // A list can be archived or transferred between the lookup and the page read.
      const recordsQuery = supabase
        .from('mailing_list_records')
        .select('*, mailing_lists!inner()', { count: 'exact' })
        .eq('mailing_list_id', query.listId)
        .eq('mailing_lists.created_by', userId)
        .eq('mailing_lists.is_active', true).is('mailing_lists.metadata->orderUploadStage', null)

      const { data, error, count } = await recordsQuery
        .order('created_at', { ascending: false })
        .order('id', { ascending: false })
        .range(query.offset, query.offset + query.limit - 1)
      if (error) throw error

      const records = (data ?? []).map((row) =>
        mapRowToRecipientDTO(row as Record<string, unknown>),
      )
      return NextResponse.json({ records, count: count ?? records.length }, { headers: { 'Cache-Control': 'private, no-store' } })
    } catch {
      return NextResponse.json({ error: 'Failed to load recipients' }, { status: 500 })
    }
  },
)
