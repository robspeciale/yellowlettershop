import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { describe, it } from 'mocha'
import { PDFDocument, rgb } from 'pdf-lib'
import { register } from 'tsconfig-paths'
import type { MailingOutput } from '@/lib/fulfillment/personalized-mailing'

// Keep the server module mapping and the network denial inside this isolated child.
if (require.main === module) {
  void exercise().catch(error => { console.error(error); process.exitCode=1 })
} else {
  describe('P0.5 · Complete personalized piece sets', () => {
    it('verifies every artwork and mailing address, holds the whole set on any discrepancy', function () {
      this.timeout(90000)
      const report = execFileSync(process.execPath,['-r','./tests/setup/register.js',__filename],
        {stdio:'pipe',encoding:'utf8',timeout:80000,windowsHide:true})
      assert.match(report,/All 6 fictional pieces matched/)
      assert.match(report,/No release or external requests/)
    })
  })
}

async function exercise() {
  let external=0
  global.fetch=async()=>{external++;throw Error('Offline only')}
  register({baseUrl:process.cwd(),paths:{'@/*':['./*'],'server-only':['node_modules/next/dist/compiled/server-only/empty.js']}})
  const {fictionalRun,fictionalSource,sha} = await import('./personalized-fixture')
  const {pinPersonalizedMailing} = await import('@/lib/fulfillment/personalized-mailing')
  const {approvedProducts} = await import('@/lib/orders/production-check')
  const {proofPreparationVerified} = await import('@/lib/fulfillment/proof-preparation')
  const {canDispatch} = await import('@/lib/fulfillment/dispatch-core')
  assert.equal(approvedProducts.length,0)
  assert.equal(proofPreparationVerified(),false)
  let pieces=0, failures=0
  for (const kind of ['letter','postcard'] as const) {
    const {source,mailing,output,rows} = await fictionalRun(kind)
    const result = mailing.verify(source,output)
    assert.equal(result.status,'matched')
    assert.equal(result.count,3)
    pieces+=result.count
    assert.equal(result.release,false)
    assert.equal(canDispatch({id:source.identity.orderId,status:'processing',payment_status:'captured',
      record_count:3,metadata:{order_state:{designAndContent:source.artwork}}}).ok,false)
    assert.equal(new Set(output.pieces.map(p=>p.ref)).size,3)
    assert.equal(output.csv.split('\n').length,5)
    assert.match(output.csv,/UNIT 2,BOSTON,MA,02108-0005/)
    assert.doesNotMatch(output.csv,/OMIT|Excluded|@|202-555|Record_ID/)
    for (const row of rows) assert.ok(!output.csv.includes(String(row.id)))
    assert.doesNotMatch(JSON.stringify(result),/Avery|TEST ST|02108|@|202-555/)
    const retry = await pinPersonalizedMailing(structuredClone(source))
    assert.equal(retry.status,'ready')
    const repeated = await retry.render()
    assert.deepEqual(repeated,output)
    repeated.pieces.reverse()
    assert.deepEqual(retry.verify(source,repeated),result,'Arrival order is immaterial')
    assert.deepEqual(mailing.verify(source,output),result)

    function denied(bad:unknown,reason?:string) {
      const check = mailing.verify(source,bad)
      assert.equal(check.status,'held')
      assert.equal(check.release,false)
      if (reason) assert.equal(check.reason,reason)
      assert.doesNotMatch(JSON.stringify(check),/Avery|TEST ST|02108|@|202-555/)
      failures++
    }
    const corrupt = (edit:(copy:MailingOutput)=>void, reason?:string) => {
      const bad = structuredClone(output)
      edit(bad)
      denied(bad,reason)
    }
    denied(null)
    denied({...output, pieces:[]})
    corrupt(o=>o.pieces.splice(1,1),'incomplete')
    corrupt(o=>o.pieces.splice(1),'incomplete')
    corrupt(o=>o.pieces.push(o.pieces[0]),'duplicate')
    corrupt(o=>{o.pieces[2]=o.pieces[0]},'duplicate')
    corrupt(o=>{o.pieces[2].ref=sha('foreign')},'unexpected')
    corrupt(o=>{o.pieces[0].ref=''},'incomplete')
    corrupt(o=>{o.pieces[2].rowNumber=1},'wrong-row')
    corrupt(o=>{o.revision=sha('stale')},'stale')
    corrupt(o=>{o.csv=o.csv.replace('UNIT 2','UNIT 1')},'mailing-list')
    corrupt(o=>{o.csv=o.csv.replace('02108-0005','2108-0005')},'mailing-list')
    corrupt(o=>{const lines=o.csv.split('\n'); [lines[1],lines[3]]=[lines[3],lines[1]]; o.csv=lines.join('\n')},'mailing-list')
    for (const i of [0,1,2]) {
      corrupt(o=>{o.pieces[i].pdf=o.pieces[(i+1)%3].pdf},'wrong-file')
      corrupt(o=>{o.pieces[i].pdf[20]^=1},'wrong-file')
      corrupt(o=>{o.pieces[i].pdf=new Uint8Array()},'incomplete')
    }
    if (kind==='letter') {
      corrupt(o=>{delete o.pieces[1].envelope},'wrong-file')
      corrupt(o=>{o.pieces[2].envelope=o.pieces[0].envelope},'wrong-file')
      corrupt(o=>{o.pieces[1].envelope![45]^=1},'wrong-file')
    } else corrupt(o=>{o.pieces[0].envelope=o.pieces[1].pdf},'wrong-file')

    // Valid PDFs carrying the original piece's metadata can still have crossed
    // sides, an obscured line, a missing side or a duplicated page.
    for (const change of ['front','back','cover','missing','repeat']) {
      const doc=await PDFDocument.load(output.pieces[2].pdf,{updateMetadata:false})
      if (change==='cover') doc.getPage(1).drawRectangle({x:0,y:0,width:500,height:800,color:rgb(1,1,1)})
      else if (change==='missing') doc.removePage(1)
      else if (change==='repeat') doc.addPage(doc.getPage(1))
      else {
        const index = change==='front' ? 0 : 1
        const other = await PDFDocument.load(output.pieces[1].pdf)
        const [side] = await doc.copyPages(other,[index])
        doc.removePage(index)
        doc.insertPage(index,side)
      }
      const bytes = await doc.save()
      corrupt(o=>{o.pieces[2].pdf=bytes},'wrong-file')
    }

    const stale = (current:typeof source) => {
      assert.deepEqual(mailing.verify(current,output),{status:'held',reason:'stale',release:false})
      failures++
    }
    for (const change of [{tenantId:randomUUID()},{ownerId:randomUUID()},{orderId:randomUUID()},
      {jobId:randomUUID()},{recordCount:2},{quoteRevision:sha('new')},{listRevision:sha('new')},{productRevision:'updated'}]) {
      stale({...source,identity:{...source.identity,...change}})
    }
    const revised = structuredClone(source)
    revised.artwork.design.designJson.templateName='Revised template'
    stale(revised)
    const revisedMailing = await pinPersonalizedMailing(revised)
    assert.equal(revisedMailing.status,'ready')
    denied(await revisedMailing.render(),'stale')
    const staleRows = structuredClone(source)
    staleRows.fulfillmentRecipients.reverse()
    stale(staleRows)
    const excluded = structuredClone(source)
    excluded.job.validated_records[1].is_deliverable=false
    stale(excluded)
    const original = structuredClone(source)
    source.fulfillmentRecipients[1].city='CHANGED'
    stale(source)
    assert.deepEqual(mailing.verify(original,await mailing.render()),result,'Original references must be immutable')
  }
  for(const change of ['wrong-list','missing','unverified','unknown-field','unresolved','blank','unsupported',
    'too-long','private','source-id','sender','no-rows','wrong-owner','hidden','remote','email','excluded']) {
    const source = fictionalSource('letter')
    const doc = source.artwork.design.designJson
    const text = doc.pages.front[0]
    assert.ok(text.type==='text')
    switch (change) {
      case 'wrong-list': source.identity.listRevision=sha('different');break
      case 'missing': source.fulfillmentRecipients.pop();break
      case 'unverified': source.job.column_mapping.validationMode='live';break
      case 'unknown-field': text.content='{{missing}}';break
      case 'unresolved': text.content='Hi {{first_name}';break
      case 'blank': text.content='{{company}}';break
      case 'unsupported': text.content='{{property_address}}';break
      case 'too-long': text.width=10;break
      case 'private': text.content='{{phone}}';break
      case 'source-id': text.content='{{id}}';break
      case 'sender': source.artwork.contactCard.contactCardData.userId=randomUUID();break
      case 'no-rows': source.fulfillmentRecipients=[];break
      case 'wrong-owner': source.job.user_id=randomUUID();break
      case 'hidden': text.hidden=true;break
      case 'remote': Object.assign(text,{type:'image',src:'https://example.invalid/never'});break
      case 'email': text.content='{{email}}';break
      case 'excluded': source.fulfillmentRecipients[1].excluded=true;break
    }
    const blocked = await pinPersonalizedMailing(source)
    assert.equal(blocked.status,'held',change)
    failures++
  }
  // Even a consistent CSV and matching proof cannot repair an ambiguous source.
  const {evaluateOwnedFinishedJob} = await import('@/lib/orders/validation-job')
  const {buildRedstoneCsv} = await import('@/lib/fulfillment/redstone-core')
  for (const issue of ['duplicate-excluded','missing-original','changed-name','excluded-source','changed-unit',
    'double-unit','different-extension','repeated-address','switched-streets','partial-name','new-street','new-state','new-zip','new-city','changed-zip4']) {
    const source=fictionalSource('letter')
    const raw = source.job.records_data
    const verified = source.job.validated_records
    const address = verified[0].standardized_address
    switch (issue) {
      case 'duplicate-excluded': raw[3].id=verified[3].id=raw[0].id;break
      case 'missing-original': raw.pop();break
      case 'changed-name': verified[1].last_name='Changed';break
      case 'excluded-source': Object.assign(raw[2],{excluded:true});break
      case 'changed-unit': address.address_line_2='UNIT 7';break
      case 'new-street': address.address_line_1='97 OTHER RD';break
      case 'new-state': address.state='CA';break
      case 'new-zip': address.zip='02109';break
      case 'new-city': address.city='OTHER';break
      case 'changed-zip4': raw[0].zip=verified[0].zip='02108-0012';break
      case 'double-unit': address.address_line_1+=' UNIT 7';break
      case 'different-extension': address.zip='02108-1234';break
      case 'repeated-address': verified[2].standardized_address=structuredClone(address);break
      case 'switched-streets': {
        const original = raw[2].address_line_1
        raw[2].address_line_1=verified[2].address_line_1=raw[3].address_line_1
        raw[3].address_line_1=verified[3].address_line_1=original
        break
      }
      case 'partial-name': raw[0].last_name=verified[0].last_name='';break
    }
    const evaluated=evaluateOwnedFinishedJob(source.job,source.identity.ownerId)
    assert.ok(evaluated.ok)
    source.fulfillmentRecipients=evaluated.recipients
    source.identity.listRevision=sha(buildRedstoneCsv(evaluated.recipients))
    const decision=await pinPersonalizedMailing(source)
    assert.equal(decision.status,'held',issue)
    failures++
  }
  assert.equal(external,0)
  assert.equal(approvedProducts.length,0)
  assert.equal(proofPreparationVerified(),false)
  console.log('All',pieces,'fictional pieces matched.',failures,'negative checks held. No release or external requests.')
}
