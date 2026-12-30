// Only call inside the temporary no-network Postgres fixture. Use the existing
// upload schema and the surviving count trigger. No customer store is touched.
import { readFile } from 'node:fs/promises'
import { randomBytes } from 'node:crypto'
import { setTimeout as delay } from 'node:timers/promises'
import { z } from 'zod'

export async function uploadSchema() {
  const read = name => readFile(new URL('../../supabase/migrations/' + name, import.meta.url), 'utf8')
  const base = await read('20260613000000_consolidate_db1_model.sql')
  const teams = await read('20260616000000_team_members_invitations.sql')
  const jobs = await read('20260613040000_accuzip_validation_jobs.sql')
  const counts = await read('20261213042809_protect_customer_checkout.sql')
  const uploadRevision = await read('20261229155853_track_pending_order_uploads.sql')
  function definition(text, marker, end) {
    const start = text.indexOf(marker)
    const stop = text.indexOf(end, start + marker.length)
    if (start < 0 || stop < 0) throw Error('Check the isolated upload schema')
    return text.slice(start, stop + end.length)
  }
  const table = (text, name) => definition(text, 'create table if not exists public.' + name + ' (', '\n);')
  if (!counts.includes('drop trigger if exists update_mailing_list_record_count_trigger on public.mailing_list_records;')) {
    throw Error('Verify the active upload count trigger')
  }
  return [
    'set role postgres; set search_path = public, extensions;',
    table(base, 'teams'), 'alter table public.teams add primary key (id);',
    table(teams, 'team_members'), table(base, 'mailing_lists'), table(base, 'mailing_list_records'),
    'alter table public.mailing_lists add primary key (id);',
    'alter table public.mailing_list_records add primary key (id);',
    definition(base, 'alter table public.mailing_list_records add constraint mailing_list_records_mailing_list_id_fkey ', ';'),
    definition(base, 'CREATE OR REPLACE FUNCTION public.update_mailing_list_record_count()', '$function$;'),
    definition(base, 'CREATE TRIGGER update_list_record_count ', ';'),
    definition(base, 'CREATE OR REPLACE FUNCTION public.update_updated_at_column()', '$function$;'),
    definition(base, 'CREATE TRIGGER update_mailing_lists_updated_at ', ';'),
    definition(base, 'CREATE TRIGGER update_mailing_list_records_updated_at ', ';'),
    'begin;', uploadRevision, 'commit;',
    table(jobs, 'accuzip_validation_jobs'),
  ].join('\n')
}

const authRelay = `
const {path, method, token, data} = JSON.parse(require('node:fs').readFileSync(0,'utf8'))
fetch('http://127.0.0.1:9999/' + path, {
  method, headers:{'Content-Type':'application/json', ...(token && {Authorization:'Bearer '+token})},
  body:data && JSON.stringify(data), redirect:'error', signal:AbortSignal.timeout(12000),
}).then(async r=>process.stdout.write(JSON.stringify({ok:r.ok, status:r.status,
  body:r.ok && path!=='health' && path!=='logout'?await r.json():null}))).catch(()=>{process.exitCode=1})`

export async function uploadAuth({ network, secret, password, worker, run, docker, token }) {
  const url = 'http://127.0.0.1:9999'
  await run([...network, 'public.ecr.aws/supabase/gotrue:v2.197.0'], {
    GOTRUE_API_HOST: '127.0.0.1', GOTRUE_API_PORT: '9999', API_EXTERNAL_URL: url,
    GOTRUE_SITE_URL: 'http://127.0.0.1:3010', GOTRUE_DB_DRIVER: 'postgres',
    GOTRUE_DB_DATABASE_URL: 'postgres://supabase_auth_admin:' + password + '@127.0.0.1:5432/postgres?sslmode=disable',
    GOTRUE_JWT_SECRET: secret, GOTRUE_JWT_AUD: 'authenticated', GOTRUE_JWT_DEFAULT_GROUP_NAME: 'authenticated',
    GOTRUE_JWT_ADMIN_ROLES: 'service_role', GOTRUE_DISABLE_SIGNUP: 'true', GOTRUE_MAILER_AUTOCONFIRM: 'true',
  })
  const request = async (path, method, credential, data) => {
    const input = JSON.stringify({ path, method, token: credential, data })
    const reply = await docker(['exec','-i',worker,'node','-e',authRelay], { input })
    return JSON.parse(reply)
  }
  let ready = false
  for (let i = 0; i < 25 && !ready; i++) {
    try { ready = (await request('health','GET')).ok } catch { await delay(500) }
  }
  if (!ready) throw Error('Local upload sign-in service unavailable')
  const accounts = new Map()
  for (const name of ['owner', 'neighbor']) {
    const credentials = { email: name+'@fictional.example.invalid', password: randomBytes(24).toString('hex') }
    const created = await request('admin/users','POST', token, { ...credentials, email_confirm:true })
    if (!created.ok) throw Error('Could not create a disposable account ('+created.status+')')
    accounts.set(name, { credentials, id:z.string().uuid().parse(created.body.id) })
  }
  return {
    async signIn(name) {
      const account = accounts.get(name)
      if (!account) throw Error('Unknown fictional account')
      const result = await request('token?grant_type=password','POST',undefined,account.credentials)
      if (!result.ok || result.body?.user.id !== account.id || !result.body.access_token) throw Error('Fictional sign-in failed')
      return { id: account.id, access: result.body.access_token }
    },
    async getUser(access) {
      const reply = await request('user','GET',access)
      if (!reply.ok || ![...accounts.values()].some(a=>a.id === reply.body.id)) {
        return { data:{ user:null }, error:{ message:'Signed out' } }
      }
      return { data:{ user:{id:reply.body.id} }, error:null }
    },
    async signOut(access) {
      if (!(await request('logout','POST',access)).ok) throw Error('Fictional sign-out failed')
    },
  }
}
