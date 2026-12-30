import { strict as assert } from 'node:assert'
import { createHash, randomUUID } from 'node:crypto'
import { sampleYellowLetter } from '../orders/yellow-letter-sample'
import { sampleArtwork, sampleCard } from '../orders/postcard-sample'
import { buildRedstoneCsv } from '@/lib/fulfillment/redstone-core'
import { evaluateOwnedFinishedJob } from '@/lib/orders/validation-job'
import { pinPersonalizedMailing, type MailingSource } from '@/lib/fulfillment/personalized-mailing'

export const sha = (value:string) => createHash('sha256').update(value).digest('hex')
type Product = 'letter' | 'postcard'
export function fictionalSource(kind:Product) {
  const ownerId = randomUUID()
  const card = sampleCard(ownerId,randomUUID())
  const doc = kind==='letter' ? sampleYellowLetter().designAndContent.design.designJson : sampleArtwork()
  if (kind==='letter') {
    doc.pages.back.push({type:'text',id:'recipient',name:'Recipient',content:'For {{full_name}}',
      x:90,y:250,width:480,height:38,fontSize:18,fontWeight:'normal',zIndex:3})
  } else {
    const greeting = doc.pages.front[2], note = doc.pages.back[0]
    assert.ok(greeting.type==='text' && note.type==='text')
    greeting.content = 'Hello {{full_name}}'
    note.content = 'Your ZIP is {{zip_code}}'
  }

  // Two separate units share a ZIP+4. A different street has a repeated name.
  // The excluded fourth source row must not produce a piece.
  const source = [
    ['Avery','Example','12 TEST ST','UNIT 1','0005','Example Club'],
    ['Casey','Sample','12 TEST ST','UNIT 2','0005',''],
    ['Avery','Example','34 MOCK RD','','0006',''],
    ['Skip','Excluded','56 OMIT LN','','0007',''],
  ].map(([first_name,last_name,address_line_1,address_line_2,zip_plus_4,company],index)=>({
    id:randomUUID(), first_name,last_name,company, address_line_1,address_line_2,city:'BOSTON',state:'MA',zip:'02108',
    is_deliverable:index!==3,was_standardized:true,validation_errors:null,
    email:'private-'+index+'@example.invalid',phone:'202-555-010'+index,
    standardized_address:{address_line_1,address_line_2,city:'BOSTON',state:'MA',zip:'02108',zip_plus_4},
  }))
  const job = {
    id:randomUUID(),user_id:ownerId,status:'completed',total_records:4,deliverable_count:3,
    column_mapping:{validationMode:'fictional'},validated_records:source,
    records_data:source.map(row=>({
      id:row.id, first_name:row.first_name,last_name:row.last_name,company:row.company,
      address_line_1:row.address_line_1,address_line_2:row.address_line_2,city:row.city,
      state:row.state,zip:row.zip,email:row.email,phone:row.phone,
    })),
  }
  const ready = evaluateOwnedFinishedJob(job,ownerId)
  assert.ok(ready.ok)
  const rows = ready.recipients
  const identity = {
    mode:'fictional' as const,tenantId:randomUUID(),ownerId,orderId:randomUUID(),jobId:job.id,
    quoteRevision:sha('fictional-quote'),listRevision:sha(buildRedstoneCsv(rows)),productRevision:kind+'-fixture-1',
    recordCount:3,
  }
  return {identity,job,artwork:{design:{designJson:doc},contactCard:card},fulfillmentRecipients:rows} satisfies MailingSource
}

export async function fictionalRun(kind:Product) {
  const source = fictionalSource(kind)
  const mailing = await pinPersonalizedMailing(source)
  assert.equal(mailing.status,'ready')
  const output = await mailing.render()
  const rows = source.fulfillmentRecipients
  return {source,mailing,output,rows}
}
