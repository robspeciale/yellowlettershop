'use client'

import { useEffect, useState } from 'react'
import { flushSync } from 'react-dom'
import { UserListTable } from '@/components/admin/users/user-list-table'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { useStaffHistory } from '@/hooks/use-staff-history'
import {
  directoryResult, matchesDirectory, nameSearch, pageSize, roles, statuses, type DirectoryFilters,
} from '@/lib/admin/directory-contract'
import { onReviewEnd } from '@/lib/reconciliation/access-signal'
import { createClient } from '@/utils/supabase/client'

export default function AdminUsersPage() {
  // Search text can identify a customer. Discard both the typed and applied
  // filters before the next session can render or issue a directory request.
  const [viewer, setViewer] = useState<string | null>()
  const [visible, setVisible] = useState(true)
  useEffect(() => {
    let current: string | null | undefined
    const change = (next: string | null) => {
      if (current === next) return
      current = next
      flushSync(() => setViewer(next))
    }
    const unsubscribe = onReviewEnd(() => change(null))
    const hide = () => flushSync(() => setVisible(false))
    const restore = () => document.hidden ? hide() : setVisible(true)
    window.addEventListener('pagehide', hide)
    window.addEventListener('pageshow', restore)
    document.addEventListener('visibilitychange', restore)
    const { data: { subscription } } = createClient().auth.onAuthStateChange((event, session) => {
      if (event === 'INITIAL_SESSION' && current !== undefined) return
      change(event === 'SIGNED_OUT' ? null : session?.user.id ?? null)
    })
    return () => {
      window.removeEventListener('pagehide', hide)
      window.removeEventListener('pageshow', restore)
      document.removeEventListener('visibilitychange', restore)
      unsubscribe()
      subscription.unsubscribe()
    }
  }, [])

  return (
    <div className="min-w-0 space-y-6">
      <div>
        <h1 className="text-3xl font-bold tracking-tight">User management</h1>
        <p className="mt-1 text-muted-foreground">Open a profile to review account details and actions.</p>
      </div>
      {!visible || viewer === undefined ? <p role="status">Checking staff access…</p> :
        viewer ? <Directory key={viewer} viewer={viewer} /> :
          <p role="alert">Sign in with a staff account to view profiles.</p>}
    </div>
  )
}

function Directory({ viewer }: { viewer: string }) {
  const [typed, setTyped] = useState('')
  const [filters, setFilters] = useState<DirectoryFilters>({})
  const { search, role, status, page = 1 } = filters
  const params = new URLSearchParams({ page: String(page), limit: String(pageSize) })
  if (search) params.set('search', search)
  if (role) params.set('role', role)
  if (status) params.set('status', status)
  const view = useStaffHistory('/api/admin/users?' + params, directoryResult)
  const result = view.kind === 'ready' && view.viewer === viewer && matchesDirectory(view.data, filters)
    ? view.data : null
  const start = (page - 1) * pageSize
  const invalid = !!typed.trim() && !nameSearch.safeParse(typed).success
  const unapplied = typed.trim() !== (search ?? '')
  const clear = () => { setTyped(''); setFilters({}) }

  const denied = view.kind === 'denied' || (view.kind === 'ready' && view.viewer !== viewer)
  if (denied || view.kind === 'unavailable' || view.kind === 'missing') {
    return (
      <div className="flex flex-wrap items-center gap-3" role="alert">
        {denied ? 'Sign in with a staff account to view profiles.' : 'Could not verify these profiles.'}
        <Button variant="outline" onClick={() => { clear(); view.retry() }}>
          {denied ? 'Check access' : 'Retry'}
        </Button>
      </div>
    )
  }

  return (
    <>
      <form role="search" autoComplete="off" className="flex flex-wrap items-end gap-3"
        onSubmit={event => {
          event.preventDefault()
          if (invalid) return
          if (!unapplied && page === 1) view.retry()
          else setFilters({ ...filters, search: typed.trim() || undefined, page: 1 })
        }}>
        <label className="min-w-0 basis-full space-y-1 text-sm font-medium sm:flex-1 sm:basis-56">
          Search by name
          <Input type="search" maxLength={100} value={typed} autoComplete="off"
            aria-invalid={invalid} aria-describedby={invalid ? 'name-help' : undefined}
            onChange={event => setTyped(event.target.value)} />
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">
          Role
          <select className="h-10 rounded-md border bg-background px-3" value={role ?? ''}
            onChange={event => setFilters({ ...filters, page: 1,
              role: event.target.value ? roles.parse(event.target.value) : undefined })}>
            <option value="">All roles</option>
            <option value="user">User</option>
            <option value="admin">Admin</option>
            <option value="super_admin">Super admin</option>
          </select>
        </label>
        <label className="flex flex-col gap-1 text-sm font-medium">
          Status
          <select className="h-10 rounded-md border bg-background px-3" value={status ?? ''}
            onChange={event => setFilters({ ...filters, page: 1,
              status: event.target.value ? statuses.parse(event.target.value) : undefined })}>
            <option value="">All statuses</option>
            <option value="active">Active</option>
            <option value="suspended">Suspended</option>
            <option value="banned">Banned</option>
          </select>
        </label>
        <Button type="submit" disabled={invalid}>Search</Button>
        <Button type="button" variant="outline" onClick={clear}>Clear filters</Button>
      </form>
      {invalid ? <p id="name-help" role="alert">Use up to eight name parts. You can include periods, apostrophes, hyphens, commas, ampersands and parentheses.</p> :
        unapplied ? <p role="status">Select Search to apply the name.</p> :
          view.kind === 'loading' ? <p role="status">Loading profiles…</p> :
            !result ? (
              <div role="alert" className="flex flex-wrap items-center gap-3">
                Could not verify these profiles.
                <Button variant="outline" onClick={view.retry}>Retry</Button>
              </div>
            ) : (
              <>
                <p role="status" className="text-sm tabular-nums">
                  {result.users.length ? `Showing ${start + 1}–${start + result.users.length} of ${result.total} matching profiles` :
                    result.total ? 'This page is no longer available.' : 'No matching profiles.'}
                </p>
                {result.users.length > 0 && (
                  <Card className="min-w-0 border-0 shadow-sm">
                    <CardContent className="p-0"><UserListTable users={result.users} /></CardContent>
                  </Card>
                )}
                {(page > 1 || result.total > pageSize) && (
                  <nav aria-label="Profile pages" className="flex flex-wrap justify-end gap-2">
                    {page > 1 && <Button variant="outline" size="sm"
                      onClick={() => setFilters({ ...filters, page: 1 })}>First page</Button>}
                    <Button variant="outline" size="sm" disabled={page === 1}
                      onClick={() => setFilters({ ...filters, page: page - 1 })}>Previous</Button>
                    <Button variant="outline" size="sm" disabled={page * pageSize >= result.total}
                      onClick={() => setFilters({ ...filters, page: page + 1 })}>Next</Button>
                  </nav>
                )}
              </>
            )}
    </>
  )
}
