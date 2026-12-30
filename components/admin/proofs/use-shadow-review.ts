'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import type { Action, ShadowView } from '@/lib/fulfillment/shadow-contract'

export type Submit = (action:Action)=>Promise<boolean>
export function useShadowReview() {
  const [state,setState]=useState<ShadowView>()
  const [busy,setBusy]=useState(true)
  const [error,setError]=useState('')
  const [notice,setNotice]=useState('')
  const [locked,setLocked]=useState(false)
  const current=useRef<AbortController | null>(null)
  const request=useCallback(async (command?:{action:Action;version:number;evidence:string})=>{
    if (current.current) return false
    const controller=new AbortController()
    current.current=controller
    setBusy(true)
    setError('')
    setNotice('')
    try {
      const response=await fetch('/api/admin/proofs/shadow',{
        cache:'no-store', signal:controller.signal,
        ...(command?{method:'POST',headers:{'Content-Type':'application/json'},body:JSON.stringify(command)}:{}),
      })
      if (!response.ok) {
        if (response.status===401 || response.status===403) setState(undefined)
        setError(response.status===409?'The review changed or is on hold. Reload before proceeding.':
          response.status===401||response.status===403?'Sign in with an authorized local administrator account.':
          response.status===400?'Check the fields and reload the current review.':
          'Local proofs or history unavailable. Verify the fictional files before continuing.')
        setLocked(true)
        return false
      }
      const next:ShadowView=await response.json()
      if (!next.evidence || !next.images || !next.budget || !Array.isArray(next.cases)) throw Error('Missing review data')
      if (controller.signal.aborted) return false
      setState(next)
      setLocked(false)
      if (command) setNotice(next.events.at(-1)?.summary ?? 'Review recorded locally.')
      return true
    } catch {
      if (!controller.signal.aborted) {
        setLocked(true)
        setError(command?'Save result unknown. Reload and check history before acting.':'Could not load the local proof queue.')
      }
      return false
    } finally {
      if (current.current===controller) {
        current.current=null
        setBusy(false)
      }
    }
  },[])
  useEffect(()=>{
    void request()
    return ()=>{current.current?.abort();current.current=null}
  },[request])
  const submit:Submit=async action=>state && !locked && !busy ?
    request({action,version:state.version,evidence:state.evidence}):false
  return {state,error,notice,busy,locked,submit,reload:()=>request()}
}
