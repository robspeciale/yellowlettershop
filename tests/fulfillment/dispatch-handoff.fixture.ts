// Local-only integration test. Stub provider clients before loading the dispatch service.
import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { register } from 'tsconfig-paths'
import { candidate, sampleArtwork, sampleCard } from '../orders/postcard-sample'
import type { PrintProduct } from '@/lib/orders/production-check'
import type { RedstoneOrderInput } from '@/lib/fulfillment/redstone-core'

type Row = Record<string, unknown>
const recipientId = randomUUID()
const vendorId = randomUUID()
const orderId = randomUUID()
const ownerId = randomUUID()
const actorId = randomUUID()
const proof = 'a'.repeat(64)
const job = candidate(vendorId)
const state = {
  printColor:'4/4', designAndContent:{ design:{ designJson:sampleArtwork() }, contactCard:sampleCard(ownerId,randomUUID()) },
  approval:{ quoteRevision:'b'.repeat(64) }, payment:{ livemode:true },
  accuzipValidation:{ validationMode:'live' },
  mailingOptions:{ mailPieceFormat:job.format, paperStock:job.stock, finish:job.finish,
    includePostage:true, postageType:job.postage, serviceLevel:'full_service' },
  fulfillmentRecipients:[{ first_name:'One', last_name:'Example', address_line_1:'1 TEST ST',
    city:'BOSTON', state:'MA', zip_code:'02108-0005', zip:'02108-0005', id:recipientId }],
}
const order: Row = {
  id:orderId, created_by:ownerId, status:'processing', payment_status:'captured', record_count:1,
  proof_urls:[ownerId + '/proofs/order-' + orderId + '-' + proof + '.pdf'],
  mail_class:'full_service', postage_type:job.postage, metadata:{ proof_sha256:proof, order_state:state },
}
const attempts: Row[] = []
const files = new Map<string, string>()
const sequence: string[] = []
let providerCalls = 0
let networkCalls = 0
let mode = ''
function stagedAt(position:number) {
  return new Date(Date.parse('2026-12-18T12:00:00Z') + position * 1000).toISOString()
}
const db = {
  from(table:string) {
    assert.ok(['orders','order_dispatches'].includes(table))
    const filters: Row = {}
    let update: Row | undefined
    const result = () => {
      const rows = table === 'orders' ? [order] : [...attempts].reverse()
      const row = rows.find(item => Object.entries(filters).every(([k,v]) => item[k] === v))
      if (!row) return { data:null }
      if (update) {
        if (table === 'orders' && mode === 'lost-assignment') return { data:null }
        if (table === 'order_dispatches' && mode === 'lost-write') return { error:{ message:'lost write' } }
        Object.assign(row, structuredClone(update))
      }
      return { data:structuredClone(row) }
    }
    return {
      select(fields:string) {
        if (fields!=='id') {
          assert.match(fields,/shipped_at,delivered_at,tracking_/)
          if (table==='order_dispatches') assert.match(fields,/dispatched_at,updated_at,accepted_at,.*tracking_carrier,package$/)
        }
        return this
      },
      order(field:string, options:Row) {
        assert.equal(field,'dispatched_at')
        assert.deepEqual(options,{ ascending:false })
        return this
      },
      limit(n:number) {
        assert.equal(table,'order_dispatches')
        assert.deepEqual(filters,{order_id:orderId})
        assert.equal(n,21)
        return { data:structuredClone([...attempts].reverse().slice(0,n)) }
      },
      eq(k:string,v:unknown) { filters[k]=v; return this },
      is(k:string,v:unknown) { filters[k]=v; return this },
      single:result, maybeSingle:result,
      update(patch:Row) { update=patch; return this },
      insert(row:Row) {
        assert.equal(table,'order_dispatches')
        if (mode==='changed-retry') Object.assign(attempts[0].package as Row,{ printColor:'4/1' })
        // The other request acquired and released its reservation while ours waited.
        if (mode==='exclusion-race') {
          attempts.push({ id:randomUUID(), order_id:orderId, vendor_id:vendorId, dispatched_at:stagedAt(attempts.length), status:'failed',
            package:{ safeToRetry:false,reviewHold:'excluded_address' } })
        }
        if (attempts.some(r => r.status !== 'failed')) return { error:{ code:'23505' } }
        assert.equal(row.status,'sending')
        attempts.push({ ...structuredClone(row), dispatched_at:stagedAt(attempts.length),
          updated_at:stagedAt(attempts.length), accepted_at:null, shipped_at:null, delivered_at:null,
          tracking_number:null, tracking_carrier:null })
        sequence.push('reserved')
        return {}
      },
    }
  },
  storage:{ from:() => ({
    upload(path:string, text:string, options:Row) {
      assert.equal(options.upsert,false)
      assert.equal(files.has(path),false)
      assert.ok(!text.includes(recipientId))
      files.set(path,text)
      sequence.push('upload')
      return {}
    },
    download(path:string) {
      const data = files.get(path)
      assert.ok(data)
      sequence.push('verify')
      return { data:new Blob([mode === 'corrupt' ? data.replace('One','Two') : data]) }
    },
    createSignedUrl(path:string, lifetime:number) {
      assert.ok(path === (order.proof_urls as string[])[0] || files.has(path))
      assert.equal(lifetime, 7*24*3600)
      return mode==='unsigned' ? { error:{} } : { data:{ signedUrl:'https://example.test/' + path + '?token=sample' } }
    },
  }) },
}

function stub(name:string, exports:unknown) {
  const id = require.resolve(name)
  require.cache[id] = { id, filename:id, loaded:true, exports } as NodeModule
}
function reset() {
  attempts.length=0
  sequence.length=0
  providerCalls=0
  order.vendor_assignments=null
}

async function run() {
  global.fetch = async () => { networkCalls++; throw Error('Disabled network') }
  register({ baseUrl:process.cwd(), paths:{ '@/*':['./*'], 'server-only':['node_modules/next/dist/compiled/server-only/empty.js'] } })
  stub('@/utils/supabase/service',{ createServiceClient:() => db })
  stub('@/lib/admin/audit-logger',{ logAdminAction:async () => {} })
  stub('@/lib/vendors/vendor-directory',{ getVendor:async (id:string) => {
    assert.equal(id,vendorId)
    return { id, name:'Simulation', isActive:true, vendorType:['print'], contactInfo:job.channel==='redstone'
      ? { integration:'redstone' } : { email:'printer@example.test' } }
  } })
  stub('@/lib/orders/recheck-production',{ recheckProduction:async (_db:unknown,id:string,owner:string,hash:string,handoff:Row) => {
    assert.deepEqual([id,owner,hash,handoff.vendor,handoff.channel],[orderId,ownerId,proof,vendorId,job.channel])
    assert.deepEqual(handoff.snapshot,state)
    sequence.push('exclusions')
    if (mode==='late-receipt') attempts[0].accepted_at = stagedAt(0)
    if (mode==='late-assignment') order.vendor_assignments = { dispatchId:randomUUID(),vendorId }
    if (mode==='changed-claim') Object.assign(attempts.at(-1)!.package as Row,{ outcome:'accepted' })
    if (mode==='changed-clock') attempts.at(-1)!.updated_at = stagedAt(500)
    if (mode==='unavailable') throw Error('Provider details must stay private')
    if (mode==='payment') return 'Payment confirmation requires review.'
    return mode==='excluded' ? 'This mailing contains an excluded address. Review your recipients before continuing.' : null
  } })
  const messages: { to:string; content:Row; staged:Row }[] = []
  stub('@/lib/email',{ trySendEmail:async (to:string, content:Row) => {
    messages.push({ to,content,staged:attempts.at(-1)!.package as Row })
    sequence.push('email')
    providerCalls++
    return mode!=='lost-email'
  } })
  const { buildOrderPayload } = await import('@/lib/fulfillment/redstone-core')
  const guard = await import('@/lib/fulfillment/proof-preparation')
  assert.equal(guard.proofPreparationVerified(),false)
  let simulate = false
  stub('@/lib/fulfillment/proof-preparation',{ proofPreparationVerified:() => simulate })
  stub('@/lib/fulfillment/redstone-client',{
    getRedstoneConfig:() => ({ testMode:false }),
    submitRedstoneOrder:async (request:RedstoneOrderInput) => {
      const payload=buildOrderPayload({ ...request,apiTest:false })
      assert.equal(payload.notes,(attempts.at(-1)!.package as Row).printerInstructions)
      assert.equal(payload.color,state.printColor)
      assert.equal(payload.id,orderId)
      assert.equal(payload.qty_est,1)
      assert.deepEqual(payload.files,[
        { type:'data',url:'https://example.test/' + (attempts.at(-1)!.package as Row).csvPath + '?token=sample' },
        { type:'art',url:'https://example.test/' + (order.proof_urls as string[])[0] + '?token=sample' },
      ])
      sequence.push('api')
      providerCalls++
      if (mode==='timeout') throw Error('Lost provider reply')
      return { outcome:{ kind:mode==='duplicate' ? 'duplicate' : 'accepted' }, payload }
    },
  })
  // The isolated child contains no usable credentials, payment code or outbound transport.
  process.env.STRIPE_SECRET_KEY = ['sk','live',''].join('_')
  const catalog = (await import('@/lib/orders/production-check')).approvedProducts as PrintProduct[]
  catalog.push(job)
  const { dispatchOrder, latestDispatch } = await import('@/lib/fulfillment/dispatch-service')
  const send = () => dispatchOrder({ orderId, actorId })
  for (const channel of ['redstone','email'] as const) {
    job.channel=channel
    await assert.rejects(send(),/Proof preparation is disabled/)
    assert.equal(attempts.length + providerCalls + files.size,0)
  }
  simulate=true
  job.channel='redstone'
  await assert.rejects(dispatchOrder({ orderId, actorId, vendorId:randomUUID() }), /confirmed instructions/)
  assert.equal(attempts.length,0)
  order.vendor_assignments = { dispatchId:randomUUID(), vendorId }
  await assert.rejects(send(),/already dispatched/)
  assert.equal(attempts.length,0)
  assert.equal(providerCalls,0)
  reset()
  mode='unsigned'
  await assert.rejects(send(),/sign vendor/)
  assert.equal((attempts[0].package as Row).safeToRetry,true)
  assert.equal((attempts[0].package as Row).retryStage,'file_staging')
  const saved = structuredClone(attempts[0])
  const stagingHistory = (size:number) => Array.from({length:size},(_,index):Row => {
    const id = randomUUID()
    return { ...saved, id, dispatched_at:stagedAt(index), updated_at:stagedAt(index),
      package:{ ...(saved.package as Row), csvPath:`dispatch/${orderId}/${id}/recipients.csv` } }
  })
  mode='success'
  for (const at of [2,0]) {
    for (const change of [
      { accepted_at:stagedAt(0) }, { tracking_carrier:'USPS' }, { shipped_at:stagedAt(0) },
      ...[{ outcome:'accepted' }, { apiTest:false }, { supplierJobId:'job' }, { shipmentNotice:'sent' },
        { dueDate:'fictional' }, { jobType:'post card' }, { proofRevision:1 }, { supplierProofSha256:proof },
        { reviewHold:'production' }, { trackingCorrection:{pending:false} }].map(extra => ({ package:extra })),
    ]) {
      reset()
      attempts.push(...stagingHistory(3))
      const row = attempts[at]
      if ('package' in change) Object.assign(row.package as Row, change.package)
      else Object.assign(row,change)
      const copy = structuredClone(attempts)
      await assert.rejects(send(),/review/i)
      assert.deepEqual(attempts,copy)
      assert.deepEqual(sequence,[])
      assert.equal(providerCalls,0)
    }
  }
  for (const change of ['tie','duplicate','wrong-order','wrong-vendor','changed-manifest','prior-handoff','overflow','at-limit']) {
    reset()
    attempts.push(...stagingHistory(change==='overflow' ? 21 : change==='at-limit' ? 20 : 3))
    const prior = attempts[0]
    if (change==='tie') prior.dispatched_at = attempts[1].dispatched_at
    if (change==='duplicate') prior.id = attempts[2].id
    if (change==='wrong-order') prior.order_id = randomUUID()
    if (change==='wrong-vendor') prior.vendor_id = randomUUID()
    if (change==='changed-manifest') (prior.package as Row).csvSha256 = proof
    if (change==='prior-handoff') prior.status = 'sent'
    const before = structuredClone(attempts)
    await assert.rejects(send(),/review/i)
    if (['tie','duplicate','wrong-order','prior-handoff','overflow'].includes(change)) {
      await assert.rejects(latestDispatch(orderId),/review/i)
    }
    assert.deepEqual(attempts,before)
    assert.deepEqual(sequence,[])
    assert.equal(providerCalls,0)
  }
  for (const field of ['tracking_numbers','shipped_at','delivered_at']) {
    reset()
    attempts.push(...stagingHistory(2))
    order[field] = field==='tracking_numbers' ? [] : stagedAt(0)
    await assert.rejects(send(), /already dispatched/)
    delete order[field]
    assert.deepEqual(sequence,[])
  }
  reset()
  attempts.push(...stagingHistory(19))
  const accepted = await send()
  assert.equal(attempts.length,20)
  assert.equal((await latestDispatch(orderId))?.id,accepted.dispatchId)
  assert.equal(providerCalls,1)
  for (mode of ['late-receipt','late-assignment','changed-claim','changed-clock']) {
    reset()
    attempts.push(...stagingHistory(3))
    await assert.rejects(send(),/review/i)
    assert.deepEqual(sequence,['reserved','upload','verify','exclusions'])
    assert.equal(providerCalls,0)
    const claim = attempts[3]
    if (mode.startsWith('changed-')) {
      assert.equal(claim.status,'sending')
      if (mode==='changed-claim') assert.equal((claim.package as Row).outcome,'accepted')
    } else {
      assert.equal(claim.status,'failed')
      assert.equal((claim.package as Row).reviewHold,'production')
    }
    const held = structuredClone(attempts)
    await assert.rejects(send(),/review|already dispatched/i)
    assert.deepEqual(attempts,held)
    assert.equal(providerCalls,0)
  }
  reset()
  attempts.push(saved)
  for (const change of [{ vendor_id:randomUUID() }, ...['csvPath','csvSha256','purpose','printColor','proofSha256','quoteRevision'].map(key =>
    ({ package:{ ...(saved.package as Row),[key]:'changed' } }))]) {
    attempts[0]={ ...saved, ...change }
    await assert.rejects(send(),/original dispatch package/)
    assert.equal(attempts.length,1)
    assert.equal(providerCalls,0)
  }
  attempts[0]=saved
  await assert.rejects(dispatchOrder({ orderId,actorId,auto:true }),/already dispatched/)
  mode='success'
  await send()
  assert.equal(attempts.length,2)
  assert.equal(providerCalls,1)
  assert.equal(sequence.filter(v=>v==='exclusions').length,1)
  reset()
  mode='unsigned'
  await assert.rejects(send(),/sign vendor/)
  mode='changed-retry'
  await assert.rejects(send(),/Review the other attempt/)
  assert.equal((attempts[1].package as Row).safeToRetry,false)
  assert.equal(providerCalls,0)
  for (const channel of ['redstone','email'] as const) {
    job.channel=channel
    for (const scenario of ['excluded','payment','unavailable','corrupt']) {
      reset()
      mode=scenario
      await assert.rejects(send())
      assert.equal(attempts[0].status,'failed')
      const detail = attempts[0].package as Row
      assert.equal(detail.reviewHold,scenario==='excluded'?'excluded_address':'production')
      assert.equal(detail.safeToRetry,false)
      assert.equal(detail.retryStage,undefined)
      assert.doesNotMatch(JSON.stringify(attempts),/Provider details/)
      const original = structuredClone(attempts)
      mode='unsigned'
      await assert.rejects(send(),/review/i)
      mode='success'
      await assert.rejects(send(),/review/i)
      await assert.rejects(dispatchOrder({ orderId,actorId,auto:true }),/review/i)
      assert.deepEqual(attempts,original)
      assert.equal(providerCalls,0)
    }
  }
  // A legacy flag without a known failure stage cannot release a held order.
  Object.assign(attempts[0],{ package:{ safeToRetry:true } })
  await assert.rejects(send(),/review/i)
  Object.assign(attempts[0],{ package:{ safeToRetry:true, retryStage:'file_staging', reviewHold:'production' } })
  await assert.rejects(send(),/review/i)
  assert.equal(attempts.length,1)
  assert.equal(providerCalls,0)
  reset()
  mode='exclusion-race'
  await assert.rejects(send(),/excluded address/i)
  assert.equal(attempts.length,2)
  assert.deepEqual(sequence,['reserved'])
  assert.equal((attempts[1].package as Row).reviewHold,'excluded_address')
  assert.equal((attempts[1].package as Row).safeToRetry,false)
  assert.equal(providerCalls,0)
  for (mode of ['timeout','duplicate','lost-write','lost-assignment','lost-email']) {
    reset()
    job.channel = mode==='lost-email' ? 'email' : 'redstone'
    await assert.rejects(send())
    await assert.rejects(send(),/already dispatched/)
    assert.equal(attempts.length,1)
    assert.equal(providerCalls,1)
    assert.equal(attempts[0].status,mode==='lost-assignment' ? 'sent' : 'sending')
  }
  for (const channel of ['redstone','email'] as const) {
    reset()
    mode='success'
    job.channel=channel
    const results = await Promise.allSettled([send(),send()])
    assert.equal(results.filter(v=>v.status==='fulfilled').length,1)
    assert.equal(attempts.length,1)
    assert.equal(providerCalls,1)
    assert.equal(attempts[0].status,'sent')
    assert.equal((order.vendor_assignments as Row).dispatchId,attempts[0].id)
    assert.deepEqual(sequence,['reserved','upload','verify','exclusions',channel==='redstone'?'api':'email'])
    assert.doesNotMatch(JSON.stringify(attempts),/token=/)
    assert.ok(!JSON.stringify(attempts).includes(recipientId))
  }
  // Inspect both deliveries outside the provider stub so the dispatcher's
  // lost-receipt handling cannot convert a failed assertion into a held send.
  assert.equal(messages.length,2)
  for (const { to,content,staged } of messages) {
    assert.equal(to,'printer@example.test')
    assert.equal(staged.purpose,'proof_preparation')
    for (const field of ['subject','text','html']) {
      const part = String(content[field])
      assert.match(part,/production hold/i)
      assert.match(part,/proof (?:preparation )?only/i)
      assert.match(part,/do not print or mail/i)
      assert.match(part,/separate explicit written release/i)
      assert.doesNotMatch(part,/new print job|ready for production/i)
    }
    for (const body of [content.html,content.text]) {
      assert.ok(String(body).includes(job.printerInstructions!))
      assert.ok(String(body).includes(String(staged.printerInstructions)))
      for (const path of [staged.proofPath,staged.csvPath]) {
        assert.ok(String(body).includes('https://example.test/' + path + '?token=sample'))
      }
    }
  }
  assert.equal(networkCalls,0)
  console.log('Verified handoff gates')
}

run().catch(error => { console.error(error); process.exitCode = 1 })
