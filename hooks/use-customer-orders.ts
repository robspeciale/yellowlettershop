'use client'

import { useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import { z } from 'zod'
import { customerProofUrl, proofRevision } from '@/lib/orders/customer-proof'
import { dashboardCounts, historyCursor, olderPage, viewerHeader, type DashboardCounts, type HistoryCursor } from '@/lib/orders/history-page'
import type { OrderSummary } from '@/lib/orders/order-summary'
import { onReviewEnd } from '@/lib/reconciliation/access-signal'
import { createClient } from '@/utils/supabase/client'

const uuid = z.string().uuid()
const recent = z.object({
  id:uuid, submittedAt:z.string().datetime({offset:true}).nullable(), recordCount:z.number().int().nonnegative().safe(),
  displayStatus:z.enum(['draft','submitted','proof_ready','proof_approved','processing','shipped','completed',
    'failed','cancelled','rejected','review']),
})
const money = z.number().finite().nonnegative()
const summary = recent.extend({
  status:z.enum(['draft','submitted','processing','shipped','completed','failed','cancelled','rejected','review']),
  total:money, totalUnavailable:z.literal(true).optional(), paymentStatus:z.string().nullable(), amountCaptured:money.nullable(), amountAuthorized:money.nullable(),
  proofApprovedAt:z.string().nullable(), proofUrl:z.string().nullable(), proofRevision:proofRevision.optional(),
  proofApprovalDeadline:z.string().nullish(), mailingReview:z.enum(['production','excluded','unverified','sender']).optional(),
  paymentReview:z.enum(['restore_link','capture_interrupted','release_pending','unverified']).optional(),
  canReleaseMailingHold:z.literal(true).optional(), trackingNumber:z.string().nullable(), trackingCarrier:z.string().nullable(),
  mailClass:z.string().nullable(), postageType:z.string().nullable(),
}).refine(row => row.proofUrl === null || row.proofUrl === customerProofUrl(row.id, row.proofRevision))
const list = z.object({ orders:z.array(summary).max(50), next:historyCursor.nullable() })
const home = z.object({ orders:z.array(recent).max(5), counts:dashboardCounts, next:z.null() })
const detail = z.object({ order:summary })
type Recent = Pick<OrderSummary,'id'|'submittedAt'|'displayStatus'|'recordCount'>
type Result<T> = {
  orders:T[]
  counts?:DashboardCounts
  account:string | null | undefined
  error:string | null
  moreError:string | null
  loading:boolean
  loadingMore:boolean
  hasMore:boolean
  load:()=>Promise<void>
  loadMore:()=>Promise<void>
}

export function useCustomerOrders(orderId:undefined, view:'dashboard'):Result<Recent>
export function useCustomerOrders(orderId?:string):Result<OrderSummary>
export function useCustomerOrders(orderId?:string, view?:'dashboard'):Result<Recent> {
  const [orders, setOrders] = useState<Recent[]>([])
  const [counts, setCounts] = useState<DashboardCounts>()
  const [account, setAccount] = useState<string | null>()
  const [error, setError] = useState<string | null>(null)
  const [moreError, setMoreError] = useState<string | null>(null)
  const [loading, setLoading] = useState(true)
  const [loadingMore, setLoadingMore] = useState(false)
  const [hasMore, setHasMore] = useState(false)
  const retry = useRef<(more:boolean)=>Promise<void>>(async () => {})
  const source = orderId === undefined ? view ?? 'list' : 'order/' + orderId
  const [visibleSource, setVisibleSource] = useState(source)

  useEffect(() => {
    let active: AbortController | undefined
    let viewer: string | null | undefined
    let disposed = false
    let next:HistoryCursor | null = null
    let loaded:Recent[] = []
    const failed = orderId === undefined ? 'Failed to load your orders' : 'Failed to load order'
    function clear(hidden = false) {
      active?.abort()
      active = undefined
      next = null
      loaded = []
      setVisibleSource(source)
      // Remount the local search state before the browser can cache a private ID.
      setAccount(hidden && viewer ? undefined : viewer)
      setOrders([])
      setCounts(undefined)
      setHasMore(false)
      setLoadingMore(false)
      setMoreError(null)
      setError(viewer === null ? 'Sign in to view your orders.' : null)
      setLoading(viewer !== null)
    }
    const conceal = () => { if (!disposed) flushSync(() => clear(true)) }
    const signOut = () => {
      viewer = null
      conceal()
    }
    async function load(more = false) {
      if (disposed || document.hidden || !viewer) return
      if (more) {
        if (!next || active || orderId !== undefined || view) return
        setLoadingMore(true)
        setMoreError(null)
      } else clear()
      const controller = new AbortController()
      active = controller
      try {
        if (orderId !== undefined && !uuid.safeParse(orderId).success) {
          setError('Order not found')
          return
        }
        const path = orderId !== undefined ? '/api/orders/' + orderId : view ? '/api/orders?view=dashboard' :
          more && next ? olderPage(next) : '/api/orders'
        const res = await fetch(path, {
          cache:'no-store', mode:'same-origin', redirect:'error', signal:controller.signal, headers:{ [viewerHeader]:viewer },
        })
        if (active !== controller) return
        if ([401,403,409].includes(res.status)) return signOut()
        if (orderId && res.status === 404) {
          setError('Order not found')
          return
        }
        if (!res.ok) throw Error('Order read failed')
        if (res.headers.get(viewerHeader) !== 'matched') return signOut()
        const raw:unknown = await res.json()
        if (active !== controller) return
        if (orderId !== undefined) {
          const {order} = detail.parse(raw)
          if (order.id !== orderId) throw Error('Unexpected order')
          setOrders([order])
        } else if (view) {
          const page = home.parse(raw)
          if (new Set(page.orders.map(o => o.id)).size !== page.orders.length ||
              (page.counts.orders === null ? !page.orders.length : Math.min(page.counts.orders,5)!==page.orders.length)) {
            throw Error('Inconsistent recent orders')
          }
          setCounts(page.counts)
          setOrders(page.orders)
        } else {
          const page = list.parse(raw)
          const rows = [...loaded, ...page.orders]
          if (new Set(rows.map(o => o.id)).size !== rows.length ||
              (page.next && (page.orders.length !== 50 || page.orders.at(-1)?.id !== page.next.id))) {
            throw Error('Inconsistent history page')
          }
          loaded = rows
          next = page.next
          setOrders(rows)
          setHasMore(!!next)
        }
      } catch {
        if (active !== controller) return
        if (more) setMoreError('Could not load older orders. Try again.')
        else setError(failed)
      } finally {
        if (active === controller) {
          active = undefined
          setLoading(false)
          setLoadingMore(false)
        }
      }
    }
    retry.current = load

    const visibility = () => document.hidden ? conceal() : void load()
    const restore = (event: PageTransitionEvent) => { if (event.persisted) void load() }
    const unsubscribe = onReviewEnd(signOut)
    const { data: { subscription } } = createClient().auth.onAuthStateChange((event, session) => {
      if (disposed || (event === 'INITIAL_SESSION' && viewer !== undefined)) return
      if (event === 'SIGNED_OUT' || !session) return signOut()
      if (viewer === session.user.id) return
      if (viewer) conceal()
      viewer = session.user.id
      void load()
    })
    document.addEventListener('visibilitychange', visibility)
    window.addEventListener('pagehide', conceal)
    window.addEventListener('pageshow', restore)
    return () => {
      disposed = true
      active?.abort()
      active = undefined
      subscription.unsubscribe()
      unsubscribe()
      document.removeEventListener('visibilitychange', visibility)
      window.removeEventListener('pagehide', conceal)
      window.removeEventListener('pageshow', restore)
    }
  }, [orderId, source, view])

  const current = visibleSource === source
  return { orders:current ? orders : [], account, error:current ? error : null, loading:!current || loading,
    counts:current ? counts : undefined, hasMore:current && hasMore, loadingMore, moreError,
    load:() => retry.current(false), loadMore:() => retry.current(true) }
}
