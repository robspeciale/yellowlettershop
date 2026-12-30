import { createHash } from 'node:crypto'
import { z } from 'zod'
import { approvedPostcardColor } from '@/lib/orders/postcard-print'
import { buildRedstoneCsv } from './redstone-core'
import { recipientCellsSupported } from './dispatch-core'

const hash = (data:Uint8Array | string) => createHash('sha256').update(data).digest('hex')
const digest = z.string().regex(/^[a-f0-9]{64}$/)
const id = z.string().uuid()
const orderSchema = z.object({
  id, created_by:id, proof_approved_by:id, proof_approved_at:z.string().datetime({ offset:true }),
  record_count:z.number().int().positive(),
  metadata:z.object({
    proof_sha256:digest,
    order_state:z.object({
      approval:z.object({ approvedBy:id, quoteRevision:digest }),
      designAndContent:z.object({ design:z.object({ designJson:z.record(z.unknown()) }),
        contactCard:z.object({ contactCardData:z.object({ userId:id }).passthrough() }).passthrough() }),
      fulfillmentRecipients:z.array(z.record(z.unknown())).min(1),
      printColor:z.enum(['4/1','4/4']),
      mailingOptions:z.object({
        mailPieceFormat:z.literal('postcard_4x6'), finish:z.literal('matte'), paperStock:z.string().min(1),
        serviceLevel:z.literal('full_service'), includePostage:z.literal(true), postageType:z.string().min(1),
      }),
    }),
  }),
})

// Stage 1 only. Use a separately reverified quote and exact stored proof. No mutable
// editor state, current list or later supplier revision may replace these inputs.
export async function freezeProofReference(input:unknown, pdf:Uint8Array, verified:{
  ownerId:string; orderId:string; quoteRevision:string; productRevision:string; csvSha256:string; proofSha256:string
}, render:(state:Record<string,unknown>)=>Promise<{bytes:Uint8Array}>) {
  const order = orderSchema.parse(structuredClone(input))
  const state = order.metadata.order_state
  const { contactCard,design } = state.designAndContent
  if (order.id !== verified.orderId || order.created_by !== verified.ownerId ||
      order.proof_approved_by !== order.created_by || state.approval.approvedBy !== order.created_by ||
      contactCard.contactCardData.userId !== order.created_by || !verified.productRevision.trim() ||
      state.approval.quoteRevision !== verified.quoteRevision || order.metadata.proof_sha256 !== verified.proofSha256 ||
      !pdf.length || hash(pdf) !== verified.proofSha256 || state.fulfillmentRecipients.length !== order.record_count ||
      !recipientCellsSupported(state.fulfillmentRecipients)) throw Error('Unverified customer approval')
  const csv = buildRedstoneCsv(state.fulfillmentRecipients)
  if (hash(csv) !== verified.csvSha256) throw Error('Unverified mailing list')
  const printColor = approvedPostcardColor(state)
  const original = Uint8Array.from(pdf)
  const record = structuredClone({
    orderId:order.id, customerId:order.created_by, approvedAt:order.proof_approved_at,
    originalSha256:verified.proofSha256, approvalRevision:verified.quoteRevision,
    productRevision:verified.productRevision, artwork:design.designJson,
    sender:contactCard.contactCardData.address, printColor, options:state.mailingOptions,
    stock:'100# dull cover', trimIn:[4,6], artworkIn:[4.25,6.25], sheetIn:[5,7],
    bleedIn:0.125, safeIn:0.25, orientation:'landscape', cropMarks:true,
    personalization:'static', merge:{ provider:'Redstone', fields:csv.split('\n',1)[0].split(',') },
    recordCount:order.record_count, listRevision:verified.csvSha256,
  })
  const referenceSha256 = hash(JSON.stringify(record))
  const rebuilt = await render(structuredClone(state))
  if (hash(rebuilt.bytes) !== record.originalSha256) throw Error('Artwork differs from the original customer proof')
  return Object.freeze({
    referenceSha256,
    snapshot:() => ({ record:structuredClone(record), pdf:original.slice(), csv }),
  })
}
