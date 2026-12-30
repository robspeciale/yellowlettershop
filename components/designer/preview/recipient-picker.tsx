"use client"

import { useCallback, useEffect, useRef, useState } from "react"
import { Loader2, Search } from "lucide-react"
import { viewerHeader } from "@/lib/orders/history-page"
import { sampleLists, sampleResults, type SampleChoice, type SampleQuery } from "@/lib/orders/sample-reference"

type Props = {
  request: (path: string, options?: RequestInit) => Promise<Response>
  held: boolean
  onSelect: (recipient: SampleChoice | null | undefined, choose?: boolean) => void
  onUnavailable: () => void
  selectedId?: string
  orderJob?: string | null
  draftId?: string
  revision?: string
}

export function RecipientPicker({
  request, onSelect, onUnavailable, selectedId, orderJob, draftId, revision, held,
}: Props) {
  const requireChoice = useRef(false)
  const [lists, setLists] = useState<{ id: string; name: string }[]>([])
  const [listId, setListId] = useState("")
  const [records, setRecords] = useState<SampleChoice[]>([])
  const [search, setSearch] = useState("")
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState<string | null>(null)

  const read = useCallback(async (query: SampleQuery, signal: AbortSignal) => {
    const result = await request("/api/designer/recipients", {
      method: "POST", signal, headers: { "Content-Type": "application/json" },
      body: JSON.stringify(query),
    })
    if (result.status !== 200 || result.headers.get(viewerHeader) !== "matched") {
      throw Error("Check the current account and mailing.")
    }
    const data: unknown = await result.json()
    signal.throwIfAborted()
    return data
  }, [request])

  // A linked order can never fall back to a different saved list.
  useEffect(() => {
    if (held || orderJob !== undefined || lists.length) return
    const controller = new AbortController()
    const { signal } = controller
    void read({ kind: "lists" }, signal).then(data => {
      if (signal.aborted) return
      const { lists } = sampleLists.parse(data)
      if (new Set(lists.map(list => list.id)).size !== lists.length) throw Error('Check the list selection.')
      setLists(lists)
      if (lists.length) setListId(lists[0].id)
      else {
        onSelect(null)
        setLoading(false)
      }
    }).catch(() => {
      if (!signal.aborted) onUnavailable()
    })
    return () => controller.abort()
  }, [read, onSelect, onUnavailable, orderJob, held, lists.length])

  const clear = useCallback(() => {
    onSelect(undefined)
    setRecords([])
    setLoading(true)
    setError(null)
  }, [onSelect])

  useEffect(() => {
    if (held) {
      // Preserve the source selector, remove the stale names and require a
      // deliberate selection before rendering another recipient.
      requireChoice.current = true
      setRecords([])
      setLoading(false)
      setSearch("")
      return
    }
    if (orderJob === null) {
      onSelect(null)
      setLoading(false)
      setError("Validate this order to preview recipient details.")
      return
    }
    if (!orderJob && !listId) return
    if (orderJob && (!draftId || !revision)) {
      onUnavailable()
      return
    }
    clear()
    const query: SampleQuery = orderJob && draftId && revision
      ? { kind: "order", jobId: orderJob, draftId, revision, search }
      : { kind: "records", listId, search }
    const controller = new AbortController()
    const { signal } = controller
    const timer = window.setTimeout(() => {
      void read(query, signal).then(data => {
        if (signal.aborted) return
        const { records } = sampleResults.parse(data)
        if (new Set(records.map(r => r.recipient.fingerprint)).size !== records.length ||
            new Set(records.map(({ recipient: r }) => r.kind === "records" ? r.recordId : r.index)).size !== records.length ||
            records.some(({ recipient: ref }) => query.kind === "order"
              ? ref.kind !== "order" || ref.draftId !== query.draftId ||
                ref.revision !== query.revision || ref.jobId !== query.jobId
              : ref.kind !== "records" || ref.listId !== query.listId)) {
          throw Error("Recipient selection changed.")
        }
        setRecords(records)
        if (requireChoice.current) onSelect(undefined, true)
        else onSelect(records[0] ?? null)
        setLoading(false)
      }).catch(() => {
        if (!signal.aborted) onUnavailable()
      })
    }, search ? 180 : 0)
    return () => {
      window.clearTimeout(timer)
      controller.abort()
    }
  }, [read, listId, search, clear, onSelect, onUnavailable, orderJob, draftId, revision, held])

  return (
    <div className="space-y-3">
      <div>
        <p className="text-[11px] font-semibold uppercase tracking-wide text-muted-foreground">
          {orderJob !== undefined ? "Recipients in this order" : "Mailing list"}
        </p>
        {orderJob === undefined && (lists.length === 0 ? (
          !held && !loading && !error && <p className="mt-1 text-sm text-muted-foreground">No saved lists yet.</p>
        ) : (
          <select
            aria-label="Mailing list"
            className="mt-1 h-9 w-full rounded-md border border-input bg-background px-2 text-sm text-foreground"
            value={listId}
            onChange={(e) => { clear(); setSearch(""); setListId(e.target.value) }}
          >
            {lists.map((l) => (
              <option key={l.id} value={l.id}>
                {l.name}
              </option>
            ))}
          </select>
        ))}
      </div>
      <div className="relative">
        <Search className="pointer-events-none absolute left-2 top-1/2 h-4 w-4 -translate-y-1/2 text-muted-foreground" />
        <input
          className="h-9 w-full rounded-md border border-input bg-background pl-8 pr-2 text-sm text-foreground placeholder:text-muted-foreground"
          placeholder="Search recipients"
          aria-label="Search recipients"
          maxLength={200}
          disabled={!listId && !orderJob}
          value={search}
          onChange={(e) => { clear(); setSearch(e.target.value) }}
        />
      </div>
      {error && <p role="alert" className="text-xs text-destructive">{error}</p>}
      <div className="max-h-64 space-y-1 overflow-y-auto">
        {loading && (
          <div className="flex items-center gap-2 p-2 text-sm text-muted-foreground">
            <Loader2 className="h-4 w-4 animate-spin" /> Loading…
          </div>
        )}
        {!held && !loading &&
          records.map((r) => (
            <button
              key={r.recipient.fingerprint}
              type="button"
              aria-pressed={selectedId === r.recipient.fingerprint}
              className="w-full rounded-md border border-input bg-background px-3 py-2 text-left text-sm text-foreground hover:border-yellow-400 aria-pressed:border-yellow-500 aria-pressed:bg-yellow-500/10"
              onClick={() => {
                requireChoice.current = false
                if (selectedId !== r.recipient.fingerprint) onSelect(r)
              }}
            >
              <span className="block font-medium">
                {r.firstName} {r.lastName}
              </span>
              <span className="block text-xs text-muted-foreground">
                {[r.addressLine1, r.addressLine2].filter(Boolean).join(", ")}
                {r.city ? `, ${r.city}` : ""} {r.state} {r.zipCode}
              </span>
            </button>
          ))}
        {!held && !loading && (listId || orderJob) && records.length === 0 && !error && (
          <p className="p-2 text-sm text-muted-foreground">No recipients found.</p>
        )}
      </div>
    </div>
  )
}
