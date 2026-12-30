import { strict as assert } from 'node:assert'
import { decodePDFRawStream, PDFArray, PDFDocument, PDFRawStream, type PDFPage } from 'pdf-lib'
import { createDesignerDocument } from '@/components/designer/designer-templates'
import { MAIL_FORMATS } from '@/components/designer/mail-spec'
import { invitation, type IvoryStock } from './ivory-invitation'

const scenarios = {
  'yellow-letter': { stock:{ A6:'available' } },
  'a6-stockout': { stock:{ A6:'confirmed-out', A7:'available' } },
  'a7-stockout': { stock:{ A7:'confirmed-out', A6:'available' }, preference:{ preferred:'A7' } },
  'unknown-stock': { stock:{ A6:'unknown', A7:'available' } },
} as const satisfies Record<string, { stock:IvoryStock; preference?:Parameters<typeof invitation>[1] }>

export function sampleYellowLetter(stock: IvoryStock = {}, preference?: Parameters<typeof invitation>[1]) {
  const envelope = invitation(stock, preference)
  const designJson = createDesignerDocument('yellow-letter')
  assert.equal(designJson.formatId, 'letter_8_5x11')
  assert.equal(designJson.orientation, 'portrait')
  // Fold the sheet itself. The proof includes extra space for bleed and marks.
  const { widthIn, heightIn } = MAIL_FORMATS.letter_8_5x11
  const vertical = { widthIn:widthIn / 2, heightIn }
  const nominalFinished = { widthIn:vertical.widthIn, heightIn:vertical.heightIn / 2 }
  return {
    orderId:'demo-yellow-letter',
    designAndContent:{
      design:{ designJson },
      contactCard:{ contactCardData:{
        firstName:'Robin', lastName:'Sample', company:'Example Garden Club', phone:'202-555-0109',
        address:{ address_line_1:'100 EXAMPLE WAY', city:'BOSTON', state:'MA', zip_code:'02108' },
      } },
    },
    dataAndMapping:{ listData:{ manualRecords:[{
      first_name:'Avery', last_name:'Example', address_line_1:'12 SAMPLE LANE',
      city:'BOSTON', state:'MA', zip_code:'02108',
    }] } },
    letter:{
      paperOptions:['canary-yellow notepad paper', 'white paper'],
      sheet:{ orientation:designJson.orientation, widthIn, heightIn },
      fold:'quarter-fold',
      folds:[
        { crease:'vertical', edges:['left','right'], parallelTo:'11-inch edge', ...vertical },
        { crease:'horizontal', edges:['top','bottom'], perpendicularTo:'first crease', ...nominalFinished },
      ],
      nominalFinished, envelopeFit:'unverified', supplierProcedure:'unverified',
    },
    envelope, hold:envelope.hold,
    supplierProduct:null, quote:null, productionApproval:'manual-required', released:false,
  } as const
}

// This text-only template uses standard fonts. Check the actual saved text, not only its inputs.
function printedText(page: PDFPage) {
  const streams = page.node.Contents()
  assert.ok(streams instanceof PDFArray)
  return Array.from({ length:streams.size() }, (_, index) => {
    const bytes = decodePDFRawStream(streams.lookup(index, PDFRawStream)).decode()
    const text = Buffer.from(bytes).toString('latin1')
    return Array.from(text.matchAll(/<([0-9A-Fa-f]+)>\s*Tj/g), match =>
      Buffer.from(match[1], 'hex').toString('latin1')).join(' ')
  }).join(' ')
}

// Called only by the isolated fixture process, before any payment or printer substitutes are installed.
export async function checkLetter(scenario: string) {
  assert.ok(Object.hasOwn(scenarios, scenario), 'Unknown fictional order scenario')
  const input = scenarios[scenario as keyof typeof scenarios]
  const sample = sampleYellowLetter(input.stock, 'preference' in input ? input.preference : undefined)
  const { approvedProducts } = await import('@/lib/orders/production-check')
  const { proofPreparationVerified } = await import('@/lib/fulfillment/proof-preparation')
  const { renderOrderStatePdf } = await import('@/lib/orders/render-proof')
  assert.equal(approvedProducts.length, 0)
  assert.equal(proofPreparationVerified(), false)
  const { bytes, formatId } = await renderOrderStatePdf(sample)
  const pdf = await PDFDocument.load(bytes)
  assert.equal(formatId, 'letter_8_5x11')
  assert.equal(pdf.getPageCount(), 2)
  const [front, back] = pdf.getPages().map(printedText)
  assert.match(front, /Dear Avery,/)
  assert.match(front, /12 SAMPLE LANE/)
  assert.match(front, /Robin Sample/)
  assert.match(back, /Example Garden Club/)
  assert.doesNotMatch(front + back, /\{\{|\}\}/)
  return {
    product:sample.designAndContent.design.designJson.templateName,
    preference:sample.envelope.preferred, envelope:sample.envelope.selected, color:sample.envelope.color, fold:sample.letter.fold,
    instructions:sample.letter, proofPages:pdf.getPageCount(), hold:sample.hold, released:sample.released,
  }
}
