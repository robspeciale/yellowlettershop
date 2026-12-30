import { createPublicKey, generateKeyPairSync, randomUUID } from 'node:crypto'
import { createInterface } from 'node:readline'
import { basename } from 'node:path'
import { tmpdir } from 'node:os'
import { z } from 'zod'
import { approvedSelection, transferSnapshot, type MailingSnapshot } from '@/lib/orders/mailing-validation'
import { createPafLedger, fictionalYlsJob } from '@/lib/orders/paf-simulation'
import { readPafLedger } from '@/lib/orders/paf-ledger'
import { estimateValidationCents } from '@/lib/orders/pilot-validation'
import { LocalTransferReceiver, progressStep } from '@/lib/orders/transfer-receiver'
import { coldAuthority, publicPem, recoveryProof } from '@/lib/orders/transfer-disaster'
import { recoveryEnvironment } from '@/lib/orders/transfer-approval'
import { expectedTransfer, requireTransfer } from '@/lib/orders/transfer-wire'

const instant = z.number().int().safe().positive().max(8_640_000_000_000_000).optional()
const init = z.object({
  op:z.literal('init'), context:expectedTransfer, now:instant, cold:z.enum(['create','resume','recover']).optional(),
  publicKey:publicPem, recovery:recoveryProof.optional(),
}).strict().refine(frame=>(frame.cold==='recover')===(frame.recovery!==undefined))
const command = z.discriminatedUnion('op',[
  z.object({op:z.literal('exchange'),request:z.unknown(),now:instant}).strict(),
  z.object({op:z.literal('advance'),step:progressStep,statement:z.unknown(),partial:z.boolean().optional(),now:instant}).strict(),
  z.object({op:z.literal('restart'),now:instant}).strict(),
  z.object({op:z.literal('close'),now:instant}).strict(),
])

// Test authority only. No paths, secrets, costs or addresses from stdin.
// Synthetic recipient details stay here. Only the opaque mapping crosses.
function run(input:unknown) {
  const {context,publicKey,cold,now,recovery} = init.parse(input)
  requireTransfer(cold || (!recoveryEnvironment() && !/^yls-dr-[a-zA-Z0-9]{6}$/.test(basename(tmpdir()))))
  const {link,team,owner,draft,revision,mailAt,selection,fresh} = context
  const publicPart = createPublicKey(publicKey)
  const authority = cold && coldAuthority(cold,context,publicPart,recovery)
  const pair = authority ?? generateKeyPairSync('ed25519')
  const rows = selection.map(({ref,revision},i)=>({
    ref,revision,address_line_1:String(100+i)+' Example Street',address_line_2:'',
    city:'Example',state:'NY',zip:fresh.includes(ref)?'10001':'10001-1234',excluded:false,
  }))
  const job = {
    ...fictionalYlsJob(owner,team),draft,revision,listRevision:revision,service:'cass' as const,
    rows:rows.length,costCents:estimateValidationCents(fresh.length) ?? 1,
  }
  const current:MailingSnapshot = {
    job,link,linkActive:true,rows,linked:rows.map(row=>({...row})),historyComplete:true,
    originals:[],mailAt,providerRights:true,approvedFresh:fresh,
  }
  job.selection = approvedSelection(current)
  const ledger = authority?.ledger ?? createPafLedger()
  const guid = authority?.guid ?? randomUUID()
  let clock = now
  const open = ()=>new LocalTransferReceiver({
    publicKey:publicPart,signingKey:pair.privateKey,ledger,current:()=>current,now:()=>clock ?? Date.now(),context,
    delayed:authority?.delayed,
  })
  let service = open()
  let id = authority?.inspect()
  let prepared:ReturnType<typeof service.prepare>|undefined

  function report(ok:boolean, response?:unknown) {
    authority?.inspect()
    const {reservations,processingClaims,downloadClaims,settlements} =
      readPafLedger(ledger,[team,job.supplier,owner]).billing.summary()
    // A late receipt is still readable. It cannot issue a new job challenge.
    prepared = !authority?.delayed && id && transferSnapshot(current,clock ?? Date.now(),false) ? service.prepare(id) : undefined
    return {ok,challenge:prepared?.challenge ?? randomUUID(),response,
      counts:{reservations,processingClaims,downloadClaims,settlements}}
  }

  function answer(raw:unknown) {
    authority?.inspect()
    try {
      const input = command.parse(raw)
      if (authority?.delayed && input.op!=='exchange' && input.op!=='close') return report(false)
      clock = input.now
      if (input.op==='exchange') {
        const result = service.exchange(input.request)
        if (!authority?.delayed) authority?.retain(result.payload.transfer)
        id = result.payload.transfer
        return report(true,result)
      }
      if (input.op==='restart') {
        // Drop the receiver and all outstanding challenges. Only the
        // original test keys, mapping, and journal survive the restart.
        service = open()
        return report(true)
      }
      if (input.op==='advance') {
        if (input.partial && input.step!=='save') return report(false)
        const saved = input.partial ? fresh.slice(1) : fresh
        return report(!!prepared?.advance(input.step,input.statement,guid,saved))
      }
      return report(true)
    } catch {
      return report(false)
    }
  }
  const first = authority ? report(true) : {ok:true,challenge:randomUUID()}
  return {answer,first:{...first,publicKey:pair.publicKey.export({format:'pem',type:'spki'})}}
}

async function main() {
  const lines = createInterface({input:process.stdin,crlfDelay:Infinity})
  let session:ReturnType<typeof run>|undefined
  for await (const line of lines) {
    let result:unknown = {ok:false}
    let close = false
    try {
      if (process.env.NODE_ENV==='test' && line.length<=1024*1024) {
        const input:unknown = JSON.parse(line)
        if (session) {
          result = session.answer(input)
          close = command.safeParse(input).data?.op==='close'
        } else {
          close = !!input && typeof input==='object' && 'cold' in input
          session = run(input)
          close = false
          result = session.first
        }
      }
    } catch {
      // Do not echo a malformed frame or disclose local journal paths.
      result = {ok:false}
    }
    process.stdout.write(JSON.stringify(result)+'\n')
    if (close) break
  }
}

void main().catch(()=>{process.exitCode=1})
