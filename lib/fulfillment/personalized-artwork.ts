// Local, deterministic translation of the two text-only fixtures. These PDFs
// cannot serve as supplier evidence or replace the approved static artwork.
import 'server-only'
import { PDFDocument, StandardFonts, StandardFontEmbedder } from 'pdf-lib'
import { FontNames } from '@pdf-lib/standard-fonts'
import { z } from 'zod'
import { renderOrderStatePdf } from '@/lib/orders/render-proof'
import { postcardIssue } from '@/lib/orders/postcard-4x6'
import { canvasSizePx } from '@/components/designer/mail-spec'
import type { DesignerDocument } from '@/types/designer'

type Row = Record<string, unknown>
export type PieceArtwork = { design: { designJson: DesignerDocument }; contactCard: { contactCardData: Row } }
const text = z.object({
  type: z.literal('text'), id:z.string().min(1), content:z.string().min(1),
  x:z.number().finite(), y:z.number().finite(), width:z.number().positive(), height:z.number().positive(),
  fontSize:z.number().positive(), fontFamily:z.enum(['arial','Arial','Helvetica']).optional(),
  fontWeight:z.enum(['normal','bold']).optional(), fontStyle:z.literal('normal').optional(),
  zIndex:z.number().finite(), color:z.string().regex(/^#[a-f0-9]{6}$/i).optional(),
  hidden:z.literal(false).optional(), rotation:z.literal(0).optional(), opacity:z.literal(1).optional(),
})
const solid = z.object({color:z.string().regex(/^#[a-f0-9]{6}$/i)}).strict()
const layout = z.object({
  pages:z.object({front:z.array(text).min(1),back:z.array(text).min(1)}).strict(),
  backgrounds:z.object({front:solid.optional(),back:solid.optional()}).strict().optional(),
})
const fonts = { normal:StandardFontEmbedder.for(FontNames.Helvetica), bold:StandardFontEmbedder.for(FontNames.HelveticaBold) }
const check = (valid:unknown) => { if (!valid) throw Error('Hold the fictional artwork for review') }
const lineWidth = (value:string,size:number,bold = false) =>
  Array.from(value).reduce((sum,ch)=>sum + (bold ? fonts.bold : fonts.normal).widthOfTextAtSize(ch,size),0)

// Compute expected copy from the approved fields, independently of the designer's
// token engine. No arbitrary property lookup, blank substitution or contact export.
export function expectedArtwork(art:PieceArtwork, row:Row): PieceArtwork {
  const result = structuredClone(art)
  const doc = result.design.designJson
  const card = result.contactCard.contactCardData
  const postcard = doc.formatId === 'postcard_4x6'
  check(postcard ? doc.orientation === 'landscape' :
    doc.formatId === 'letter_8_5x11' && doc.orientation === 'portrait')
  check(layout.safeParse(doc).success)
  const size = canvasSizePx(postcard ? 'postcard_4x6' : 'letter_8_5x11',doc.orientation)
  const fields:Row = {
    first_name:row.first_name, last_name:row.last_name,
    full_name:[row.first_name,row.last_name].filter(Boolean).join(' '),
    address_line_1:row.address_line_1, mailing_address:row.address_line_1,
    address_line_2:row.address_line_2, city:row.city, state:row.state, zip_code:row.zip_code, company:row.company,
    sender_first:card.firstName, sender_last:card.lastName, sender_company:card.company, sender_phone:card.phone,
  }
  let personalized = false
  const seen = new Set<string>()
  for (const side of ['front','back'] as const) {
    const page = doc.pages[side]
    for (const [index,element] of page.entries()) {
      if (element.type !== 'text') throw Error('Unsupported artwork')
      check(!seen.has(element.id))
      seen.add(element.id)
      const copy = element.content.replace(/\{\{([^{}]+)\}\}/g, (_match, raw:string) => {
        const key = raw.trim()
        const value = fields[key]
        if (!Object.hasOwn(fields,key) || typeof value !== 'string' || !value.trim() ||
            value !== value.trim() || /[{}]/.test(value)) throw Error('Missing or unsupported print field')
        if (!key.startsWith('sender_')) personalized = true
        return value
      })
      check(!/[{}]/.test(copy) && /^[ -~]+$/.test(copy) && !!copy.trim())
      element.content = copy
      const {x,y,width,height,fontSize} = element
      check(x>=0 && y>=0 && x+width<=size.width && y+height<=size.height &&
        fontSize>=8 && height>=fontSize && lineWidth(copy,fontSize,element.fontWeight==='bold')<=width-8)
      check((element.color ?? '#111827').toLowerCase() !== (doc.backgrounds?.[side]?.color ?? '#ffffff').toLowerCase())
      check(!page.slice(0,index).some(b => b.x<x+width && b.x+b.width>x && b.y<y+height && b.y+b.height>y))
    }
  }
  check(personalized && (!postcard || !postcardIssue(doc,result.contactCard)))
  return result
}

function label(row:Row) {
  return [[row.first_name,row.last_name].filter(Boolean).join(' '), row.company,
    [row.address_line_1,row.address_line_2].filter(Boolean).join(' '),
    [row.city,row.state,row.zip_code].join(' ')].filter(Boolean) as string[]
}

// Fictional address imprint only. No real indicia, tracking or matching codes.
// The envelope is a separate test surface, not a production envelope template.
async function imprint(pdf:PDFDocument,lines:string[],postcard:boolean) {
  const face = postcard ? pdf.getPage(1) : pdf.addPage([6.25*72,4.25*72])
  const font = await pdf.embedFont(StandardFonts.Helvetica)
  for (const [i,line] of lines.entries()) {
    check(/^[ -~]+$/.test(line) && lineWidth(line,12)<=240)
    face.drawText(line,{font,size:12,x:postcard ? 210 : 88,y:145-i*17})
  }
}

export type PieceFiles = { pdf:Uint8Array; envelope?:Uint8Array }

export async function renderFictionalPiece(art:PieceArtwork, row:Row, ref:string,
  postalCells?:string[]):Promise<PieceFiles> {
  // Actual output uses the real wizard merge with just this row. The reference
  // instead contains literal text and never takes its address from the candidate.
  const literal = expectedArtwork(art,row)
  const designAndContent = postalCells ? art : literal
  const {bytes,formatId} = await renderOrderStatePdf({
    designAndContent, fulfillmentRecipients: [row],
  })
  const postcard = formatId === 'postcard_4x6'
  const content = await PDFDocument.load(bytes,{updateMetadata:false})
  check(content.getPageCount()===2)
  // Only normalize our own generated metadata. Never rewrite incoming evidence.
  const mark = (pdf:PDFDocument) => {
    pdf.setCreationDate(new Date(0))
    pdf.setModificationDate(new Date(0))
    pdf.setSubject('Fictional piece ' + ref)
  }
  mark(content)
  const face = postcard ? content : await PDFDocument.create({updateMetadata:false})
  if (!postcard) mark(face)
  let lines = label(row)
  if (postalCells) {
    const [first,last,street,unit,city,state,zip,company] = postalCells
    lines = [(first+' '+last).trim(),company,(street+' '+unit).trim(),city+' '+state+' '+zip].filter(Boolean)
  }
  await imprint(face,lines,postcard)
  return {pdf:await content.save(), ...(!postcard ? {envelope:await face.save()} : {})}
}
