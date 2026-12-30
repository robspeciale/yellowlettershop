// Test process only. Never expose account management to the application or browser.
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { parse } from 'dotenv'
import { createClient } from '@supabase/supabase-js'
import { createServerClient, parseCookieHeader } from '@supabase/ssr'

const local = /^http:\/\/(localhost|127\.0\.0\.1):42440\/?$/
function requireLocal(ok,reason) {
  if (!ok) throw Error(reason)
}

export function localAccounts() {
  const config = parse(readFileSync('.env.local'))
  const url = config.NEXT_PUBLIC_SUPABASE_URL
  const key = config.NEXT_PUBLIC_SUPABASE_ANON_KEY
  const serviceKey = config.SUPABASE_SERVICE_ROLE_KEY
  const ports = execFileSync('docker',['ps','--filter','name=^/supabase_kong_yls$','--format','{{.Ports}}'],{encoding:'utf8'})
  requireLocal(local.test(url) && /:42440->8000\/tcp/.test(ports) && key && serviceKey,'Verify local YLS first')
  // Use only the verified loopback service and never follow a redirect.
  const transport = { fetch:(input,init)=>{
    const dest = new URL(typeof input==='string' ? input : input.url ?? input)
    requireLocal(dest.origin===new URL(url).origin,'Nonlocal request blocked')
    return fetch(input,{...init,redirect:'error'})
  }}
  const service = createClient(url,serviceKey,{global:transport,auth:{autoRefreshToken:false,persistSession:false}})
  const users = new Map()
  let current
  async function role(account,from,to) {
    const {data,error} = await service.from('user_profiles').update({role:to})
      .eq('user_id',account.id).eq('role',from).select('role').single()
    requireLocal(!error && data?.role===to,'Disposable profile change failed')
  }
  async function provision(kind,password) {
    requireLocal(['admin','super_admin','user'].includes(kind) && users.size<3,'Invalid fixture setup')
    const email = 'yls-revocation-'+randomUUID()+'@example.invalid'
    const result = await service.auth.admin.createUser({email,password,email_confirm:true})
    const user = result.data.user
    if (result.error) {
      const {name,status,code} = result.error
      const detail = [name,status,code].filter(x=>/^[A-Za-z0-9_-]{1,52}$/.test(String(x))).join(' ')
      throw Error('Account setup failed '+detail)
    }
    requireLocal(user?.id && user.email===email,'Disposable account creation failed')
    const account = {id:user.id,email,kind}
    users.set(user.id,account)
    if (kind!=='user') await role(account,'user',kind)
    return account
  }
  return {
    // A terminal operator seeds fixtures. Only the regular YLS form starts a browser session.
    async seedBrowser(kind,password) {
      requireLocal(!current && ![...users.values()].some(a=>a.kind===kind),'Duplicate fixture')
      return (await provision(kind,password)).email
    },
    async browserIdentity(header) {
      const cookies=parseCookieHeader(header).filter(c=>/^sb-.+-auth-token(?:\.\d+)?$/.test(c.name))
      if (!cookies.length) return 'signed out'
      const client=createServerClient(url,key,{global:transport,cookies:{getAll:()=>cookies,setAll:()=>{}}})
      const {data,error}=await client.auth.getUser()
      const account=users.get(data.user?.id)
      requireLocal(!error && account && data.user.email===account.email && !data.user.is_anonymous,'Not a fixture')
      const profile=await service.from('user_profiles').select('role').eq('user_id',account.id).single()
      requireLocal(!profile.error && profile.data?.role===account.kind,'Profile mismatch')
      return account.kind
    },
    configure(){
      Object.assign(process.env,{NEXT_PUBLIC_SUPABASE_URL:url,NEXT_PUBLIC_SUPABASE_ANON_KEY:key,
        SUPABASE_SERVICE_ROLE_KEY:serviceKey,YLS_PILOT_BACKUP_EMAIL:'deferred@example.invalid'})
    },
    async signIn(kind) {
      const previous = current
      const switching = kind==='user'
      requireLocal(switching
        ? previous?.signedOut && previous.jar.size===0 && previous.account.kind!=='user'
        : ['admin','super_admin'].includes(kind) && !previous,'Finish the prior exercise')
      const password = randomUUID()+'A1!'
      const account = await provision(kind,password)
      const {email,id}=account
      if (switching) requireLocal(id!==previous.account.id,'Expected a different disposable user')
      const jar = new Map()
      const auth = createServerClient(url,key,{global:transport,cookies:{
        getAll:()=>[...jar].map(([name,value])=>({name,value})),
        setAll:items=>items.forEach(({name,value})=>value?jar.set(name,value):jar.delete(name)),
      }})
      const signed = await auth.auth.signInWithPassword({email,password})
      requireLocal(!signed.error && signed.data.user?.id===id && jar.size,'Local sign-in failed')
      current = {account,auth,jar,prior:switching ? previous : undefined}
      console.log('Signed in disposable '+kind)
    },
    async verifySwitch() {
      const {account,auth,jar,prior} = current
      requireLocal(account.kind==='user' && jar.size && prior?.signedOut && !prior.jar.size &&
        prior.account.id!==account.id,'Expected a separate non-staff session')
      const {data,error} = await auth.auth.getUser()
      requireLocal(!error && data.user?.id===account.id && data.user.email===account.email &&
        !data.user.is_anonymous,'Wrong non-staff identity')
      for (const expected of [prior.account,account]) {
        const profile = await service.from('user_profiles').select('role').eq('user_id',expected.id).single()
        requireLocal(!profile.error && profile.data.role===expected.kind,'Unexpected profile role')
      }
      console.log('Verified distinct signed-in user, empty former session and unchanged roles')
    },
    cookies(){
      return current ? [...current.jar].map(([name,value])=>name+'='+value).join('; ') : ''
    },
    async signOut() {
      requireLocal(current && current.account.kind!=='user' && !current.revoked && !current.signedOut,'No active disposable staff session')
      const {auth,account,jar} = current
      const before = await auth.auth.getUser()
      requireLocal(!before.error && before.data.user?.id===account.id,'Disposable session mismatch')
      const start = Date.now()
      const {error} = await auth.auth.signOut()
      const end = Date.now()
      const after = await auth.auth.getSession()
      const profile = await service.from('user_profiles').select('role').eq('user_id',account.id).single()
      requireLocal(!error && !after.error && after.data.session===null && jar.size===0,'Session still present')
      requireLocal(!profile.error && profile.data?.role===account.kind,'Staff role changed')
      current.signedOut = true
      console.log('Signed out disposable '+account.kind+' between '+start+' and '+end+'. No remaining session cookies and unchanged role.')
    },
    async revoke() {
      requireLocal(current && current.account.kind!=='user' && !current.revoked && !current.signedOut,'No active staff role')
      const start = Date.now()
      await role(current.account,current.account.kind,'user')
      const end = Date.now()
      current.revoked = true
      const {data,error} = await current.auth.auth.getUser()
      requireLocal(!error && data.user?.id===current.account.id,'Session lost during revocation')
      console.log('Revoked '+current.account.kind+' between '+start+' and '+end+'. Same account still signed in.')
    },
    async cleanup() {
      current = undefined
      for (const [id,account] of users) {
        const lookup = await service.auth.admin.getUserById(id)
        requireLocal(lookup.data.user?.email===account.email,'Disposable identity mismatch')
        const deletion = await service.auth.admin.deleteUser(id)
        requireLocal(!deletion.error,'Disposable account cleanup failed')
        users.delete(id)
        const gone = await service.auth.admin.getUserById(id)
        const profiles = await service.from('user_profiles').select('user_id').eq('user_id',id)
        requireLocal(gone.error?.status===404 && !profiles.error && profiles.data.length===0,'Check local cleanup')
        console.log('Verified disposable '+account.kind+' account and profile removed')
      }
    },
  }
}
