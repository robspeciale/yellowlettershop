import { strict as assert } from 'node:assert'
import { createHash,randomUUID } from 'node:crypto'
import { freezeProofReference } from '@/lib/fulfillment/proof-reference'
import { buildRedstoneCsv } from '@/lib/fulfillment/redstone-core'
import { sampleArtwork,sampleCard } from '../orders/postcard-sample'

function fixture() {
  const ownerId=randomUUID()
  const orderId=randomUUID()
  const pdf=Buffer.from('fictional PDF bytes')
  const hash=(input:string | Buffer) => createHash('sha256').update(input).digest('hex')
  const recipients=[{ first_name:'Robin', last_name:'Example', address_line_1:'5 TEST ST',
    city:'BOSTON',state:'MA',zip_code:'02108' }]
  const verified={ ownerId,orderId,quoteRevision:hash('approved'),productRevision:'fictional',
    proofSha256:hash(pdf),csvSha256:hash(buildRedstoneCsv(recipients)) }
  const state={
    approval:{ approvedBy:ownerId,quoteRevision:verified.quoteRevision },
    designAndContent:{ design:{ designJson:sampleArtwork() }, contactCard:sampleCard(ownerId,randomUUID()) },
    fulfillmentRecipients:recipients,printColor:'4/4',
    mailingOptions:{ mailPieceFormat:'postcard_4x6', finish:'matte', paperStock:'standard_14pt',
      serviceLevel:'full_service', includePostage:true, postageType:'first_class_forever' },
  }
  const order={ id:orderId, created_by:ownerId,proof_approved_by:ownerId,proof_approved_at:new Date().toISOString(),
    record_count:1,metadata:{ proof_sha256:verified.proofSha256, order_state:state } }
  return { order,state,pdf,verified,render:async () => ({ bytes:pdf }) }
}

describe('Original postcard approval reference',()=>{
  it('retains the exact static artwork, bytes, merge definition, list and approval after edits',async()=>{
    const { order,state,pdf,verified,render }=fixture()
    const saved=await freezeProofReference(order,pdf,verified,render)
    const before=saved.snapshot()
    const copy=saved.snapshot()
    pdf.fill(0)
    copy.pdf.fill(0)
    copy.record.artwork.pages={}
    state.designAndContent.design.designJson.pages.front.length=0
    state.fulfillmentRecipients[0].city='NEW CITY'
    assert.deepEqual(saved.snapshot(),before)
    assert.equal(before.record.approvedAt,order.proof_approved_at)
    assert.equal(before.record.customerId,verified.ownerId)
    assert.equal(before.record.listRevision,verified.csvSha256)
    assert.ok(before.record.merge.fields.includes('zip'))
    assert.match(saved.referenceSha256,/^[a-f0-9]{64}$/)
  })

  it('refuses another customer, changed list, replaced file, mismatched markup and missing consent',async()=>{
    const { order,state,pdf,verified,render }=fixture()
    for (const field of ['orderId','ownerId','productRevision','quoteRevision','proofSha256','csvSha256']) {
      await assert.rejects(freezeProofReference(order,pdf,{ ...verified,[field]:'' },render))
    }
    await assert.rejects(freezeProofReference(order,pdf,verified,async()=>({bytes:Buffer.from('different')})),/Artwork/)
    await assert.rejects(freezeProofReference({ ...order,proof_approved_at:null },pdf,verified,render))
    await assert.rejects(freezeProofReference({ ...order,proof_approved_by:randomUUID() },pdf,verified,render))
    state.fulfillmentRecipients[0].zip_code='02109'
    await assert.rejects(freezeProofReference(order,pdf,verified,render),/mailing list/)
  })
})
