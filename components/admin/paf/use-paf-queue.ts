'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { staffQueueSchema, type Command, type StaffAction, type StaffQueue, type StaffRow } from '@/lib/paf/contract'

const errors: Record<number, string> = {
  401: 'Sign in with a local administrator account.',
  403: 'This account cannot review these requests.',
  404: 'The local PAF service is unavailable. Keep all requests on hold.',
  409: 'This request changed. Reload the queue and review the latest status before acting.',
}

export function usePafQueue() {
  const [queue, setQueue] = useState<StaffQueue>()
  const [busy, setBusy] = useState(true)
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const current = useRef<AbortController | null>(null)

  const request = useCallback(async (command?: Command) => {
    if (current.current) return
    const controller = new AbortController()
    current.current = controller
    const fail = (message: string) => {
      if (current.current !== controller) return
      setQueue(undefined)
      setError(message)
    }
    setBusy(true)
    setError('')
    setNotice('')
    const timeout = setTimeout(() => controller.abort(), 15000)
    try {
      const response = await fetch('/api/admin/paf', {
        cache: 'no-store', mode: 'same-origin', redirect: 'error', signal: controller.signal,
        ...(command && { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(command) }),
      })
      if (!response.ok && errors[response.status]) return fail(errors[response.status])
      if (!response.ok) throw Error('Queue unavailable')
      const next = staffQueueSchema.parse(await response.json())
      if (current.current !== controller) return
      setQueue(next)
      if (command) setNotice('Local review saved.')
      return next
    } catch {
      fail(command ? 'Save result unknown. Reload and check the original request before taking another action.'
        : 'Cannot verify the local queue. Keep requests on hold and reload.')
    } finally {
      clearTimeout(timeout)
      if (current.current === controller) {
        current.current = null
        setBusy(false)
      }
    }
  }, [])

  useEffect(() => {
    void request()
    return () => {
      current.current?.abort()
      current.current = null
    }
  }, [request])

  const submit = async (row: StaffRow, action: StaffAction) => {
    if (!queue || queue.paused || busy || !queue.rows.includes(row) || !row.actions.includes(action)) return
    return request({ ref: row.ref, revision: row.revision, action })
  }
  return { queue, busy, error, notice, reload: () => request(), submit }
}
