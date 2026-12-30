'use client'

import { useCallback, useEffect, useRef, useState, type ReactNode } from 'react'
import { useRouter } from 'next/navigation'
import { z } from 'zod'
import { Button } from '@/components/ui/button'
import { useOrderWorkflow } from './OrderProvider'
import { useDraftSession } from './private-draft-session'

const id = z.string().uuid()
function locationFor(query: string) {
  const params = new URLSearchParams(query)
  const ids = [...params.getAll('draftId'), ...params.getAll('draft')]
  const invalid = ids.length > 1 || (ids.length === 1 && !id.safeParse(ids[0]).success)
  const draft = invalid ? null : ids[0]?.toLowerCase() ?? null
  const disabled = !draft && (params.has('reorderId') ||
    params.getAll('source').some(s => s === 'list_builder' || s === 'previous_orders_reorder'))
  // Ignore unrelated tracking parameters. A known draft supersedes entry hints.
  const key = draft ? 'draft/' + draft : invalid ? 'invalid' :
    JSON.stringify(['listId', 'templateId', 'source', 'reorderId'].map(k => params.getAll(k)))
  return { key, query, draft, invalid, unavailable: invalid || disabled }
}

function visit(query: string, sequence: number) {
  const route = locationFor(query)
  return { route, sequence, load: route.draft, firstSave: null as string | null }
}

// A genuine route change gets a new private session, form, save queue and
// request lifetime. Only this visit's own first save can rename it in place.
export function useDraftVisit(query: string) {
  const [open, setOpen] = useState(() => visit(query, 0))
  const registered = useRef<{ sequence: number; draft: string } | null>(null)
  const next = locationFor(query)
  const changed = open.route.key !== next.key
  const rename = changed && !!open.firstSave && next.draft === open.firstSave
  const advance = useCallback(() => {
    setOpen(current => current === open ? visit(query, current.sequence + 1) : current)
  }, [open, query])
  useEffect(() => {
    if (rename) {
      setOpen(current => current === open
        ? { ...open, route: locationFor(query), firstSave: null } : current)
    } else if (changed && open.route.unavailable) advance()
  }, [query, open, rename, changed, advance])

  const register = useCallback((created: string) => {
    if (!id.safeParse(created).success || open.route.draft || open.firstSave) return false
    // A response for a previous page can finish before Next commits the next
    // route. It must never replace the destination the customer just chose.
    if (window.location.pathname !== '/orders/new' ||
        locationFor(window.location.search).key !== open.route.key) return false
    registered.current = { sequence: open.sequence, draft: created.toLowerCase() }
    setOpen(current => current === open ? { ...open, firstSave: created.toLowerCase() } : current)
    return true
  }, [open])

  // The address bar can change before Next renders the next visit.
  const current = useCallback(() => {
    if (window.location.pathname !== '/orders/new') return false
    const live = locationFor(window.location.search)
    const claimed = registered.current
    return claimed?.sequence === open.sequence ? live.draft === claimed.draft : live.key === open.route.key
  }, [open])

  return {
    open, register, advance, current,
    changing: changed && !rename,
    destination: next.key,
  }
}

type Visit = ReturnType<typeof useDraftVisit>

export function InvalidDraft() {
  const router = useRouter()
  return <main className="mx-auto max-w-lg space-y-4 px-6 py-12">
    <p role="alert">This link does not identify a single draft. Open the saved order from your dashboard.</p>
    <Button onClick={() => router.replace('/dashboard/orders')}>Check my orders</Button>
  </main>
}

function SwitchDraft({ target }: { target: Visit }) {
  const { saveBeforeSwitch, paymentLocked, orderState } = useOrderWorkflow()
  const { signal } = useDraftSession()
  const [unsaved, setUnsaved] = useState(false)
  const router = useRouter()
  const { advance, open } = target
  useEffect(() => {
    if (paymentLocked) return
    let active = true
    void saveBeforeSwitch(signal).then(
      () => { if (active && !signal.aborted) advance() },
      () => { if (active && !signal.aborted) setUnsaved(true) },
    )
    return () => { active = false }
  }, [advance, paymentLocked, signal, saveBeforeSwitch])
  if (paymentLocked && !orderState.isDraft) {
    return <main className="mx-auto max-w-lg space-y-4 px-6 py-12">
      <p role="status">Your previous order was submitted.</p>
      <Button onClick={advance}>Continue to selected draft</Button>
      <Button variant="outline" onClick={() => router.push('/dashboard/orders')}>Check my orders</Button>
    </main>
  }
  if (!paymentLocked && !unsaved) return <p role="status">Checking your current draft…</p>
  return <main className="mx-auto max-w-lg space-y-4 px-6 py-12">
    <p role="alert">{paymentLocked
      ? 'Check the original payment attempt before opening another order.'
      : 'You have unsaved changes. Return to your current draft and save them before switching.'}</p>
    <Button onClick={() => router.replace('/orders/new' + (open.route.query ? '?' + open.route.query : ''))}>
      Return to current order
    </Button>
    {paymentLocked && <Button variant="outline" onClick={() => router.push('/dashboard/orders')}>Check my orders</Button>}
  </main>
}

export function DraftLoader({ target, children }: { target: Visit; children: ReactNode }) {
  const { loadDraft } = useOrderWorkflow()
  const router = useRouter()
  const draftId = target.open.load
  const [status, setStatus] = useState(draftId ? 'loading' : 'ready')

  useEffect(() => {
    if (!draftId) return
    let active = true
    void loadDraft(draftId).then(
      orderId => {
        if (!active || locationFor(window.location.search).draft !== draftId) return
        if (orderId) router.replace('/orders/' + orderId)
        else setStatus('ready')
      },
      () => { if (active) setStatus('error') },
    )
    return () => { active = false }
  }, [draftId, loadDraft, router])

  if (target.changing) return <SwitchDraft key={target.destination} target={target} />
  if (status === 'loading') return <p role="status">Loading your draft…</p>
  if (status === 'error') {
    return <div role="alert" className="mx-auto max-w-lg space-y-4 px-6 py-12">
      <p>We could not open this draft. If you submitted it, check your orders before trying again.</p>
      <Button onClick={() => window.location.reload()}>Retry</Button>
      <Button variant="outline" onClick={() => router.push('/dashboard/orders')}>Check my orders</Button>
    </div>
  }
  return children
}
