// Private substitutes for one order. Exercise real conditional updates, never a service URL.
import {strict as assert} from 'node:assert'
import {randomUUID,createHash} from 'node:crypto'

export type Row=Record<string,unknown>
type Stamp={state:string;at:string}
type Metadata=Row & {order_notices?:Record<string,Stamp>;proof_sha256?:string}
type Order=Row & {metadata:Metadata;proof_urls?:string[]}
export const bytes=Buffer.from('%PDF-1.4\nFictional proof\n%%EOF')
export const digest=createHash('sha256').update(bytes).digest('hex')
export const owner=randomUUID(),id=randomUUID(),intent='pi_fictional'
export const path=owner+'/proofs/order-'+id+'-'+digest+'.pdf'
export const email='fictional@example.test'
export const now=()=>new Date().toISOString()

export function fixture() {
  const row:Order={
    id,created_by:owner,status:'submitted',payment_status:'authorized',amount_authorized:12.5,
    total_cost:12.5,record_count:10,stripe_payment_intent_id:intent,amount_captured:0,amount_refunded:0,
    proof_approved_at:null,proof_approved_by:null,
    metadata:{attempt_id:randomUUID(),charge_id:'ch_fictional',checkout_review:{pdfHash:digest},
      pricing_inputs:{quoteRevision:'a'.repeat(64)},
      capture_before:new Date(Date.now()+86400_000).toISOString(),extra:'preserve'},
  }
  const attempt:Row={order_id:id,owner_id:owner,id:row.metadata.attempt_id,charge_id:'ch_fictional',
    intent_id:intent,quote_revision:'a'.repeat(64),amount_cents:1250,decision:null,decided_at:null,
    capture_before:row.metadata.capture_before}
  const refunds:Row[]=[]
  const stored=new Map<string,Blob>()
  const log={uploads:0,downloads:0,writes:0,lookups:0,sends:0,published:0}
  const hooks={
    read:undefined as undefined|(()=>void),
    upload:undefined as undefined|(()=>void),
    download:undefined as undefined|(()=>void),
    lookup:undefined as undefined|((n:number)=>void),
    saved:undefined as undefined|((patch:Row)=>void),
    before:undefined as undefined|((patch:Row)=>void),
    send:undefined as undefined|(()=>boolean),
  }
  const user:Row={id:owner,email,email_confirmed_at:now()}
  const db={
    auth:{admin:{getUserById:async(uid:string)=>{
      assert.equal(uid,owner)
      hooks.lookup?.(++log.lookups)
      return {data:{user:structuredClone(user)}}
    }}},
    storage:{from:(bucket:string)=>{
      assert.equal(bucket,'design-previews')
      return {
        upload:async(key:string,contents:Buffer,opts:Row)=>{
          assert.equal(opts.upsert,false)
          assert.equal(opts.contentType,'application/pdf')
          assert.equal(key,path)
          log.uploads++
          if(stored.has(key))return {error:{statusCode:'409'}}
          stored.set(key,new Blob([new Uint8Array(contents)],{type:'application/pdf'}))
          hooks.upload?.()
          return {error:null}
        },
        download:async(key:string)=>{
          assert.equal(key,path)
          log.downloads++
          hooks.download?.()
          return {data:stored.get(key),error:null}
        },
      }
    }},
    from(table:string){
      if(table==='checkout_attempts')return {
        select(){return this},
        match(keys:Row){for(const [key,value] of Object.entries(keys))assert.equal(value,attempt[key]);return this},
        maybeSingle(){return {data:structuredClone(attempt)}},
      }
      if(table==='refund_operations')return {
        select(){return this},
        eq(k:string,v:string){assert.equal(k,'order_id');assert.equal(v,id);return {data:refunds,count:refunds.length}},
      }
      assert.equal(table,'orders')
      const filters:Row={}
      let patch:Row|undefined
      const read=async()=>{
        assert.equal(filters.id,id)
        assert.equal(filters.created_by,owner)
        if(patch)hooks.before?.(patch)
        else hooks.read?.()
        if(!Object.entries(filters).every(([key,value])=>{
          const [col,sub]=key.split('->>')
          return ((sub?(row[col] as Row)?.[sub]:row[col])??null)===value
        }))return {data:null,error:null}
        if(patch){
          assert.ok(Object.hasOwn(filters,'metadata->>notice_revision'))
          assert.equal(filters.stripe_payment_intent_id,intent)
          assert.equal(filters['metadata->>attempt_id'],row.metadata.attempt_id)
          assert.equal(filters['metadata->>charge_id'],row.metadata.charge_id)
          log.writes++
          if(patch.proof_urls)log.published++
          Object.assign(row,structuredClone(patch))
          hooks.saved?.(patch)
        }
        return {data:structuredClone(row),error:null}
      }
      return {
        update(next:Row){patch=next;return this},
        select(){return this},
        eq(k:string,v:unknown){filters[k]=v;return this},
        is(k:string,v:null){filters[k]=v;return this},
        match(fields:Row){Object.assign(filters,fields);return this},
        single:read,maybeSingle:read,
      }
    },
  }
  const send=(to:string,content:{text:string})=>{
    ++log.sends
    assert.equal(to,email)
    assert.ok(content.text.includes(id))
    assert.ok(!content.text.includes(path))
    return hooks.send?.()??true
  }
  const state=(stage:string)=>row.metadata.order_notices?.[stage]?.state
  return {db,row,user,log,hooks,stored,send,state,attempt,refunds}
}
