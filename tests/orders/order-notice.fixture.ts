// Child process. Keep identity, databases, files and all sends fictional.
import {strict as assert} from 'node:assert'
import {randomUUID,createHash} from 'node:crypto'
import type {MailingOrder} from '@/lib/orders/current-mailing'
import {register} from 'tsconfig-paths'
import type {SupabaseClient} from '@supabase/supabase-js'
import {bytes,digest,email,fixture,id,intent,now,owner,path,type Row} from './order-notice-faults'

function stub(name:string,exports:unknown) {
  const filename=require.resolve(name)
  require.cache[filename]={id:filename,filename,loaded:true,exports} as NodeModule
}
const mode=process.argv[2]
async function run() {
  let requests=0
  global.fetch=async()=>{requests++;throw Error('No network')}
  register({baseUrl:process.cwd(),paths:{'@/*':['./*'],'server-only':['node_modules/next/dist/compiled/server-only/empty.js']}})
  process.env.NEXT_PUBLIC_APP_URL='https://yls.example.test'
  const errors:unknown[][]=[]
  const error=console.error
  console.error=(...args)=>{errors.push(args)}
  let f=fixture()
  const db=()=>f.db as unknown as SupabaseClient
  const realEmail=await import('@/lib/email')
  stub('@/lib/email',{trySendEmail:(...args:Parameters<typeof f.send>)=>f.send(...args)})
  stub('@/utils/supabase/service',{createClient:()=>db()})
  stub('@/lib/orders/render-proof',{renderOrderStatePdf:async()=>({bytes,formatId:'postcard_4x6'})})
  const actual=await import('@/lib/orders/current-mailing')
  stub('@/lib/orders/current-mailing',{...actual,readyForProof:async (_db:unknown,row:Row)=>
    actual.sameMailing(f.row as unknown as MailingOrder,row as unknown as MailingOrder)?{snapshot:{},product:{format:'postcard_4x6'}}:null})
  const {generateProofForOrder}=await import('@/lib/orders/generate-proof')
  const generate=()=>generateProofForOrder(id,owner)
  const published=async()=>{
    const result=await generate()
    assert.equal(result.ok,true,JSON.stringify(f.log))
    assert.equal(result.proofUrl,'/api/orders/'+id+'/proof?revision='+digest)
    assert.deepEqual(f.row.proof_urls,[path])
    assert.equal(f.row.metadata.proof_sha256,digest)
    assert.equal(f.row.metadata.extra,'preserve')
    assert.equal(f.log.published,1)
    assert.ok(f.log.downloads>=1)
  }
  const failed=async()=>{
    assert.equal((await generate()).ok,false)
    assert.ok(!f.row.proof_urls)
    assert.equal(f.log.sends+f.log.published,0)
  }
  function lost():never{ throw Error('fictional private failure '+email) }
  const pdf=()=>new Blob([new Uint8Array(bytes)],{type:'application/pdf'})
  try {
    if(mode==='storage'){
      const {proofBytes}=await import('@/lib/orders/proof-file')
      const invalid='not a PDF'
      assert.equal(await proofBytes(new Blob([invalid],{type:'application/pdf'}),
        createHash('sha256').update(invalid).digest('hex')),null)
      assert.deepEqual(Buffer.from((await proofBytes(new Blob([new Uint8Array(bytes)],
        {type:'APPLICATION/PDF; charset=binary'}),digest))!),bytes)
      f=fixture()
      f.hooks.read=lost
      await failed()
      for(const stored of [
        undefined,new Blob([],{type:'application/pdf'}),new Blob(['different'],{type:'application/pdf'}),
        new Blob([new Uint8Array(bytes)],{type:'text/plain'}),
      ]){
        f=fixture()
        f.hooks.upload=()=>{if(stored)f.stored.set(path,stored);else f.stored.delete(path)}
        await failed()
      }
      for(const replacement of [pdf(),new Blob(['different'],{type:'application/pdf'})]){
        f=fixture()
        f.stored.set(path,replacement)
        if(replacement.size===bytes.length)await published()
        else await failed()
        assert.equal(f.stored.get(path),replacement)
      }
      f=fixture()
      f.hooks.download=()=>{f.row.record_count=11}
      await failed()
      f=fixture()
      f.hooks.upload=lost
      await published()
      assert.equal(f.log.uploads,1)
      assert.equal(f.log.sends,1)
      f=fixture()
      f.hooks.saved=patch=>{if(patch.proof_urls)lost()}
      await published()
      assert.ok(f.log.sends<=1)
      const sends=f.log.sends
      await generate()
      assert.equal(f.log.sends,sends)
      assert.equal(f.log.published,1)
      f=fixture()
      f.hooks.saved=patch=>{
        if(patch.proof_urls){f.row.metadata.proof_sha256='f'.repeat(64);lost()}
      }
      assert.equal((await generate()).ok,false)
      assert.equal(f.log.sends,0)
      f=fixture()
      for(const mutate of [
        ()=>{f.row.record_count=13},
        ()=>{f.row.total_cost=12.51},
        ()=>{f.row.metadata={...f.row.metadata,proof_sha256:'9'.repeat(64)}},
        ()=>{f.row.metadata={...f.row.metadata,notice_revision:randomUUID(),extra:'changed'}},
      ]){
        f=fixture()
        f.hooks.before=patch=>{if(patch.proof_urls)mutate()}
        await failed()
        assert.ok(f.row.metadata.extra==='changed'||!f.row.metadata.notice_revision)
      }
      f=fixture()
      const attempts=await Promise.all([generate(),generate()])
      assert.ok(attempts.some(result=>result.ok))
      assert.equal(f.log.published,1)
      assert.equal(f.log.sends,1)
    } else if(mode==='delivery'){
      for(const change of ['lookup','reject','lost','interrupted','acknowledgment','success']){
        f=fixture()
        if(change==='lookup')f.hooks.lookup=lost
        if(change==='reject')f.hooks.send=()=>false
        if(change==='lost')f.hooks.send=lost
        f.hooks.saved=()=>{
          if((change==='interrupted'&&f.state('proof')==='sending')||
            (change==='acknowledgment'&&f.state('proof')==='accepted'))lost()
        }
        await published()
        assert.equal(f.log.sends,['lookup','interrupted'].includes(change)?0:1)
        if(['success','acknowledgment'].includes(change))assert.equal(f.state('proof'),'accepted')
        else assert.ok(['review','sending'].includes(f.state('proof')??''))
        const count={...f.log}
        await generate()
        assert.deepEqual(f.log,count)
      }
      const {stageNotice,notifyOrder,canStageNotice}=await import('@/lib/orders/order-notice')
      for(const bad of [null,[],42,true,{notice_revision:randomUUID()},
        {order_notices:{version:1}},
        {notice_revision:randomUUID(),order_notices:{version:1,confirmation:{state:'accepted',at:'2020-01-01T00:00:00Z'}}},
        {notice_revision:'00000000-0000-0000-0000-000000000000',order_notices:{version:1}},
      ])assert.equal(canStageNotice(bad as Row,'proof'),false)
      for(const fault of ['reserved','late','changed approval','changed capture']){
        f=fixture()
        const approvedAt=new Date(Date.now()-2000).toISOString(),capturedAt=now()
        Object.assign(f.row,{status:'processing',payment_status:'captured',amount_captured:12.5,
          captured_at:capturedAt,proof_approved_by:owner,proof_approved_at:approvedAt,proof_urls:[path]})
        Object.assign(f.attempt,{decision:'capture',decided_at:approvedAt})
        f.row.metadata.proof_sha256=digest
        const plan=stageNotice(f.row.metadata,'payment')
        assert.ok(plan)
        Object.assign(f.row.metadata,structuredClone(plan.metadata))
        f.hooks.lookup=n=>{
          if(n!==2)return
          const afterApproval=new Date(Date.parse(approvedAt)+500).toISOString()
          if(fault==='reserved')f.refunds.push({id:randomUUID(),status:'reserved',order_id:id,
            intent_id:intent,actor_id:randomUUID(),amount_cents:100,provider_id:null})
          if(fault==='late')f.attempt.decided_at=afterApproval
          if(fault==='changed approval')f.row.proof_approved_at=afterApproval
          if(fault==='changed capture')f.row.captured_at=afterApproval
        }
        const ref={id,owner,intent,amount:12.5,count:10,approvedAt,capturedAt}
        await notifyOrder(db(),plan,ref)
        assert.equal(f.log.sends,0,fault)
        assert.equal(f.row.amount_captured,12.5)
        assert.ok(['sending','review'].includes(f.state('payment')??''))
        await notifyOrder(db(),plan,ref)
        assert.equal(f.log.sends,0)
      }
      for(const stage of ['confirmation','payment'] as const){
        f=fixture()
        const approvedAt=now(),capturedAt=now()
        if(stage==='payment'){
          Object.assign(f.row,{status:'processing',payment_status:'captured',amount_captured:12.5,
            captured_at:capturedAt,proof_approved_by:owner,proof_approved_at:approvedAt,proof_urls:[path]})
          Object.assign(f.attempt,{decision:'capture',decided_at:approvedAt})
          f.row.metadata.proof_sha256=digest
        }
        const plan=stageNotice(f.row.metadata,stage)
        assert.ok(plan)
        Object.assign(f.row.metadata,structuredClone(plan.metadata))
        const check=()=>notifyOrder(db(),plan,{id,owner,intent,amount:12.5,count:10,
          ...(stage==='payment'?{approvedAt,capturedAt}:{})})
        await Promise.all([check(),check()])
        await check()
        assert.equal(f.log.sends,1)
        assert.equal(f.state(stage),'accepted')
        assert.equal(f.row.metadata.extra,'preserve')
        assert.equal(f.row.amount_captured,stage==='confirmation'?0:12.5)
      }
    } else if(mode==='privacy'){
      for(const patch of [{id:randomUUID()},{email:''},{email:'invalid'},{email_confirmed_at:null}]){
        f=fixture()
        Object.assign(f.user,patch)
        await published()
        assert.equal(f.log.sends,0)
        assert.equal(f.state('proof'),'review')
      }
      f=fixture()
      f.hooks.lookup=n=>{if(n===2)f.user.email='other@example.test'}
      await published()
      assert.equal(f.log.sends,0)
      assert.equal(f.state('proof'),'review')
      for(const interrupt of [
        ()=>{f.attempt.decision='release';f.attempt.decided_at=now()},
        ()=>{f.attempt.decided_at=now()},()=>{f.attempt.capture_before=now()},
      ]){
        f=fixture()
        f.hooks.lookup=n=>{if(n===2)interrupt()}
        await published()
        assert.equal(f.log.sends,0)
        assert.equal(f.state('proof'),'review')
      }
      // Publication can succeed even when the file becomes unreadable during notification.
      const {NextRequest}=await import('next/server')
      stub('@/lib/auth/middleware',{withAuth:(handle:(req:unknown,a:Row)=>unknown)=>
        (req:unknown)=>handle(req,{userId:owner})})
      const route=await import('@/app/api/orders/[orderId]/proof/route')
      const url='http://localhost:3010/api/orders/'+id+'/proof'
      for(const lost of [false,true]){
        f=fixture()
        f.hooks.lookup=n=>{if(n===2)f.stored.set(path,new Blob(['changed'],{type:'application/pdf'}))}
        if(lost){
          const outcome=await generate()
          assert.ok(!outcome.ok && !outcome.proofUrl)
        }else{
          const reply=await route.POST(new NextRequest(url,{method:'POST'}),{})
          assert.equal(reply.status,409)
          assert.ok(!(await reply.json()).ready)
          assert.equal((await route.GET(new NextRequest(url+'?revision='+digest),{})).status,503)
        }
        assert.deepEqual(f.row.proof_urls,[path])
        assert.equal(f.log.sends,0)
        assert.equal(f.state('proof'),'review')
      }
      for(const change of [
        ()=>{f.row.created_by=randomUUID()},()=>{f.row.record_count=12},
        ()=>{f.row.metadata.charge_id='different'},()=>{f.row.metadata.proof_sha256='e'.repeat(64)},
        ()=>{f.row.metadata.notice_revision=randomUUID()},
        ()=>{f.row.proof_approved_at=now()},()=>{f.row.amount_refunded=1},()=>{f.row.proof_urls=[path,path]},
      ]){
        f=fixture()
        f.hooks.saved=()=>{if(f.state('proof')==='sending')change()}
        await generate()
        assert.equal(f.log.sends,0)
      }
      for(const field of ['record_count','notice_revision','capture_before']){
        f=fixture()
        f.hooks.before=patch=>{
          if(patch.proof_urls)return
          if(field==='record_count')f.row.record_count=5
          else f.row.metadata={...f.row.metadata,[field]:field==='capture_before'?now():randomUUID(),extra:'newer'}
        }
        await generate()
        assert.equal(f.log.sends,0)
        assert.equal(f.log.writes,1)
        if(field!=='record_count')assert.equal(f.row.metadata.extra,'newer')
      }
      const msg={text:'fictional message',html:'<p>fictional message</p>',subject:'private subject'}
      delete process.env.RESEND_API_KEY
      delete process.env.MAILGUN_API_KEY
      assert.equal(await realEmail.trySendEmail(email,msg),false)
      assert.equal(await realEmail.trySendEmail(null,msg),false)
      // A failed transport may echo the private recipient or the entire message.
      let simulated=0
      global.fetch=async()=>{
        simulated++
        return new Response('fictional private failure '+email,{status:400})
      }
      process.env.RESEND_API_KEY='fictional'
      assert.equal(await realEmail.trySendEmail(email,msg),false)
      delete process.env.RESEND_API_KEY
      process.env.MAILGUN_DOMAIN='example.test'
      process.env.MAILGUN_API_KEY='fictional'
      assert.equal(await realEmail.trySendEmail(email,msg),false)
      assert.equal(simulated,2)
      const originalTimeout=AbortSignal.timeout
      const waits:number[]=[]
      const stalled:AbortSignal[]=[]
      try {
        AbortSignal.timeout=(wait:number)=>{
          waits.push(wait)
          const stop=new AbortController()
          queueMicrotask(()=>stop.abort())
          return stop.signal
        }
        global.fetch=async(_url,init)=>{
          const signal=init?.signal
          if(!signal)throw Error('Unbounded wait')
          stalled.push(signal)
          return new Promise<Response>((_resolve,reject)=>{
            signal.addEventListener('abort',()=>reject(Error('Lost acceptance')),{once:true})
          })
        }
        assert.equal(await realEmail.trySendEmail(email,msg),false)
        process.env.RESEND_API_KEY='fictional'
        assert.equal(await realEmail.trySendEmail(email,msg),false)
      } finally { AbortSignal.timeout=originalTimeout }
      assert.deepEqual(waits,[5000,5000])
      assert.equal(stalled.length,2)
      assert.ok(stalled.every(s=>s.aborted))
    } else assert.fail('Unknown mode')
    assert.equal(requests,0)
    assert.doesNotMatch(errors.flat().join(' '),/example\.test|private subject|fictional private|\/proofs\//)
    assert.ok(!JSON.stringify(f.row.metadata).includes(email))
    console.log('Verified '+mode+' without network access')
  } finally {console.error=error}
}
run().catch(e=>{console.error(e);process.exitCode=1})
