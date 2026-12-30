# Use -Standalone for offline PostgreSQL 17 or -Disposable for isolated Docker.
# One session keeps all synthetic route writes inside the same rollback.
[CmdletBinding()]
param([switch]$Disposable, [switch]$Standalone)
$ErrorActionPreference = 'Stop'
$mode = 'disposable'
if ($Standalone) {
  if ($Disposable) { throw 'Choose one isolated database mode.' }
  $mode = 'standalone'
} elseif (-not $Disposable) {
  $mapping = docker port supabase_db_yls 5432/tcp
  if ($LASTEXITCODE -ne 0 -or !($mapping -match ':42441$')) { throw 'Verify the local YLS database port.' }
  $mode = 'existing-local'
}

$fixture = @'
const assert = require('node:assert/strict')
const { randomUUID, createHash } = require('node:crypto')
const { readFileSync } = require('node:fs')
const { compileFunction } = require('node:vm')
const ts = require('typescript')
const owner = randomUUID(), draft = randomUUID(), outsider = randomUUID()
const intent = 'pi_' + draft.replaceAll('-', ''), customer = 'cus_' + owner
const proofFile = new Blob(['%PDF-1.7 synthetic only'],{type:'application/pdf'})
const proof = createHash('sha256').update('%PDF-1.7 synthetic only').digest('hex')
const charge = 'ch_' + draft, method = 'pm_simulated', revision = 'a'.repeat(64)
const cents = 1250, expiry = Math.floor(Date.now() / 1000) + 8 * 3600
const quote = { ok: true, recordCount:10, amountCents: cents, total: cents/100, quoteRevision: revision, currency: 'usd',
  pricingInputs: { quoteRevision: revision, recordCount:10, serverTotal: (cents/100).toFixed(2) },
  snapshot: { addressValidation:{deliverableRecords:10}, pricing: { totalPrice: cents/100, quoteRevision: revision } } }
const orderState = { orderId: draft, payment: { paymentIntentId: intent, paymentMethodId: method } }
const checks = readFileSync('supabase/tests/checkout_charge.sql','utf8')
const pins = readFileSync('supabase/tests/checkout_pin.sql','utf8')
assert.match(pins,/^\s*(?:--[^\r\n]*\s+)*do \$\$(?:(?!\$\$)[\s\S])+\$\$;\s*$/i,'Expected isolated checkout pin assertions')
assert.match(checks,/^\s*(?:--[^\r\n]*\s+)*do \$\$[^$]*\$\$;\s*$/i,'Expected one isolated assertion block')

const mode = process.argv[2]
assert.ok(['standalone','disposable','existing-local'].includes(mode))
const recovery = process.argv[3]
assert.ok(recovery==='approve' || (mode==='standalone' && recovery==='reconcile'))
let isolated, pg, output, closed
async function open() {
  if (mode === 'standalone') {
    const { openStandaloneCheckout } = await import('./tests/orders/checkout-standalone.mjs')
    isolated = await openStandaloneCheckout()
    return
  }
  if (mode === 'disposable') {
    const { openPaymentDb } = await import('./tests/orders/disposable-review-db.mjs')
    isolated = await openPaymentDb()
    pg = isolated.session
  } else {
    pg = require('node:child_process').spawn('docker', ['exec','-i','supabase_db_yls','psql',
      '-XqAt','-v','ON_ERROR_STOP=1','-v','VERBOSITY=terse','-U','postgres','-d','postgres'],
    { stdio: ['pipe','pipe','inherit'], windowsHide: true })
  }
  output = require('node:readline').createInterface({ input: pg.stdout })[Symbol.asyncIterator]()
  closed = new Promise(resolve => pg.once('close',resolve))
}
async function sql(statement) {
  if (mode === 'standalone') return isolated.sql(statement)
  pg.stdin.write(statement + '\n\\echo __done__\n')
  const lines = []
  while (true) {
    const { value, done } = await output.next()
    assert.ok(!done, 'Local database session ended unexpectedly')
    if (value === '__done__') return lines.join('\n')
    lines.push(value)
  }
}

// Only accept queries on this run's synthetic keys. No connection to PostgREST or a provider.
const scope = { order_drafts: "id='" + draft + "'", user_profiles: "user_id='" + owner + "'",
  checkout_attempts: "draft_id='" + draft + "'", orders: "stripe_payment_intent_id='" + intent + "'",
  checkout_reviews: "draft_id='" + draft + "'", refund_operations: "intent_id='" + intent + "'" }
function literal(value) {
  if (value === null) return 'null'
  const text = typeof value === 'object' ? JSON.stringify(value) : String(value)
  return "'" + text.replaceAll("'", "''") + "'"
}
function column(name) {
  if (['metadata->>checkout_draft_id','metadata->>attempt_id','metadata->>proof_sha256','metadata->>charge_id','metadata->>capture_before','metadata->>notice_revision'].includes(name)) {
    return 'metadata->>' + literal(name.split('->>')[1])
  }
  assert.match(name, /^[a-z_]+$/)
  return name
}
let failInsert = true, loseLink = true, loseConfirmation = false, links = 0, decisions = 0
let failClose = false, failAcknowledgement = false, legacyBranch = false, legacyLinks = 0
const address='customer@example.test'
const sent=[]
const db = {
 storage:{from:bucket=>{
   assert.equal(bucket,'design-previews')
   return {download:async key=>{
     assert.equal(key,owner+'/proofs/order-'+orderId+'-'+proof+'.pdf')
     return {data:proofFile}
   }}
 }},
 auth:{ admin:{ getUserById:async uid=>{
  assert.equal(uid,owner)
  return { data:{user:{id:owner,email:address,email_confirmed_at:new Date().toISOString()}} }
}}}, from(table) {
  assert.ok(Object.hasOwn(scope,table))
  const where = [scope[table]]
  let change, insert, ignoreDuplicate = false, counted = false, projection = '*'
  async function execute(single) {
    const target = 'public.' + table, filter = ' where ' + where.join(' and ')
    let command = 'select ' + projection + ' from ' + target + filter
    if (insert) {
      const columns = Object.keys(insert).map(column).join(',')
      command = 'insert into ' + target + '(' + columns + ') values (' + Object.values(insert).map(literal).join(',') + ')' +
        (ignoreDuplicate ? ' on conflict (draft_id) do nothing' : '') + ' returning ' + projection
    } else if (change) {
      if (table === 'order_drafts' && change.status && failClose) {
        failClose = false
        return {error:{code:'simulated_close_interruption'}}
      }
      if (table === 'checkout_attempts' && change.closed_draft_revision && failAcknowledgement) {
        failAcknowledgement = false
        return {error:{code:'simulated_acknowledgement_interruption'}}
      }
      if (change.order_id && loseLink) {
        loseLink = false
        return { error: { code:'simulated_link_interruption' } }
      }
      const fields = Object.entries(change).map(([k,v]) => column(k) + '=' + literal(v))
      command = 'update ' + target + ' set ' + fields.join(',') + filter + ' returning ' + projection
    }
    const interrupt = table === 'orders' && insert && failInsert
    if (interrupt) await sql('savepoint failed_insert;')
    // Standalone debug output quotes and wraps rows. Send a single hex
    // column to keep nested JSON and any newlines intact across the pipe.
    const encoded = await sql("with result as (" + command + ") select encode(convert_to(" +
      "coalesce(json_agg(result),'[]')::text,'UTF8'),'hex') as row_hex from result;")
    const rows = JSON.parse(Buffer.from(encoded,'hex').toString('utf8'))
    if (interrupt) {
      assert.equal(rows.length,1)
      await sql('rollback to failed_insert; release savepoint failed_insert;')
      failInsert = false
      return { error: { code:'simulated_insert_failure' } }
    }
    if (change?.order_id) {
      if (legacyBranch) legacyLinks += rows.length
      else links += rows.length
      if (loseConfirmation && rows.length) {
        loseConfirmation = false
        return { error: { code:'simulated_link_receipt_loss' } }
      }
    }
    if (change?.decision) decisions += rows.length
    if (counted) return { data:rows, count:rows.length }
    if (rows.length > 1 || (single && !rows.length)) return { error: { code:'cardinality' } }
    return { data: rows[0] ?? null }
  }
  return {
    select(fields, options) {
      if (fields && fields !== '*') projection = fields.split(',').map(field => column(field.trim())).join(',')
      if (options) {
        assert.deepEqual(options,{count:'exact'})
        counted = true
      }
      return this
    },
    eq(k,v) { where.push(column(k) + '=' + literal(v)); return this },
    gt(k,v) { where.push(column(k) + '>' + literal(v)); return this },
    is(k,v) { assert.equal(v,null); where.push(column(k) + ' is null'); return this },
    match(keys) { for (const [k,v] of Object.entries(keys)) this.eq(k,v); return this },
    upsert(row,options) {
      assert.deepEqual(options,{ onConflict:'draft_id',ignoreDuplicates:true })
      insert = row; ignoreDuplicate = true; return this
    },
    insert(row) { insert = row; return this },
    update(row) { change = row; return this },
    single() { return execute(true) }, maybeSingle() { return execute(false) },
    then(resolve,reject) { return execute(false).then(resolve,reject) },
  }
} }
async function read(table) {
  const row = await db.from(table).select('*').maybeSingle()
  assert.ok(!row.error, 'Duplicate rows in ' + table)
  return row.data
}

// Run the real TS handlers with an explicit import list. The process object contains only a synthetic mode marker.
const modules = { zod: require('zod'), 'node:crypto': require('node:crypto'),
  'node:util':require('node:util'), 'server-only':{} }
function load(file) {
  const source = readFileSync(file + '.ts','utf8')
  const js = ts.transpileModule(source, { compilerOptions: {
    module:ts.ModuleKind.CommonJS, target:ts.ScriptTarget.ES2022, esModuleInterop:true } }).outputText
  const exports = {}
  const resolve = key => { assert.ok(Object.hasOwn(modules,key), 'Unexpected import ' + key); return modules[key] }
  compileFunction(js,['exports','require','process'],{ filename:file + '.ts' })(
    exports, resolve, { env: { STRIPE_SECRET_KEY:'sk_test_simulated' } })
  return exports
}
modules['@/lib/payments/proof-deadline'] = modules['./proof-deadline'] = load('lib/payments/proof-deadline')
modules['@/lib/payments/refund-history'] = modules['./refund-history'] = load('lib/payments/refund-history')
const payment = modules['@/lib/payments/order-payment'] = modules['./order-payment'] = load('lib/payments/order-payment')
modules['./draft-json'] = load('lib/orders/draft-json')
const drafts = modules['@/lib/orders/checkout-draft'] = load('lib/orders/checkout-draft')
modules['@/lib/payments/checkout-pin'] = modules['./checkout-pin'] = load('lib/payments/checkout-pin')
const link = modules['@/lib/payments/checkout-link'] = load('lib/payments/checkout-link')
modules['@/lib/orders/draft-order'] = load('lib/orders/draft-order')
modules['@/lib/payments/payment-customer'] = load('lib/payments/payment-customer')
const checkout = modules['@/lib/payments/checkout-attempt'] = load('lib/payments/checkout-attempt')
modules['@/lib/orders/order-insert'] = load('lib/orders/order-insert')
modules['@/lib/orders/proof-review'] = load('lib/orders/proof-review')

let duringProof
let pi, confirms = 0, captures = 0, handoffs = 0, orderId
const provider = {
  paymentMethods: { retrieve: async () => ({ id:method,type:'card',card:{},livemode:false,customer }) },
  paymentIntents: {
    async retrieve(id) { assert.equal(id,intent); return structuredClone(pi) },
    async confirm(id,params,options) {
      confirms++
      assert.equal(options.idempotencyKey,'authorize:' + pi.metadata.attempt_id + ':' + method)
      assert.equal(params.payment_method,method)
      pi = { ...pi, status:'requires_capture', amount_capturable:cents, payment_method:method,
        latest_charge: { id:charge, payment_intent:id, customer, currency:'usd', disputed:false, amount:cents,
          captured:false, amount_captured:0, amount_refunded:0, payment_method_details:{ card:{capture_before:expiry} } } }
      throw Error('Authorization succeeded but the response was lost')
    },
    async capture(id,params,options) {
      captures++
      const order = await read('orders')
      assert.ok(order.proof_approved_at && order.proof_approved_by === owner && order.payment_status === 'authorized')
      assert.equal((await read('checkout_attempts')).decision,'capture')
      assert.equal(id,intent)
      assert.equal(params.amount_to_capture,cents)
      assert.equal(options.idempotencyKey,'capture:' + orderId)
      pi = { ...pi, status:'succeeded', amount_received:cents, amount_capturable:0,
        latest_charge:{ ...pi.latest_charge, captured:true, amount_captured:cents } }
      throw Error('Capture succeeded but the response was lost')
    },
  },
}
class SimulatedStripe {
  static errors = { StripeError: class extends Error {} }
  constructor() { return provider }
}
Object.assign(modules,{
  stripe:SimulatedStripe, 'next/server':{ NextResponse:{ json:(body,opts) => ({ body,status:opts?.status ?? 200 }) } },
  '@/lib/orders/private-request':{ privateOrderRequest:fn => fn },
  '@/lib/auth/middleware':{ withAuth:fn => fn }, '@/utils/supabase/service':{ createClient:() => db },
  '@/lib/orders/pricing-config':{ loadPricingConfig:async () => [] },
  '@/lib/orders/trusted-checkout':{ loadTrustedCheckout:async () => quote,
    checkoutPaymentError: p => p.amount === cents && p.metadata.quote_revision === revision ? null : { status:409 } },
  '@/lib/orders/generate-proof':{ getUserEmail:async () => null },
  '@/lib/orders/recheck-production':{ recheckProduction:async () => { await duringProof?.(); return null } },
  '@/lib/email':{ trySendEmail:async (to,content)=>{
    assert.equal(to,address)
    assert.ok(content.text.includes(orderId))
    sent.push(content.subject)
    if (sent.length===2 && recovery==='reconcile') throw Error('Lost payment notice reply')
    return true
  } }, '@/lib/email/templates':load('lib/email/templates'),
  '@/lib/fulfillment/dispatch-service':{ dispatchOrder:async () => {
    const order = await read('orders')
    assert.equal(order.payment_status,'captured')
    assert.equal(order.amount_captured,cents/100)
    handoffs++
  } },
})
modules['./order-summary']=load('lib/orders/order-summary')
modules['./customer-proof']=load('lib/orders/customer-proof')
modules['./proof-storage']={PROOF_BUCKET:'design-previews'}
modules['./proof-file']=load('lib/orders/proof-file')
const notices=modules['@/lib/orders/order-notice']=load('lib/orders/order-notice')
const authorize = load('app/api/payments/authorize/route').POST
const submit = load('app/api/orders/submit/route').POST
const approve = load('app/api/orders/[orderId]/approve/route').POST
async function request(handler,expected,userId = owner,action = 'approve',proofRevision = proof) {
  const body = action==='reject' ? { action } : handler === approve ? { action, proofRevision } :
    { orderState, paymentIntentId:intent, paymentMethodId:method }
  if (expected === 500) console.log('Expecting a simulated interruption during ' +
    (handler === authorize ? 'authorization' : handler === submit ? (failInsert ? 'insert' : 'link') : 'capture'))
  const reply = await handler({ signal:new AbortController().signal, json:async () => body, nextUrl:{ pathname:'/api/orders/' + orderId + '/approve' } },{ userId })
  assert.equal(reply.status,expected,JSON.stringify(reply))
  return reply.body
}

// Both sample writes are checked against the backend clock after it takes a
// row lock. Derive the fixture timestamp from that clock at millisecond precision.
async function reviewClock() {
  const tick=Number(await sql('select floor(extract(epoch from clock_timestamp())*1000)::bigint as review_tick;'))
  assert.ok(Number.isSafeInteger(tick) && Math.abs(Date.now()-tick)<10000)
  return tick
}
async function seedReview() {
  const saved = await read('order_drafts')
  assert.equal(saved.user_id,owner)
  const issued = await reviewClock()
  const binding = {
    draft_id:draft, owner_id:owner, draft_revision:saved.updated_at, draft_hash:drafts.draftHash(saved),
    preview_id:randomUUID(), pdf_hash:proof, page_count:2, quote_revision:revision, amount_cents:cents,
    issued_at:new Date(issued).toISOString(), expires_at:new Date(issued+1800000).toISOString(),
  }
  const inserted = await db.from('checkout_reviews').insert(binding).select('*').single()
  assert.equal(inserted.data.approval_id,null)
  const approvalId = randomUUID()
  const { data:approved } = await db.from('checkout_reviews')
    .update({ approval_id:approvalId, approved_at:new Date(await reviewClock()).toISOString() })
    .match(binding).is('approval_id',null).is('approved_at',null).select('*').single()
  assert.equal(approved.approval_id,approvalId)
  assert.equal(Date.parse(approved.expires_at)-Date.parse(approved.issued_at),1800000)
  assert.ok(Date.parse(approved.approved_at)>=issued)
  quote.review = { approvedAt:approved.approved_at, pdfHash:approved.pdf_hash,
    draftRevision:approved.draft_revision, previewId:approved.preview_id,
    expiresAt:approved.expires_at, amountCents:approved.amount_cents }
  orderState.approval = { approvedBy:owner, previewId:approved.preview_id, approvalId,
    approvedAt:approved.approved_at, designLocked:true, termsAccepted:true, quoteRevision:revision }
}

async function run() {
  console.log('Testing recovery via ' + recovery + ' with fresh fictional checkout records')
  await open()
  await sql("begin; set local statement_timeout='10s'; set local idle_in_transaction_session_timeout='30s'; set local time zone 'UTC';")
  if (isolated) {
    assert.equal(await sql("select count(*) from pg_attribute where attrelid='public.checkout_attempts'::regclass and attname='charge_id' and not attisdropped;"),'1')
  } else {
    assert.equal(await sql("select count(*) from supabase_migrations.schema_migrations where version='20261215190229';"),'1')
  }
  await sql('savepoint charge_checks;\n' + checks + '\nrollback to charge_checks; release savepoint charge_checks;')
  await sql('savepoint pin_checks;\n' + pins + '\nrollback to pin_checks; release savepoint pin_checks;')
  console.log('PASS matching private approval required, attempted changes held and association preserved')
  await sql("insert into auth.users(id) values ('" + owner + "');" +
    "insert into public.user_profiles(user_id,stripe_customer_id) values ('" + owner + "','" + customer + "')" +
    " on conflict(user_id) do update set stripe_customer_id=excluded.stripe_customer_id;" +
    "insert into public.order_drafts(id,user_id,order_state) values ('" + draft + "','" + owner + "','{}'); set local role service_role;")
  await seedReview()
  const first = await checkout.checkoutAttempt(db,owner,orderState,quote)
  assert.ok(first)
  assert.equal(first.review_preview_id,quote.review.previewId)
  assert.equal(first.pending_draft_id,draft)
  assert.equal(first.review_pdf_hash,proof)
  assert.equal(first.review_draft_revision,quote.review.draftRevision)
  for(const patch of [{previewId:randomUUID()},{pdfHash:'0'.repeat(64)},{approvedAt:new Date(0).toISOString()}]) {
    assert.equal(await checkout.checkoutAttempt(db,owner,orderState,{ ...quote,review:{...quote.review,...patch} }),null)
  }
  assert.equal((await checkout.checkoutAttempt(db,owner,orderState,quote)).id,first.id)
  await checkout.recordIntent(db,first,intent)
  await checkout.recordIntent(db,first,intent)
  await assert.rejects(checkout.recordIntent(db,first,intent + '2'),/conflict/)
  const retry = (who = owner, amountCents = cents) => checkout.checkoutAttempt(db,who,orderState,{ ...quote,amountCents },intent)
  const stale = await retry()
  assert.equal(await retry(outsider),null)
  assert.equal(await retry(owner,cents+1),null)
  pi = { id:intent, customer, amount:cents, currency:'usd', status:'requires_confirmation', capture_method:'manual',
    livemode:false, metadata:{ attempt_id:first.id, user_id:owner, quote_revision:revision } }
  await request(authorize,500)
  assert.equal((await retry()).charge_id,null)
  assert.equal((await request(authorize,200)).status,'succeeded')
  const before = new Date(expiry*1000).toISOString()
  assert.equal(await checkout.recordHold(db,stale,pi),before)
  for (const patch of [{id:charge + '2'}, {payment_method_details:{card:{capture_before:expiry+1}}}]) {
    const changed = { ...pi,latest_charge:{...pi.latest_charge,...patch} }
    assert.equal(await checkout.recordHold(db,stale,changed),null)
    assert.equal(await checkout.recordHold(db,await retry(),changed),null)
  }
  assert.equal(confirms,1)
  console.log('PASS charge constraints, owner and amount checks, lost authorization and competing hold retries')

  await request(submit,500)
  assert.equal(failInsert,false)
  assert.equal(await read('orders'),null)
  const held = await retry()
  assert.equal(held.charge_id,charge)
  assert.equal(Date.parse(held.capture_before),expiry*1000)
  await request(submit,500)
  assert.equal(loseLink,false)
  const order = await read('orders')
  orderId = order.id
  assert.equal((await retry()).order_id,null)
  assert.equal(order.metadata.checkout_draft_id,draft)
  assert.equal(await checkout.checkoutAttempt(db,owner,orderState,quote),null)
  // Restore legacy evidence without a verifiable sample pin. New attempts
  // cannot replace that reservation or guess its approval.
  const legacy="update public.checkout_attempts set review_preview_id=null, review_draft_revision=null,"+
    "review_approved_at=null,review_expires_at=null,review_pdf_hash=null where "+scope.checkout_attempts+";"
  await sql('savepoint lost_attempt; '+legacy)
  assert.equal(await retry(),null)
  await sql("update public.checkout_attempts set draft_id='" + randomUUID() +
    "' where " + scope.checkout_attempts + ';')
  assert.equal(await read('checkout_attempts'),null)
  assert.equal(await checkout.checkoutAttempt(db,owner,orderState,quote),null)
  assert.equal(await read('checkout_attempts'),null)
  await sql('rollback to lost_attempt; release savepoint lost_attempt;')
  assert.equal((await retry()).id,first.id)
  console.log('PASS surviving order prevents a replacement checkout after the draft loses its attempt')
  assert.ok(!JSON.stringify(order).includes(orderState.approval.approvalId))
  assert.equal(await link.checkoutAssociation(db,owner,order,'inspect'),'restore_link')
  assert.equal((await read('order_drafts')).status,'active')
  assert.equal((await retry()).order_id,null)
  await request(submit,409,outsider)
  // A consistent but different order total must not attach to the original attempt.
  await sql('savepoint changed_total; update public.orders set total_cost=13,amount_authorized=13 where ' + scope.orders + ';')
  await request(submit,409)
  assert.equal((await read('checkout_attempts')).order_id,null)
  await sql('rollback to changed_total; release savepoint changed_total;')
  assert.equal((await retry()).order_id,null)
  // The pinned row rejects replacements in SQL. Independently retain the
  // original recovery tests for a legacy snapshot without those references.
  await sql('savepoint legacy_restore; '+legacy)
  assert.equal(await link.checkoutAssociation(db,owner,order,'inspect'),'restore_link')
  assert.equal(await retry(),null)
  await sql('savepoint changed_review;')
  const issued = await reviewClock()
  const replacement = await db.from('checkout_reviews').update({
    preview_id:randomUUID(), approval_id:null, approved_at:null,
    issued_at:new Date(issued).toISOString(), expires_at:new Date(issued+1800000).toISOString(),
  }).eq('preview_id',quote.review.previewId).select('*').single()
  assert.ok(replacement.data && replacement.data.preview_id !== quote.review.previewId)
  const revised = await db.from('checkout_reviews')
    .update({approval_id:randomUUID(),approved_at:new Date(await reviewClock()).toISOString()})
    .eq('preview_id',replacement.data.preview_id).is('approval_id',null).select('*').single()
  assert.ok(revised.data.approval_id)
  assert.equal(revised.data.pdf_hash,proof)
  await request(submit,409)
  assert.equal((await read('checkout_attempts')).order_id,null)
  await sql('rollback to changed_review; release savepoint changed_review;')
  await sql("savepoint changed_draft; update public.order_drafts set updated_at=updated_at+interval '1 second' where " +
    scope.order_drafts + ';')
  await request(submit,409)
  assert.equal((await read('checkout_attempts')).order_id,null)
  await sql('rollback to changed_draft; release savepoint changed_draft;')
  legacyBranch = true
  for (let i=0; i<2; i++) assert.equal((await request(submit,200)).orderId,orderId)
  assert.equal((await read('order_drafts')).status,'submitted')
  assert.equal((await read('checkout_attempts')).order_id,orderId)
  assert.equal((await read('checkout_attempts')).closed_draft_revision,null)
  assert.equal(legacyLinks,1)
  await sql('rollback to legacy_restore; release savepoint legacy_restore;')
  legacyBranch = false
  console.log('PASS legacy recovery and replay restored one link using the original receipt, then rolled back')
  assert.equal((await retry()).order_id,null)
  assert.deepEqual([links,decisions,confirms,captures,handoffs],[0,0,1,0,0])
  for (const edit of ["order_state='{\"different\":true}'::jsonb", "expires_at=now()-interval '1 second'"]) {
    await sql('savepoint edited; update public.order_drafts set ' + edit + ' where ' + scope.order_drafts + ';')
    await request(submit,409)
    assert.equal((await read('checkout_attempts')).order_id,null)
    if (edit.startsWith('expires_at')) assert.equal(await retry(),null)
    else assert.equal((await retry()).order_id,null)
    await sql('rollback to edited; release savepoint edited;')
  }
  console.log('PASS passive association check, superseded approval, content, revision and expiry holds')

  loseConfirmation = true
  failClose = true
  assert.equal((await request(submit,200)).orderId,orderId)
  assert.equal(failClose,false)
  assert.equal((await read('order_drafts')).status,'active')
  assert.equal((await read('checkout_attempts')).pending_draft_id,draft)
  assert.equal((await read('checkout_attempts')).order_id,orderId)
  assert.equal(await link.checkoutAssociation(db,owner,order,'inspect'),'linked')
  assert.equal((await read('order_drafts')).status,'active')
  failAcknowledgement = true
  assert.equal((await request(submit,200)).orderId,orderId)
  assert.equal(failAcknowledgement,false)
  assert.equal((await read('order_drafts')).status,'submitted')
  assert.equal((await read('checkout_attempts')).pending_draft_id,draft)
  for (let i=0; i<2; i++) assert.equal((await request(submit,200)).orderId,orderId)
  assert.equal((await read('checkout_attempts')).closed_draft_revision,quote.review.draftRevision)
  console.log('PASS interrupted close and acknowledgement, passive inspection and exact submit replay')
  assert.equal(loseConfirmation,false)
  assert.equal(links,1)
  assert.equal((await read('order_drafts')).status,'submitted')
  assert.equal((await read('checkout_attempts')).pending_draft_id,null)
  assert.equal((await read('checkout_attempts')).review_preview_id,quote.review.previewId)
  assert.equal((await read('checkout_attempts')).order_id,orderId)
  assert.equal(await retry(),null)
  assert.equal(await sql("insert into public.orders(stripe_payment_intent_id) values ('" + intent +
    "') on conflict (stripe_payment_intent_id) where stripe_payment_intent_id is not null do nothing returning id;"),'')
  assert.equal((await read('orders')).id,orderId)
  console.log('PASS failed insert, lost link and lost confirmation, owner-scoped recovery and duplicate prevention')

  // A repaired link must not replay the missing confirmation. Simulate the
  // publication record separately and race two claims on its single revision.
  assert.equal(order.metadata.order_notices.confirmation.state,'pending')
  assert.equal(sent.length,0)
  const staged=notices.stageNotice({...order.metadata,proof_sha256:proof},'proof')
  assert.equal(staged.previous,order.metadata.notice_revision)
  const path=owner+'/proofs/order-'+orderId+'-'+proof+'.pdf'
  const published=await db.from('orders').update({metadata:staged.metadata,proof_urls:[path]})
    .eq('id',orderId).eq('metadata->>notice_revision',staged.previous).select('id').single()
  assert.equal(published.data.id,orderId)
  const sendProof=()=>notices.notifyOrder(db,staged,{id:orderId,owner,intent,amount:12.5,count:10})
  await Promise.all([sendProof(),sendProof()])
  await sendProof()
  assert.equal(sent.length,1)
  assert.match(sent[0],/proof/i)
  const marked = await db.from('orders').select('*').eq('id',orderId).single()
  assert.equal(marked.data.metadata.order_notices.proof.state,'accepted')
  assert.equal(marked.data.metadata.order_notices.confirmation.state,'pending')
  console.log('PASS two competing notice claims, one simulated acceptance and no replay')
  assert.ok(marked.data)
  await request(approve,404,outsider)
  const partial = await db.from('orders').update({proof_approved_by:owner}).eq('id',orderId).single()
  assert.equal(partial.data.proof_approved_at,null)
  assert.equal(partial.data.proof_approved_by,owner)
  await request(approve,409)
  await request(approve,409,owner,'reject')
  assert.equal((await read('checkout_attempts')).decision,null)
  assert.deepEqual([decisions,captures,handoffs],[0,0,0])
  const original = await db.from('orders').update({proof_approved_by:null}).eq('id',orderId).single()
  assert.equal(original.data.proof_approved_by,null)
  console.log('PASS partial approval blocks both capture and release')
  assert.equal(captures,0)
  // Simulate a worker stopping immediately after the decision was reserved.
  // A retry cannot fill in missing consent or reuse a pre-reservation timestamp.
  await sql("savepoint interrupted; update public.checkout_attempts set decision='capture'," +
    "decided_at=clock_timestamp() where " + scope.checkout_attempts + ';')
  const interrupted = await read('checkout_attempts')
  assert.equal(interrupted.decision,'capture')
  await request(approve,409)
  await request(approve,409,owner,'reject')
  await request(approve,409,owner,'reconcile')
  assert.equal((await read('orders')).proof_approved_at,null)
  const staleTime = new Date(Date.parse(interrupted.decided_at)-1000).toISOString()
  const reused = await db.from('orders').update({proof_approved_at:staleTime,proof_approved_by:owner})
    .eq('id',orderId).select('*').single()
  assert.equal(Date.parse(reused.data.proof_approved_at),Date.parse(staleTime))
  await request(approve,409)
  await request(approve,409,owner,'reconcile')
  assert.deepEqual(await read('checkout_attempts'),interrupted)
  assert.deepEqual([decisions,captures,handoffs],[0,0,0])
  await sql('rollback to interrupted; release savepoint interrupted;')
  assert.equal((await read('checkout_attempts')).decision,null)
  console.log('PASS interrupted capture reservation rejects missing or reused approval without charge or release')

  const staleAuthorization = structuredClone(pi)
  await request(approve,500)
  assert.equal(pi.status,'succeeded')
  assert.equal(handoffs,0)
  const originalApproval = (await read('orders')).proof_approved_at
  assert.ok(originalApproval)
  await assert.rejects(payment.reserveDecision(db,marked.data,staleAuthorization,'release'),payment.PaymentConflict)
  // The database must not reserve a refund against an unconfirmed capture.
  await sql("do $$ begin begin insert into public.refund_operations(id,order_id,intent_id,actor_id,amount_cents) " +
    "values ('" + randomUUID() + "','" + orderId + "','" + intent + "','" + randomUUID() + "',1); " +
    "raise exception 'Unexpected refund reservation'; exception when raise_exception then " +
    "if sqlerrm <> 'Cannot refund unmatched payment' then raise; end if; end; end $$;")
  assert.equal(await sql('select count(*) from public.refund_operations where ' + scope.refund_operations + ';'),'0')
  assert.equal((await read('orders')).payment_status,'authorized')
  assert.deepEqual([decisions,captures,handoffs],[1,1,0])
  console.log('PASS refund cannot be reserved against an unconfirmed capture')
  let capturedAt
  if (recovery==='reconcile') {
    // Payment already recorded, order still submitted. This case uses a
    // different checkout from the ordinary lost-response approval retry.
    const paid = await db.from('orders').update({payment_status:'captured', amount_captured:cents/100,
      captured_at:new Date().toISOString()}).eq('id',orderId).select('*').single()
    capturedAt = paid.data.captured_at
    assert.ok(capturedAt)
    await request(approve,409,owner,'reconcile','d'.repeat(64))
    await sql('savepoint pending_refund;')
    const pending = await db.from('refund_operations').insert({
      id:randomUUID(),order_id:orderId,intent_id:intent,actor_id:randomUUID(),amount_cents:1,
    }).select('*').single()
    assert.equal(pending.data.status,'reserved')
    await request(approve,409,owner,'reconcile')
    assert.deepEqual(await read('orders'),paid.data)
    assert.deepEqual([decisions,captures,handoffs],[1,1,0])
    await sql('rollback to pending_refund;')
    let lateReservations=0
    duringProof=async()=>{
      const late=await db.from('refund_operations').insert({
        id:randomUUID(),order_id:orderId,intent_id:intent,actor_id:randomUUID(),amount_cents:1,
      }).select('*').single()
      assert.equal(late.data.status,'reserved')
      lateReservations++
    }
    await request(approve,409,owner,'reconcile')
    assert.equal(lateReservations,1)
    assert.deepEqual(await read('orders'),paid.data)
    assert.deepEqual([decisions,captures,handoffs],[1,1,0])
    duringProof=undefined
    await sql('rollback to pending_refund; release savepoint pending_refund;')
  }
  assert.equal((await request(approve,200,owner,recovery)).status,'processing')
  await request(approve,409)
  await request(approve,409,owner,'reconcile')
  const final = await read('orders')
  assert.equal(final.proof_approved_at,originalApproval)
  if (recovery==='reconcile') {
    assert.equal(final.captured_at,capturedAt)
    console.log('PASS reconciliation rejects stale proof and pending refund, preserves original approval and capture times')
  }
  assert.equal(final.metadata.order_notices.confirmation.state,'pending')
  assert.equal(final.metadata.order_notices.proof.state,'accepted')
  assert.equal(final.metadata.order_notices.payment.state,recovery==='reconcile'?'review':'accepted')
  assert.equal(sent.length,2)
  assert.match(sent[1],/payment/i)
  assert.ok(!JSON.stringify(final.metadata).includes(address))
  console.log('PASS one payment notice attempt with separate receipt and no repeat')
  await payment.verifyHandoffPayment(db,provider,final)
  assert.equal((await read('checkout_attempts')).decision,'capture')
  assert.deepEqual([decisions,confirms,captures,handoffs],[1,1,1,1])
  console.log('PASS proof before capture, lost capture response, one decision, one simulated capture and one simulated handoff')

  await sql('rollback;')
  for (const [table,filter] of Object.entries(scope)) {
    assert.equal(await sql('select count(*) from public.' + table + ' where ' + filter + ';'),'0',table)
  }
  assert.equal(await sql("select count(*) from auth.users where id='" + owner + "';"),'0')
  console.log('PASS rollback and zero remaining synthetic checkout rows')
}
run().catch(error => { console.error(error); process.exitCode = 1 }).finally(async () => {
  // A disconnected client also aborts the open transaction if an assertion or SQL command fails.
  try {
    if (pg) {
      pg.stdin.end()
      if (await closed !== 0) process.exitCode = 1
    }
  } finally {
    if (isolated) {
      await isolated.close()
      console.log('PASS removed disposable checkout database')
    }
  }
}).catch(error=>{console.error(error);process.exitCode=1})
'@
$cases = @('approve')
if ($Standalone) { $cases += 'reconcile' }
foreach ($case in $cases) {
  $fixture | node - $mode $case
  if ($LASTEXITCODE -ne 0) { throw "Local checkout recovery failed for $case." }
}
