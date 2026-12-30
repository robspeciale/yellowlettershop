// In-memory fictional proof sheets only. These tags are not a supplier format.
import 'server-only'
import { createHash } from 'node:crypto'
import { PDFDocument, PDFName, PDFString } from 'pdf-lib'
import type { MailingOutput } from './personalized-mailing'

export type BatchPage = {
  page: number
  rowNumber: number
  ref: string
  side: 'front' | 'back' | 'envelope'
}
export type CombinedBatch = { pdf: Uint8Array; pages: BatchPage[] }

const tag = PDFName.of('YLSFictionalPage')
const readOptions = { updateMetadata: false, throwOnInvalidObject: true }
const maxPages = 64
export const batchDigest = (bytes: Uint8Array | string) =>
  createHash('sha256').update(bytes).digest('hex')

// Even identical-looking backs belong to a particular piece. The mark must
// move with the page, independently of the accompanying ordered manifest.
function pageId({ ref, rowNumber, side }: BatchPage) {
  return batchDigest(JSON.stringify([ref, rowNumber, side]))
}

async function open(bytes: Uint8Array) {
  if (!bytes.byteLength || bytes.byteLength > 10 * 1024 * 1024) throw Error('Invalid fictional proof size')
  const doc = await PDFDocument.load(bytes, readOptions)
  if (doc.getPageCount() < 1 || doc.getPageCount() > maxPages) throw Error('Invalid fictional sheet count')
  return doc
}

// Simulated printer assembly. Keep the supplied sequence rather than sorting
// the output back into order before it can be independently checked.
export async function assembleFictionalBatch(output: MailingOutput): Promise<CombinedBatch> {
  const combined = await PDFDocument.create({ updateMetadata: false })
  const pages: BatchPage[] = []
  for (const { ref, rowNumber, pdf, envelope } of output.pieces) {
    for (const bytes of envelope ? [pdf, envelope] : [pdf]) {
      const input = await open(bytes)
      const sides: BatchPage['side'][] = bytes === pdf ? ['front', 'back'] : ['envelope']
      if (input.getPageCount() !== sides.length) throw Error('Incomplete fictional piece')
      const copies = await combined.copyPages(input, input.getPageIndices())
      for (const [index, sheet] of copies.entries()) {
        const entry = { page: pages.length + 1, ref, rowNumber, side: sides[index] }
        sheet.node.set(tag, PDFString.of(pageId(entry)))
        combined.addPage(sheet)
        pages.push(entry)
      }
    }
  }
  if (!pages.length || pages.length > maxPages) throw Error('Unsupported fictional batch size')
  return { pdf: await combined.save(), pages }
}

// Isolate each page from the document's object numbering. Compare the page's
// exact content and resources separately from its nonprinting identity.
async function fingerprint(doc: PDFDocument, index: number) {
  const isolated = await PDFDocument.create({ updateMetadata: false })
  const [copy] = await isolated.copyPages(doc, [index])
  copy.node.delete(tag)
  isolated.addPage(copy)
  return batchDigest(await isolated.save({ useObjectStreams: false }))
}

export type PageProblem = {
  page: number
  issue: 'missing' | 'extra' | 'duplicate' | 'out-of-order' | 'unknown' | 'content'
}

// Reference order comes from the approved rows and individual verified PDFs.
// No part of the returned batch or its manifest supplies a reference.
export async function pinBatchPages(approved: MailingOutput) {
  const expected: BatchPage[] = []
  const content: string[] = []
  const ids = new Set<string>()
  for (const [index, piece] of approved.pieces.entries()) {
    const primary = await open(piece.pdf)
    const face = piece.envelope && await open(piece.envelope)
    if (piece.rowNumber !== index + 1 || primary.getPageCount() !== 2 ||
        (face && face.getPageCount() !== 1)) throw Error('Invalid reference piece')
    const sides = ['front', 'back', 'envelope'] as const
    for (let i = 0; i < (face ? 3 : 2); i++) {
      const entry = { page: expected.length + 1, ref: piece.ref, rowNumber: index + 1, side: sides[i] }
      expected.push(entry)
      ids.add(pageId(entry))
      content.push(await (i === 2 && face ? fingerprint(face, 0) : fingerprint(primary, i)))
    }
  }
  if (!expected.length || ids.size !== expected.length || expected.length > maxPages) {
    throw Error('Invalid reference set')
  }
  // A page-only comparison could miss added document-level content. For this
  // deterministic rehearsal only, also require the complete expected bytes.
  const fileHash = batchDigest((await assembleFictionalBatch(approved)).pdf)
  return {
    fileHash, pages: structuredClone(expected),
    async compare(bytes: Uint8Array) {
      const input = Uint8Array.from(bytes)
      const doc = await open(input)
      const problems: PageProblem[] = []
      const seen = new Set<string>()
      let compared = 0
      for (const [index, sheet] of doc.getPages().entries()) {
        const page = index + 1
        const value = sheet.node.get(tag)
        const marker = value instanceof PDFString ? value.asString() : ''
        const actual = await fingerprint(doc, index)
        if (!expected[index]) problems.push({ page, issue: 'extra' })
        else {
          compared++
          if (actual !== content[index]) problems.push({ page, issue: 'content' })
        }
        if (!ids.has(marker)) problems.push({ page, issue: 'unknown' })
        else if (seen.has(marker)) problems.push({ page, issue: 'duplicate' })
        else if (!expected[index] || marker !== pageId(expected[index])) problems.push({ page, issue: 'out-of-order' })
        seen.add(marker)
      }
      for (const entry of expected) {
        if (!seen.has(pageId(entry))) problems.push({ page: entry.page, issue: 'missing' })
      }
      const matched = !problems.length && compared === expected.length && batchDigest(input) === fileHash
      return { matched, compared, problems }
    },
  }
}
