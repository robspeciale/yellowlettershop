import { documents, type PostageDocument } from './postage-contract'

export class ManualReview extends Error {}

// Only include known field names in errors. Imported text never becomes a diagnostic.
function number(text:string, label:string, places:0|2|4=0) {
  const [whole,decimal] = text.split('.')
  if (text.split('.').length!==(places?2:1) || (places && !whole.startsWith('$')) ||
      !/^(?:0|[1-9]\d*|[1-9]\d{0,2}(?:,\d{3})+)$/.test(places?whole.slice(1):whole) ||
      (places && (!/^\d+$/.test(decimal) || decimal.length!==places))) {
    throw new ManualReview('Check the number for '+label+'.')
  }
  const value=Number(whole.replace(/[$,]/g,'')+(decimal??''))
  if (!Number.isSafeInteger(value)) throw new ManualReview('Check the amount for '+label+'.')
  return value
}

export function parsePostageFields(title:string,id:string,rows:[string,string][]):PostageDocument {
  const fields=new Map(rows)
  if (fields.size!==rows.length) throw new ManualReview('Repeated field. Confirm the correct value.')
  const take=(key:string)=>{
    const value=fields.get(key)
    if (!value) throw new ManualReview('Missing field — '+key+'.')
    fields.delete(key)
    return value
  }
  const qty=(key:string)=>number(take(key),key)
  const amount=(key:string)=>number(take(key),key,2)
  function choice<T>(key:string,values:Record<string,T>) {
    const value=take(key)
    if (!Object.prototype.hasOwnProperty.call(values,value)) throw new ManualReview('Verify '+key+'.')
    return values[value]
  }
  const common={
    id,tenant:take('Workspace'),job:take('Job number'),order:take('Order number'),
    revision:qty('Approved revision'),mailDate:take('Mailing date'),ratePeriod:take('Rate period'),
    format:choice('Product',{
      '8.5 x 11 letter':'letter_8_5x11','4 x 6 postcard':'4x6','4.25 x 6 postcard':'4.25x6',
      '5 x 7 postcard':'5x7','6 x 9 postcard':'6x9','6 x 11 postcard':'6x11',
    }),
    mailClass:choice('Mail class',{'First-Class Mail':'first_class','USPS Marketing Mail':'standard'}),
    quantity:qty('Pieces'),
  }
  let doc:unknown
  if (title==='Redstone invoice') {
    const printCents=amount('Printing'),handlingCents=amount('Handling'),otherCents=amount('Other fees')
    const postageCents=amount('Postage'),postageCreditCents=amount('Postage credit')
    if (postageCreditCents>postageCents ||
        amount('Invoice total')!==printCents+handlingCents+otherCents+postageCents-postageCreditCents) {
      throw new ManualReview('Invoice total does not agree with the charges and postage credit.')
    }
    doc={...common,kind:'invoice',version:qty('Invoice version'),
      final:choice('Invoice status',{Final:true,Provisional:false}),
      printCents,handlingCents,otherCents,postageCents,postageCreditCents}
  } else if (title==='USPS mailing transaction receipt') {
    const affixedCents=amount('Postage affixed'),totalAdjustedCents=amount('Total adjusted postage')
    if (affixedCents+amount('Additional postage')!==totalAdjustedCents) {
      throw new ManualReview('Receipt total does not agree with affixed and additional postage.')
    }
    doc={...common,kind:'receipt',statementId:take('Postage statement'),
      accepted:choice('USPS status',{Accepted:true,Unconfirmed:false}),affixedCents,totalAdjustedCents}
  } else if (title==='Redstone mailing statement') {
    const bands=[]
    let gross=0,pieces=0
    while (fields.has('Rate band '+(bands.length+1))) {
      const key='Rate band '+(bands.length+1)
      const parts=take(key).split(' at ')
      if (parts.length!==2) throw new ManualReview('Verify the pieces and unit price for '+key+'.')
      const n=number(parts[0],key), unit=number(parts[1],key,4)
      bands.push({pieces:n,unitTenThousandths:unit})
      pieces+=n
      gross+=n*unit
    }
    const fullServicePieces=qty('Full-Service pieces')
    const discountPerPieceTenThousandths=number(take('Discount per piece'),'Discount per piece',4)
    const postageCents=amount('Total postage')
    const net=gross-fullServicePieces*discountPerPieceTenThousandths
    if (pieces!==common.quantity || fullServicePieces>pieces || !Number.isSafeInteger(net) ||
        Math.floor((net+50)/100)!==postageCents) {
      throw new ManualReview('Check rate bands, piece counts, discount and total postage.')
    }
    doc={...common,kind:'statement',bands,fullServicePieces,discountPerPieceTenThousandths,postageCents,
      preparation:choice('Preparation',{'Automation presort':'automation','Full rate':'full_rate'})}
  } else throw new ManualReview('Unknown document type. Use a fictional training PDF.')
  if (fields.size) throw new ManualReview('Unrecognized or out-of-sequence fields. Check the layout.')
  const validated=documents.safeParse([doc])
  if (!validated.success) throw new ManualReview('Check fictional references, dates and allowed amounts.')
  return validated.data[0]
}
