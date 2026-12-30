'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { queueSchema, type ReviewQueue, type ReviewCommand } from '@/lib/reconciliation/contract'

const messages:Record<number,string> = {
  400:'Check the selected case and decision.',
  401:'Sign in with a local administrator account to review costs.',
  403:'This account cannot review supplier statements.',
  404:'This dashboard is available only in the local staff app.',
  409:'The case or evidence changed. Reload the queue before making another decision.',
}

export function useReview() {
  const [queue,setQueue] = useState<ReviewQueue>()
  const [busy,setBusy] = useState(true)
  const [error,setError] = useState('')
  const [notice,setNotice] = useState('')
  const active = useRef<AbortController|null>(null)
  const load = useCallback(async (command?:ReviewCommand) => {
    if (active.current) return
    const controller = new AbortController()
    active.current = controller
    setBusy(true)
    setError('')
    setNotice('')
    const timeout = setTimeout(()=>controller.abort(),15000)
    let message = command ? 'Decision unconfirmed. Reload the original case and check its history before continuing.' :
      'Review unavailable. Reload to check the original evidence.'
    try {
      const response = await fetch('/api/admin/reconciliation',{
        method:command?'POST':'GET',mode:'same-origin',cache:'no-store',redirect:'error',signal:controller.signal,
        ...(command && {headers:{'content-type':'application/json'},body:JSON.stringify(command)}),
      })
      if (!response.ok) {
        message = messages[response.status] ?? message
        throw Error('Unavailable')
      }
      const next = queueSchema.parse(await response.json())
      if (active.current!==controller) return
      if (controller.signal.aborted) throw Error('Decision timed out')
      if (command) {
        const row = next.rows.find(item=>item.id===command.caseId)
        const latest = row?.audit.at(-1)
        if (!row || row.version!==command.version+1 || latest?.actor!==next.actor ||
            latest.command.action!==command.action || latest.command.lineId!==command.lineId ||
            latest.command.reason!==command.reason || latest.command.caseId!==row.id ||
            latest.command.version!==command.version) throw Error('Unconfirmed')
        setNotice(command.caseId+(row.status==='held'?' placed on hold.':' cost recorded. No payment or submission was made.'))
      }
      setQueue(next)
      return next
    } catch {
      if (active.current===controller) {
        setQueue(undefined)
        setError(message)
      }
    } finally {
      clearTimeout(timeout)
      if (active.current===controller) {
        active.current = null
        setBusy(false)
      }
    }
  },[])
  useEffect(()=>{
    void load()
    return ()=>{active.current?.abort();active.current=null}
  },[load])
  return {queue,busy,error,notice,load}
}
