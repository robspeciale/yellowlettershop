import 'server-only'
import {randomUUID} from 'node:crypto'
import {isDeepStrictEqual} from 'node:util'
import type {SupabaseClient} from '@supabase/supabase-js'
import {z} from 'zod'
import {trySendEmail} from '@/lib/email'
import {orderConfirmationEmail, paymentCapturedEmail, proofReadyEmail} from '@/lib/email/templates'
import {recordedCents, verifiedRefundHistory} from '@/lib/payments/refund-history'
import {beforeProofDeadline} from '@/lib/payments/proof-deadline'
import {customerProof} from './customer-proof'
import {proofBytes} from './proof-file'
import {PROOF_BUCKET} from './proof-storage'

const id=z.string().uuid()
const stamp=z.object({
  state:z.enum(['pending','sending','accepted','review']),
  at:z.string().datetime({precision:3}).refine(t => Date.parse(t) <= Date.now() &&
    new Date(t).toISOString()===t),
}).strict()
const receipts=z.object({
  version:z.literal(1),
  confirmation:stamp.optional(), proof:stamp.optional(), payment:stamp.optional(),
}).strict()
type Kind='confirmation'|'proof'|'payment'
type State=z.infer<typeof stamp>['state']
type Metadata=Record<string,unknown>
type Plan={
  kind:Kind
  previous:string|null
  metadata:Metadata & {notice_revision:string;order_notices:z.infer<typeof receipts>}
}
type Reference={
  id:string;owner:string;intent:string;amount:number;count:number
  approvedAt?:string;capturedAt?:string
}

// Store a pending entry in the same write as the order, PDF or payment receipt.
// A new revision guards every write so a late sender cannot replace newer metadata.
function existing(metadata:Metadata) {
  if(!metadata || typeof metadata!=='object' || Array.isArray(metadata))return null
  const legacy=metadata.notice_revision===undefined && metadata.order_notices===undefined
  const previous=legacy?null:metadata.notice_revision
  if(!legacy && (typeof previous!=='string' || !id.safeParse(previous).success ||
      !/^[a-f0-9]{8}-[a-f0-9]{4}-[1-8][a-f0-9]{3}-[89ab][a-f0-9]{3}-[a-f0-9]{12}$/i.test(previous)))return null
  const old=receipts.safeParse(legacy?{version:1}:metadata.order_notices)
  if(!old.success)return null
  return {previous:previous as string|null,notices:old.data}
}

export function canStageNotice(metadata:Metadata,kind:Kind) {
  const prior=existing(metadata)
  return !!prior && !prior.notices[kind]
}

function plan(metadata:Metadata,kind:Kind,state:State):Plan|null {
  const prior=existing(metadata)
  const expected=state==='pending'?undefined:state==='sending'?'pending':'sending'
  if(!prior || prior.notices[kind]?.state!==expected)return null
  const entry={state,at:new Date().toISOString()}
  return {kind,previous:prior.previous,metadata:{
    ...metadata,notice_revision:randomUUID(),order_notices:{...prior.notices,[kind]:entry},
  }}
}

export function stageNotice(metadata:Metadata,kind:Kind) {
  return plan(metadata,kind,'pending')
}

async function recipient(db:SupabaseClient,owner:string) {
  const {data,error}=await db.auth.admin.getUserById(owner)
  const user=data?.user
  if(error || !user || user.id!==owner || !user.email_confirmed_at ||
      !(Date.parse(user.email_confirmed_at)<=Date.now()))return null
  const email=z.string().email().safeParse(user.email)
  return email.success?email.data:null
}

async function current(db:SupabaseClient,entry:Plan,ref:Reference) {
  const cents=recordedCents(ref.amount)
  if(!id.safeParse(ref.id).success || !id.safeParse(ref.owner).success ||
      !cents || !Number.isSafeInteger(ref.count) || ref.count<1)return false
  const {data:row,error}=await db.from('orders').select('*')
    .eq('id',ref.id).eq('created_by',ref.owner).maybeSingle()
  if(error || !row || row.id!==ref.id || row.created_by!==ref.owner ||
      !row.metadata?.charge_id || !row.metadata.attempt_id ||
      !ref.intent || row.stripe_payment_intent_id!==ref.intent ||
      row.record_count!==ref.count || recordedCents(row.total_cost)!==cents ||
      recordedCents(row.amount_authorized)!==cents ||
      recordedCents(row.amount_refunded??0)!==0 || row.refunded_at!=null ||
      !isDeepStrictEqual(row.metadata,entry.metadata))return false
  const proof=customerProof(ref.owner,ref.id,row.proof_urls,row.metadata.proof_sha256)
  if(entry.kind!=='confirmation' &&
      (!proof?.revision || !Array.isArray(row.proof_urls) || row.proof_urls.length!==1 ||
       row.proof_urls[0]!==proof.path))return false
  if(entry.kind==='payment'){
    return !!ref.approvedAt && !!ref.capturedAt &&
      Date.parse(row.proof_approved_at)===Date.parse(ref.approvedAt) &&
      Date.parse(row.captured_at)===Date.parse(ref.capturedAt) &&
      row.status==='processing' && row.payment_status==='captured' &&
      recordedCents(row.amount_captured)===cents && !!proof?.revision &&
      row.proof_approved_by===ref.owner && Date.parse(row.proof_approved_at)<=Date.parse(row.captured_at) &&
      Date.parse(row.captured_at)<=Date.now() &&
      beforeProofDeadline(row.metadata.capture_before,Date.parse(row.proof_approved_at))
  }
  if(row.status!=='submitted'||row.payment_status!=='authorized'||row.proof_approved_at!=null||
      row.proof_approved_by!=null || row.captured_at!=null || recordedCents(row.amount_captured??0)!==0 ||
      !beforeProofDeadline(row.metadata.capture_before))return false
  return entry.kind==='proof' ? !!proof?.revision : row.proof_urls==null && !row.metadata.proof_sha256
}

// An order row may still be unchanged when another worker has already
// reserved a refund, capture or release. Read the independent decision last.
async function stillApplicable(db:SupabaseClient,entry:Plan,ref:Reference) {
  const meta=entry.metadata
  if(entry.kind==='proof') {
    const digest=meta.proof_sha256
    if(typeof digest!=='string' || !/^[a-f0-9]{64}$/.test(digest))return false
    const path=ref.owner+'/proofs/order-'+ref.id+'-'+digest+'.pdf'
    const file=await db.storage.from(PROOF_BUCKET).download(path)
    if(file.error || !await proofBytes(file.data,digest))return false
  }
  if(!await current(db,entry,ref))return false
  const revision=(meta.pricing_inputs as Metadata|undefined)?.quoteRevision
  if(!revision)return false
  const receipt=await db.from('checkout_attempts').select('decision,decided_at,capture_before')
    .match({id:meta.attempt_id,charge_id:meta.charge_id,owner_id:ref.owner,order_id:ref.id,
      intent_id:ref.intent,amount_cents:recordedCents(ref.amount),quote_revision:revision}).maybeSingle()
  const attempt=receipt.data
  if(receipt.error || !attempt || typeof meta.capture_before!=='string' ||
     Date.parse(attempt.capture_before)!==Date.parse(meta.capture_before))return false
  if(entry.kind==='payment') {
    return attempt.decision==='capture' && typeof attempt.decided_at==='string' &&
      !!ref.approvedAt && Date.parse(attempt.decided_at)<=Date.parse(ref.approvedAt) &&
      beforeProofDeadline(meta.capture_before,Date.parse(attempt.decided_at)) &&
      await verifiedRefundHistory(db,{orderId:ref.id,intentId:ref.intent,refundedCents:0})
  }
  return attempt.decision===null && attempt.decided_at===null && beforeProofDeadline(meta.capture_before)
}

async function change(db:SupabaseClient,prior:Plan,ref:Reference,state:State) {
  const next=plan(prior.metadata,prior.kind,state)
  if(!next || !await current(db,prior,ref))return null
  const paid=prior.kind==='payment'
  const update=db.from('orders').update({metadata:next.metadata})
    .eq('id',ref.id).eq('created_by',ref.owner).eq('stripe_payment_intent_id',ref.intent)
    .eq('status',paid?'processing':'submitted').eq('payment_status',paid?'captured':'authorized')
    .eq('total_cost',ref.amount).eq('amount_authorized',ref.amount).eq('record_count',ref.count)
    .eq('metadata->>notice_revision',prior.metadata.notice_revision)
    .eq('metadata->>capture_before',prior.metadata.capture_before)
    .is('refunded_at',null)
    .eq('metadata->>charge_id',prior.metadata.charge_id)
    .eq('metadata->>attempt_id',prior.metadata.attempt_id)
  if(paid) {
    if (!ref.approvedAt || !ref.capturedAt) return null
    update.eq('proof_approved_by',ref.owner).eq('amount_captured',ref.amount)
      .eq('proof_approved_at',ref.approvedAt).eq('captured_at',ref.capturedAt)
  } else update.is('proof_approved_at',null).is('proof_approved_by',null).is('captured_at',null)
  if(prior.kind!=='confirmation')update.eq('metadata->>proof_sha256',prior.metadata.proof_sha256)
  else update.is('proof_urls',null)
  const {error,data}=await update.select('id').maybeSingle()
  return !error && data?.id===ref.id ? next : null
}

function message(kind:Kind,ref:Reference) {
  const props={orderId:ref.id,shortId:ref.id.split('-')[0].toUpperCase(),total:ref.amount,
    recordCount:ref.count,appUrl:process.env.NEXT_PUBLIC_APP_URL||'http://localhost:3010'}
  if(kind==='confirmation')return orderConfirmationEmail(props)
  if(kind==='proof')return proofReadyEmail(props)
  return paymentCapturedEmail(props)
}

// This is called only by the request that recorded the event. A lost claim
// or result is a staff incident. Never replay the business action to fix mail.
export async function notifyOrder(db:SupabaseClient,pending:Plan,ref:Reference) {
  try {
    if(pending.metadata.order_notices[pending.kind]?.state!=='pending')return
    const address=await recipient(db,ref.owner).catch(()=>null)
    const claim=await change(db,pending,ref,'sending')
    if(!claim)return
    let accepted=false
    try {
      if(address && address===await recipient(db,ref.owner) && await stillApplicable(db,claim,ref)){
        accepted=await trySendEmail(address,message(claim.kind,ref))===true
      }
    } catch {
      // Account and transport failures leave delivery uncertain.
    }
    if(!await change(db,claim,ref,accepted?'accepted':'review')) {
      console.error('Check the original order notice status')
    }
  } catch {
    // Do not turn a saved receipt into a failed proof, order or payment.
    console.error('Order notice needs review')
  }
}
