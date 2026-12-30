'use client'

import { useEffect, useMemo, useState } from 'react'
import { useListSession } from '@/components/mailing-list-manager/private-list-session'
import { readRecordPage, type DirectoryRecord } from '@/lib/mailing-lists/manager-rows'
import type { ListDirectory } from './useListData'

type Slice = { rows: DirectoryRecord[]; total: number }
type Result = { request: object; slice: Slice | null }

export function useRecordPage(
  directory: ListDirectory, page: number, size: number, sort: { column: string; direction: 'asc' | 'desc' },
) {
  const { db, signal, verify } = useListSession()
  const { view, lists, loading, failed } = directory
  const [loaded, setLoaded] = useState<Result>()
  const [refresh, reload] = useState(0)
  const refreshRecords = () => reload(attempt => attempt + 1)

  // Show a result only for this exact request. Guard both the first render
  // after changing selections and a response arriving after a newer request.
  const request = useMemo(() => {
    if (loading || failed || view.kind === 'lists') return null
    return { view, lists, page, size, refresh, sort }
  }, [loading, failed, view, lists, page, size, refresh, sort])

  useEffect(() => {
    if (!request || signal.aborted) return
    const controller = new AbortController()
    const pending = AbortSignal.any([signal, controller.signal])
    async function read(target: NonNullable<typeof request>) {
      const { view, lists, page, size } = target
      const selected = view.kind === 'selected' ? view.id : undefined
      const visible = new Set(lists.map(list => list.id))
      const offset = (page - 1) * size
      try {
        if (view.kind === 'selected' && (!selected || !visible.has(selected))) {
          throw Error('List unavailable')
        }
        const { data: rows, count: total } = await readRecordPage(
          db, view, { limit: size, offset, sort: target.sort, signal: pending },
        )
        if (pending.aborted) return
        if (!Number.isSafeInteger(total) || total < 0 ||
            rows.length !== Math.max(0, Math.min(size, total - offset)) ||
            new Set(rows.map(row => row.id)).size !== rows.length ||
            rows.some(row => !row.id || !row.mailing_list_id || !visible.has(row.mailing_list_id) ||
              (selected && row.mailing_list_id !== selected))) {
          throw Error('Unverified records')
        }
        await verify(pending)
        if (!pending.aborted) setLoaded({ request: target, slice: { rows, total } })
      } catch {
        if (!pending.aborted) setLoaded({ request: target, slice: null })
      }
    }
    void read(request)
    return () => controller.abort()
  }, [db, signal, request, verify])

  const current = request && loaded?.request === request && !signal.aborted ? loaded.slice : undefined
  return {
    records: current?.rows ?? [],
    totalRecords: current?.total ?? 0,
    recordsLoading: Boolean(request && current === undefined),
    recordsFailed: current === null,
    refreshRecords,
  }
}
