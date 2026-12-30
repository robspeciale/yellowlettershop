'use client'

import { useCallback, useEffect, useState } from 'react'
import { flushSync } from 'react-dom'
import type { ZodType, ZodTypeDef } from 'zod'
import { accessHeader } from '@/lib/admin/history-contract'
import { viewerHeader } from '@/lib/orders/history-page'
import { onReviewEnd } from '@/lib/reconciliation/access-signal'
import { createClient } from '@/utils/supabase/client'

type Result<T> =
  | { kind:'loading'|'denied'|'unavailable'|'missing';data?:never;viewer?:never }
  | { kind:'ready';data:T;viewer:string }

// Authorize the current account after receiving data and before displaying it.
// A delayed response for a previous URL or session cannot revive a private view.
export function useStaffHistory<T>(path:string, schema:ZodType<T,ZodTypeDef,unknown>) {
  const [version, setVersion] = useState(0)
  const retry = useCallback(()=>setVersion(v=>v+1),[])
  const [result,setResult] = useState<Result<T> & {path:string;version:number}>()
  useEffect(()=>{
    let disposed=false, viewer:string|null|undefined
    let active:AbortController|undefined
    let refresh:ReturnType<typeof setTimeout>|undefined
    let timeout:ReturnType<typeof setTimeout>|undefined
    const show = (value:Result<T>)=>{ if (!disposed) setResult({...value,path,version}) }
    function clear() {
      active?.abort()
      active=undefined
      clearTimeout(refresh)
      clearTimeout(timeout)
    }
    function conceal(kind:'denied'|'unavailable'|'loading'='loading') {
      clear()
      if (!disposed) flushSync(()=>show({kind}))
    }
    const signOut=()=>{ viewer=null; conceal('denied') }
    async function read(accessOnly=false) {
      if (disposed || !viewer || document.hidden) return
      clear()
      if (!accessOnly) show({kind:'loading'})
      const controller = new AbortController()
      active=controller
      const current = ()=>!disposed && active===controller && !controller.signal.aborted
      const expected=viewer
      const get = (check:boolean)=>fetch(path,{
        cache:'no-store', mode:'same-origin', redirect:'error', signal:controller.signal,
        headers:{[viewerHeader]:expected,...(check && {[accessHeader]:'1'})},
      })
      function verified(res:Response) {
        if (!current()) return false
        if ([401,403,409].includes(res.status)) { conceal('denied'); return false }
        if (!res.ok || res.headers.get(viewerHeader)!=='matched') throw Error('Access unavailable')
        return true
      }
      timeout=setTimeout(()=>{ if (current()) conceal('unavailable') },accessOnly?3000:15000)
      try {
        let data:T|undefined
        if (!accessOnly) {
          const response=await get(false)
          if (!current()) return
          if (response.status===404) return show({kind:'missing'})
          if (!verified(response)) return
          data=schema.parse(await response.json())
          if (!current()) return
        }
        const auth=await get(true)
        if (!verified(auth)) return
        if (auth.status!==204 || document.hidden) return conceal('unavailable')
        if (!accessOnly && data!==undefined) show({kind:'ready',data,viewer:expected})
        refresh=setTimeout(()=>void read(true),10000)
      } catch {
        if (current()) conceal('unavailable')
      } finally {
        if (current()) {
          clearTimeout(timeout)
          active=undefined
        }
      }
    }
    const hide=()=>conceal()
    const restore=()=>document.hidden ? hide() : void read()
    const back=(event:PageTransitionEvent)=>{if (event.persisted) restore()}
    const unsubscribe=onReviewEnd(signOut)
    const {data:{subscription}}=createClient().auth.onAuthStateChange((event,session)=>{
      if (disposed || (event==='INITIAL_SESSION' && viewer!==undefined)) return
      if (event==='SIGNED_OUT' || !session) return signOut()
      if (viewer===session.user.id) return
      if (viewer) hide()
      viewer=session.user.id
      void read()
    })
    window.addEventListener('pagehide',hide)
    window.addEventListener('pageshow',back)
    document.addEventListener('visibilitychange',restore)
    return ()=>{
      disposed=true
      clear()
      subscription.unsubscribe()
      unsubscribe()
      window.removeEventListener('pagehide',hide)
      window.removeEventListener('pageshow',back)
      document.removeEventListener('visibilitychange',restore)
    }
  },[path,schema,version])

  const view:Result<T>=result?.path===path && result.version===version ? result : {kind:'loading'}
  return { ...view, retry }
}

export async function staffActionHeaders(expected:string) {
  const {data:{session}, error}=await createClient().auth.getSession()
  if (error || !session || session.user.id!==expected) throw Error('Refresh staff access')
  return {Authorization:'Bearer '+session.access_token,'Content-Type':'application/json'}
}
