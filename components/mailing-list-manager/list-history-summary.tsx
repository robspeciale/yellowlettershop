'use client'

import { useEffect, useState } from 'react'
import { getListVersionHistory, type VersionScope, type VersionSummary } from '@/lib/mailing-lists/verified-list-history'
import { historyHold } from '@/lib/mailing-lists/list-recovery'

type Result = { listId: string; scope: VersionScope; versions: VersionSummary[] | null }

export function ListHistorySummary({ listId, scope }: { listId: string; scope: VersionScope }) {
  const [result, setResult] = useState<Result>()
  useEffect(() => {
    const request = new AbortController()
    const signal = AbortSignal.any([scope.signal, request.signal])
    const show = (versions: VersionSummary[] | null) => {
      if (!signal.aborted) setResult({ listId, scope, versions })
    }
    void getListVersionHistory(listId, { ...scope, signal }).then(show, () => show(null))
    return () => request.abort()
  }, [listId, scope])

  if (scope.signal.aborted) return null
  if (result?.scope !== scope || result.listId !== listId) {
    return <p role="status" className="text-sm">Checking version history…</p>
  }
  if (!result.versions) return <p role="alert" className="text-sm">{historyHold.error} Your list has not changed.</p>
  return (
    <ol aria-label="Recorded versions" className="divide-y text-sm">
      {result.versions.map(({ version_number, created_at, record_count }) => (
        <li key={version_number} className="flex flex-wrap items-baseline justify-between gap-x-3 gap-y-1 py-3">
          <div>
            <p className="font-medium">Version {version_number}</p>
            <time dateTime={created_at} className="text-muted-foreground">
              {new Date(created_at).toLocaleDateString('en-US', { month: 'short', day: 'numeric', year: 'numeric' })}
            </time>
          </div>
          <span className="tabular-nums">{record_count.toLocaleString()} {record_count === 1 ? 'record' : 'records'}</span>
        </li>
      ))}
    </ol>
  )
}
