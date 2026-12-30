'use client'

import { useEffect } from 'react'
import useSWR from 'swr'
import { useListSession } from '@/components/mailing-list-manager/private-list-session'
import { createClient } from '@/utils/supabase/client'

type Source = ReturnType<typeof useListSession>['db']

export function useListCollection<T>(load: (db: Source, owner: string, signal: AbortSignal) => Promise<T[]>) {
  const { db, owner, signal, verify } = useListSession()
  const { data, error, mutate } = useSWR(['mailing_lists', owner], async () => {
    signal.throwIfAborted()
    const rows = await load(db, owner, signal)
    await verify(signal)
    signal.throwIfAborted()
    return rows
  }, { compare: Object.is })

  useEffect(() => {
    // Events invalidate this cache only. Never display the event payload.
    const client = createClient()
    const channel = client.channel('mailing-lists-changes')
    for (const table of ['mailing_lists', 'mailing_list_tags', 'tags']) {
      const filter = table === 'tags' ? { filter: 'user_id=eq.' + owner } : {}
      channel.on('postgres_changes', { event: '*', schema: 'public', table, ...filter }, () => {
        if (!signal.aborted) void mutate()
      })
    }
    channel.subscribe()
    return () => { void client.removeChannel(channel) }
  }, [signal, mutate, owner])

  return {
    rows: signal.aborted || error ? [] : data ?? [],
    isLoading: !error && !data,
    error,
    mutate,
  }
}
