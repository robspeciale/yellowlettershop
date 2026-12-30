'use client'

import { useEffect, useState } from 'react'
import { flushSync } from 'react-dom'
import { onReviewEnd } from '@/lib/reconciliation/access-signal'

type PrivateReview<T> = {kind:'loading'|'unavailable'|'denied'} | {kind:'ready';data:T|null}

export function usePrivateReview<T>(path:string, parse?:(raw:unknown)=>T|null, keepPicker=false, redstoneCredit=false) {
  const [state,setState] = useState<PrivateReview<T>>({kind:'loading'})
  useEffect(()=>{
    let active:AbortController|undefined
    let next:ReturnType<typeof setTimeout>|undefined
    let expiry:ReturnType<typeof setTimeout>|undefined
    let visible = false
    let ended = false
    const discard = ()=>{
      visible = false
      clearTimeout(next)
      clearTimeout(expiry)
      active?.abort()
      active = undefined
      setState({kind:'loading'})
    }
    function stop(kind:'denied'|'unavailable') {
      flushSync(()=>{
        discard()
        setState({kind})
      })
    }
    function watch() {
      // A stalled check cannot leave the last authorized view open indefinitely.
      clearTimeout(expiry)
      expiry = setTimeout(()=>stop('unavailable'),1500)
      const interval=redstoneCredit || path==='/api/admin/reconciliation/batch-recovery'?200:400
      next = setTimeout(()=>void check(true),interval)
    }
    async function check(accessOnly:boolean,pending?:T) {
      if (ended) return
      if (document.hidden) return discard()
      const controller = new AbortController()
      active = controller
      const timeout = setTimeout(()=>{if(active===controller) stop('unavailable')},accessOnly?1500:15000)
      try {
        const result = await fetch(path,{
          method:'GET',cache:'no-store',mode:'same-origin',redirect:'error',signal:controller.signal,
          headers:{
            ...(accessOnly && {'x-yls-access-only':'1'}),
            ...(redstoneCredit && {'x-yls-credit-supplier':'redstone'}),
          },
        })
        if (active!==controller) return
        if (result.status===401 || result.status===403 || result.status===404) {
          return stop('denied')
        }
        if (accessOnly) {
          if (result.status!==204) return stop('unavailable')
          if (pending) {
            visible = true
            setState({kind:'ready',data:pending})
          } else if (!parse && !visible) {
            visible = true
            setState({kind:'ready',data:null})
          }
          return watch()
        }
        if (!result.ok || !parse) throw Error('Unavailable')
        const parsed = parse(await result.json())
        if (active!==controller || controller.signal.aborted) return
        // The role may have changed while the original response was in transit.
        if (parsed!==null) void check(true,parsed)
        else setState({kind:'ready',data:null})
      } catch {
        if (active===controller) stop('unavailable')
      } finally {
        clearTimeout(timeout)
        if (active===controller) active = undefined
      }
    }
    function refresh() {
      if (ended) return
      discard()
      if (!document.hidden) void check(!parse)
    }
    // A browser can freeze the document before React commits a queued update.
    const conceal = ()=>{if (!ended) flushSync(discard)}
    const signOut = ()=>{
      ended=true
      stop('denied')
    }
    const unsubscribe=onReviewEnd(signOut)
    const visibility = ()=>document.hidden ? conceal() : refresh()
    const restore = (event:PageTransitionEvent)=>{if (event.persisted) refresh()}
    const refocus = ()=>{
      if (document.hidden) return
      // Returning from the native file chooser must not unmount its change handler.
      // Keep the existing expiry in force until the fresh access check succeeds.
      if (keepPicker && visible) {
        clearTimeout(next)
        if (!active) void check(true)
      } else refresh()
    }
    void refresh()
    document.addEventListener('visibilitychange',visibility)
    window.addEventListener('focus',refocus)
    window.addEventListener('pagehide',conceal)
    window.addEventListener('pageshow',restore)
    return ()=>{
      clearTimeout(next)
      clearTimeout(expiry)
      active?.abort()
      active = undefined
      unsubscribe()
      document.removeEventListener('visibilitychange',visibility)
      window.removeEventListener('focus',refocus)
      window.removeEventListener('pagehide',conceal)
      window.removeEventListener('pageshow',restore)
    }
  },[path,parse,keepPicker,redstoneCredit])
  return state
}
