// Child process only. Keep the real auth middleware, admin check, command validation and reviewer rules.
import { strict as assert } from 'node:assert'
import { join } from 'node:path'
import { NextRequest } from 'next/server'
import { currentTarget, type Command, type Reviewer, type ShadowView } from '@/lib/fulfillment/shadow-contract'
import type { VerifiedEvidence } from '@/lib/fulfillment/shadow-evidence'
import type { BackupView } from '@/lib/fulfillment/pilot-coverage'
import { digest, startShadow, updateShadow } from '@/lib/fulfillment/shadow-review'
import { fictionalEvidence } from './shadow-data.fixture'

const calls = { network:0, cookie:0, token:0, profile:0, evidence:0, history:0 }
globalThis.fetch = async () => {
  calls.network++
  throw Error('Network disabled in the dashboard route fixture')
}
function stub(name:string, exports:unknown) {
  const id = require.resolve(name)
  require.cache[id] = { id, filename:id, loaded:true, exports } as NodeModule
}

let signedIn = false
let role:string | null = 'member'
const backupEmail = 'backup@example.invalid'
const user = { id:'fixture-staff-id', email:'reviewer@example.invalid', is_anonymous:false,
  email_confirmed_at:'2026-12-16T02:00:00.000Z' }

stub('@/utils/supabase/server', {
  createClient:async () => ({ auth:{ async getUser() {
    calls.cookie++
    return { data:{ user:signedIn ? user : null }, error:null }
  } } }),
})
stub('@/utils/supabase/service', {
  createServiceClient:() => ({
    auth:{ async getUser() {
      calls.token++
      return { data:{ user:null }, error:Error('fixture-private-error') }
    } },
    from(table:string) {
      assert.equal(table, 'user_profiles')
      return {
        select(columns:string) {
          assert.match(columns, /\brole\b/)
          return this
        },
        eq(key:string, value:string) {
          assert.equal(key, 'user_id')
          assert.equal(value, user.id)
          return this
        },
        async single() {
          calls.profile++
          return role ? { data:{ role, first_name:'FixtureName' }, error:null } :
            { data:null, error:Error('fixture-private-error') }
        },
      }
    },
  }),
})

const directory = join(process.cwd(), '.cache')
const evidence = fictionalEvidence()
const { fingerprint, startedAt } = evidence
let state = startShadow(evidence.data, fingerprint, startedAt)
let failure:'evidence' | 'history' | undefined
stub('@/lib/fulfillment/shadow-evidence', {
  async loadEvidence(path:string) {
    calls.evidence++
    assert.equal(path, directory)
    if (failure === 'evidence') throw Error('fixture-private-error')
    return evidence
  },
})
stub('@/lib/fulfillment/shadow-store', {
  async shadowHistory(path:string, input:VerifiedEvidence, edit?:{command:Command; reviewer:Reviewer}) {
    calls.history++
    assert.equal(path, directory)
    assert.equal(input, evidence)
    if (failure === 'history') throw Error('fixture-private-error')
    if (edit) state = updateShadow(state, input.data, edit.command, edit.reviewer, startedAt)
    return state
  },
})

const host = 'localhost:3010'
const local = { NODE_ENV:'development', NEXT_PUBLIC_SUPABASE_URL:'http://127.0.0.1:42440',
  YLS_PILOT_BACKUP_EMAIL:'  BACKUP@example.invalid  ' }
const pause = { evidence:fingerprint, version:0, action:{ type:'pause', reason:'Check the proof' } }
const resume = { evidence:fingerprint, version:1, action:{ type:'resume', reason:'Proof checked' } }
type Options = { host?:string; origin?:string | null; headers?:Record<string,string>; body?:unknown }

function assertRestrictedView(data:BackupView, text:string) {
  assert.deepEqual(Object.keys(data).sort(), ['cases', 'evidence', 'version'])
  assert.equal(data.evidence, fingerprint)
  assert.equal(data.version, state.version)
  assert.deepEqual(data.cases.map(item => item.job).sort(), ['YLS-1037', 'YLS-1039', 'YLS-1040', 'YLS-1043'])
  assert.doesNotMatch(text, /private-marker|staff-|data:image|Marquis|Boston MA|pilot-threshold|Save \$10/)
  const allowed = ['job','revision','proof','label','jobId','payment','status','incidentAt',
    'acknowledgedAt','escalatedAt','held','history']
  for (const item of data.cases) {
    assert.ok(Object.keys(item).every(field => allowed.includes(field)))
    for (const entry of item.history) assert.deepEqual(Object.keys(entry).sort(), ['at', 'summary'])
  }
}

async function run() {
  Object.assign(process.env, local)
  const admin = await import('@/app/api/admin/proofs/shadow/route')
  const incidents = await import('@/app/api/pilot/incidents/route')
  let count = 0
  async function invoke(status:number, options:Options, backup:boolean) {
    count++
    const { GET, POST } = backup ? incidents : admin
    const post = options.body !== undefined
    const headers = new Headers({ host:options.host ?? host, 'content-type':'application/json; charset=utf-8',
      ...options.headers })
    if (post && options.origin !== null) headers.set('origin', options.origin ?? 'http://' + headers.get('host'))
    const body = typeof options.body === 'string' ? options.body : JSON.stringify(options.body)
    const path = backup ? '/api/pilot/incidents' : '/api/admin/proofs/shadow'
    const req = new NextRequest('http://' + host + path, {
      method:post ? 'POST' : 'GET', headers, body,
    })
    const previous = state
    const res = await (post ? POST : GET)(req)
    const text = await res.text()
    assert.equal(res.status, status, text.slice(0, 180))
    assert.doesNotMatch(text, /fixture-(staff|backup)-id|@example\.invalid|FixtureName|fixture-private-error/i)
    const data = JSON.parse(text)
    if (status === 200) {
      assert.equal(res.headers.get('cache-control'), 'private, no-store')
      if (backup) assertRestrictedView(data, text)
      else {
        assert.equal(data.role, role)
        assert.deepEqual(data.images.original, evidence.data.original)
        assert.deepEqual(data.images.expected, evidence.data.expected)
        assert.deepEqual(data.images.match, evidence.data.variants.match.pages)
      }
    } else {
      assert.deepEqual(Object.keys(data), ['error'])
      assert.equal(typeof data.error, 'string')
      assert.equal(state, previous)
    }
    return data
  }
  const request = (status:number, options:Options = {}):Promise<ShadowView> => invoke(status, options, false)
  const desk = (status:number, options:Options = {}):Promise<BackupView> => invoke(status, options, true)
  const command = (action:unknown) => ({ evidence:fingerprint, version:state.version, action })

  for (const NODE_ENV of ['production', 'test']) {
    Object.assign(process.env, { NODE_ENV })
    await request(404)
    await request(404, { body:pause })
    await desk(404)
    await desk(404, { body:pause })
  }
  Object.assign(process.env, local)
  for (const NEXT_PUBLIC_SUPABASE_URL of ['', 'http://localhost:62440', 'https://hosted.example.invalid:42440']) {
    Object.assign(process.env, { NEXT_PUBLIC_SUPABASE_URL })
    await request(404)
    await desk(404)
  }
  Object.assign(process.env, local)
  for (const host of ['', 'localhost.example.invalid', '127.0.0.1.example.invalid:3010', '0.0.0.0']) {
    await request(404, { host })
    await request(404, { host, body:pause })
    await desk(404, { host })
    await desk(404, { host, body:pause })
  }
  for (const origin of [null, 'null', 'https://outside.example.invalid', 'http://localhost:3011']) {
    await request(403, { origin, body:pause })
    await desk(403, { origin, body:pause })
  }
  assert.equal(calls.cookie, 0)
  await request(401)
  await request(401, { body:pause })
  signedIn = true
  await request(401, { headers:{ authorization:'Bearer invalid-fixture' } })
  assert.equal(calls.token, 1)
  assert.equal(calls.cookie, 2)
  assert.equal(calls.profile, 0)
  await request(403)
  await request(403, { body:pause })
  role = null
  await request(403)
  assert.equal(calls.profile, 3)

  role = 'admin'
  for (const body of [
    '{', 'null', {}, { ...pause, role:'super_admin' }, { ...pause, version:-1 },
    { ...pause, action:{ ...pause.action, reason:'   ' } },
    { ...pause, action:{ ...pause.action, approve:true } },
    ...['approve','send','dispatch','unknown'].map(type => ({ ...pause, action:{ ...pause.action, type } })),
    JSON.stringify(pause) + ' '.repeat(40001),
  ]) await request(400, { body })
  await request(400, { body:pause, headers:{ 'content-type':'text/plain' } })
  await request(400, { body:pause, headers:{ 'content-length':'40001' } })
  assert.equal(calls.evidence, 0)
  assert.equal(calls.history, 0)

  const initial = await request(200, { host:'127.0.0.1:3010' })
  assert.equal(initial.version, 0)
  assert.equal(initial.evidence, fingerprint)
  const paused = await request(200, { body:pause })
  assert.equal(paused.paused, true)
  assert.equal(paused.events[0].actor, 'staff-' + digest(user.id).slice(0, 12))
  await request(409, { body:pause })
  await request(409, { body:{ ...resume, evidence:digest('other') } })
  await request(403, { body:resume })
  assert.equal(state.paused, true)
  role = 'super_admin'
  const resumed = await request(200, { body:resume })
  assert.equal(resumed.paused, false)
  assert.equal(resumed.version, 2)
  assert.equal(resumed.events.length, 2)

  failure = 'evidence'
  const before = calls.history
  await request(503)
  assert.equal(calls.history, before)
  failure = 'history'
  await request(503, { body:{ ...pause, version:2 } })
  assert.equal(calls.history, before + 1)
  failure = undefined

  const simulation = { type:'simulateValidation', scenario:'threshold' }
  role = 'admin'
  await request(403, { body:command(simulation) })
  role = 'super_admin'
  for (const extra of [{ costCents:0 }, { draftId:'other' }, { scenario:'custom' }, { submitted:2 }]) {
    await request(400, { body:command({ ...simulation, ...extra }) })
  }
  await request(400, { body:{ ...command(simulation), costCents:0 } })
  const budget = await request(200, { body:command(simulation) })
  assert.equal(budget.budget.batches, 1)
  assert.equal(budget.budget.spentCents, 400)
  assert.equal(budget.budget.remainingCents, 1600)
  assert.equal(budget.budget.results[0].status, 'fresh')
  assert.equal(budget.budget.results[0].feeCents, 0)
  assert.equal(budget.budget.results[0].creditCents, 0)

  const beforeAuth = calls.evidence
  signedIn = false
  await desk(401)
  await desk(401, { body:pause })
  signedIn = true
  await desk(403, { headers:{ 'x-user-id':'fixture-backup-id', 'x-role':'backup', 'x-email':backupEmail } })
  await desk(403, { body:{ ...pause, email:backupEmail } })
  user.email = backupEmail
  user.id = 'fixture-backup-id'
  const confirmed = user.email_confirmed_at
  for (const configured of ['', '   ', 'invalid-email']) {
    process.env.YLS_PILOT_BACKUP_EMAIL = configured
    await desk(403)
  }
  Object.assign(process.env, local)
  for (const date of ['', 'invalid']) {
    user.email_confirmed_at = date
    await desk(403)
    await desk(403, { body:pause })
  }
  user.email_confirmed_at = confirmed
  user.is_anonymous = true
  await desk(403)
  user.is_anonymous = false
  await desk(401, { headers:{ authorization:'Bearer invalid-fixture' } })
  for (role of ['admin', 'super_admin']) {
    await request(403)
    await request(403, { body:command(simulation) })
  }
  assert.equal(calls.evidence, beforeAuth)

  // No general admin role is needed, and the backup never receives the general admin view.
  role = 'member'
  const profiles = calls.profile
  const restricted = await desk(200, { host:'127.0.0.1:3010' })
  const incident = (view:BackupView) => view.cases.find(item => item.job === 'YLS-1040')!
  const { job, revision, proof } = incident(restricted)
  const target = { job, revision, proof }
  const action = { ...target, type:'hold', reason:'private-marker' }
  const beforeForbidden = calls.evidence
  for (const extra of [{ role:'super_admin' }, { userId:'another' }, { reviewer:{ role:'admin' } }, { actor:'forged' }]) {
    await desk(400, { body:{ ...command(action), ...extra } })
    await desk(400, { body:command({ ...action, ...extra }) })
  }
  for (const forbidden of [
    pause.action, resume.action, simulation, { type:'rules', rules:state.rules, reason:'Change settings' },
    ...['review','clearHold','reconcile'].map(type => ({ ...action, type })),
    { ...target, type:'edit', draft:'Replace proof', changesContent:false },
    { ...action, type:'request', draftHash:digest('draft') },
    { ...target, type:'receive' }, { ...target, type:'compare' },
  ]) await desk(403, { body:command(forbidden) })
  assert.equal(calls.evidence, beforeForbidden)
  const ordinary = currentTarget(state.cases.find(item => item.id === 'YLS-1048')!)
  await desk(403, { body:command({ ...action, ...ordinary }) })
  await desk(409, { body:command({ ...action, proof:digest('other') }) })
  await desk(409, { body:command({ ...action, revision:revision + 1 }) })
  const hold = command(action)
  const held = await desk(200, { body:hold })
  assert.equal(incident(held).held, true)
  await desk(409, { body:hold })
  const acknowledged = await desk(200, { body:command({ ...action, type:'acknowledge' }) })
  assert.equal(incident(acknowledged).acknowledgedAt, startedAt)
  await desk(409, { body:command({ ...action, type:'acknowledge' }) })
  const noted = await desk(200, { body:command({ ...action, type:'note' }) })
  assert.equal(incident(noted).history.length, 3)
  const escalated = await desk(200, { body:command({ ...action, type:'escalate' }) })
  assert.equal(incident(escalated).escalatedAt, startedAt)
  assert.equal(incident(escalated).held, true)
  assert.equal(incident(escalated).history.length, 4)
  assert.match(incident(escalated).history[3].summary, /No message sent/)
  await desk(409, { body:command({ ...action, type:'escalate' }) })
  await desk(403, { body:command({ ...action, type:'clearHold' }) })
  assert.deepEqual(await desk(200), escalated)
  for (const event of state.events.slice(-4)) {
    assert.equal(event.actor, 'staff-' + digest(user.id).slice(0, 12))
    assert.equal(event.details, 'private-marker')
    assert.equal(event.job, job)
  }
  assert.equal(calls.profile, profiles)
  assert.equal(state.validation?.length, 1)
  assert.equal(state.paused, false)
  assert.equal(calls.network, 0)
  console.log('Verified shadow dashboard route and incident desk across %d requests', count)
}

run().catch(error => { console.error(error); process.exitCode = 1 })
