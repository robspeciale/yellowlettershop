import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'
import type { PostageDocument } from '@/lib/reconciliation/postage-contract'

// Human-readable test pages only. No data attachments, sidecars or embedded JSON.
const dollars = (cents:number)=>'$'+(cents/100).toFixed(2)
const rate = (units:number)=>'$'+(units/10000).toFixed(4)
type Row = [string,string]
const heading = {
  invoice: 'Redstone invoice',
  statement: 'Redstone mailing statement',
  receipt: 'USPS mailing transaction receipt',
}

export function fictionalRows(d:PostageDocument):Row[] {
  const rows:Row[]=[
    ['Workspace',d.tenant],['Job number',d.job],['Order number',d.order],
    ['Approved revision',String(d.revision)],['Mailing date',d.mailDate],['Rate period',d.ratePeriod],
    ['Product',d.format==='letter_8_5x11'?'8.5 x 11 letter':d.format.replace('x',' x ')+' postcard'],
    ['Mail class',d.mailClass==='first_class'?'First-Class Mail':'USPS Marketing Mail'],
    ['Pieces',d.quantity.toLocaleString('en-US')],
  ]
  if (d.kind==='invoice') {
    rows.push(['Invoice version',String(d.version)],['Invoice status',d.final?'Final':'Provisional'],
      ['Printing',dollars(d.printCents)],['Handling',dollars(d.handlingCents)],['Other fees',dollars(d.otherCents)],
      ['Postage',dollars(d.postageCents)],['Postage credit',dollars(d.postageCreditCents)],
      ['Invoice total',dollars(d.postageCents-d.postageCreditCents+d.printCents+d.handlingCents+d.otherCents)])
  } else if (d.kind==='statement') {
    rows.push(['Preparation',d.preparation==='automation'?'Automation presort':d.preparation==='full_rate'?'Full rate':'Unknown'])
    d.bands.forEach((band,i)=>rows.push(['Rate band '+(i+1),band.pieces+' at '+rate(band.unitTenThousandths)]))
    rows.push(['Full-Service pieces',String(d.fullServicePieces)],
      ['Discount per piece',rate(d.discountPerPieceTenThousandths)],['Total postage',dollars(d.postageCents)])
  } else {
    rows.push(['Postage statement',d.statementId],['USPS status',d.accepted?'Accepted':'Unconfirmed'],
      ['Postage affixed',dollars(d.affixedCents)],
      ['Additional postage',dollars(d.totalAdjustedCents-d.affixedCents)],
      ['Total adjusted postage',dollars(d.totalAdjustedCents)])
  }
  return rows
}

export async function fictionalPdf(d:PostageDocument, options:{
  rows?:Row[]; splitAt?:number; blank?:boolean; omitLast?:boolean; overlay?:boolean; wrongPage?:boolean
}={}) {
  const doc=await PDFDocument.create({updateMetadata:false})
  const regular=await doc.embedFont(StandardFonts.Helvetica)
  const bold=await doc.embedFont(StandardFonts.HelveticaBold)
  const ink=rgb(0.08,0.16,0.23), muted=rgb(0.24,0.32,0.38), accent=rgb(0.05,0.36,0.34)
  const rows=options.rows??fictionalRows(d)
  const split=options.splitAt??20
  const count=Math.ceil(rows.length/split)
  for(let index=0;index<count;index++) {
    if(options.omitLast && index===count-1) break
    const page=doc.addPage([612,792])
    if(options.blank) continue
    page.drawText('YLS   /   FICTIONAL TRAINING DOCUMENT',{x:48,y:738,size:11,font:bold,color:accent})
    page.drawText(heading[d.kind],{x:48,y:693,size:24,font:bold,color:ink})
    page.drawText(d.id,{x:48,y:665,size:13,font:bold,color:muted})
    rows.slice(index*split,(index+1)*split).forEach(([label,value],n)=>{
      const y=618-27*n
      page.drawText(label,{x:48,y,size:12,font:regular,color:muted})
      page.drawText(value,{x:338,y,size:12,font:bold,color:ink})
    })
    page.drawText('No payment or mailing authority',{x:48,y:40,size:10,font:regular,color:muted})
    page.drawText('Page '+(index+1+(options.wrongPage?1:0))+' of '+count,{x:480,y:40,size:10,font:bold,color:ink})
    if (options.overlay) page.drawRectangle({x:331,y:602,width:180,height:32,color:rgb(1,1,1)})
  }
  return doc.save({useObjectStreams:false})
}
