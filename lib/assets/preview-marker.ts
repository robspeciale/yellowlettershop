import { PDFName, type PDFDocument } from 'pdf-lib'

// The temporary PDF itself must remain distinguishable from an older,
// unmarked preview if a restore loses BOTH the directory and the object
// metadata. A catalog stream is outside every page's drawing instructions.
// This constant is public and has no authority to grant access.
const indicator = Buffer.from('YLS-PRIVATE-PREVIEW-V1-REQUIRES-PUBLICATION', 'ascii')

export function markProtectedPreview(pdf: PDFDocument) {
  const tag = pdf.context.register(pdf.context.stream(indicator))
  pdf.catalog.set(PDFName.of('YLSPrivatePreview'), tag)
}

export function needsPublication(pdf: Uint8Array) {
  return Buffer.from(pdf.buffer, pdf.byteOffset, pdf.byteLength).includes(indicator)
}

// Personalization must still require the original recipient when no private
// image was used, including after a restore that loses object metadata.
const sample = Buffer.from('YLS-DESIGN-PREVIEW-V1-REQUIRES-RECIPIENT', 'ascii')

export function markRecipientPreview(pdf: PDFDocument) {
  const tag = pdf.context.register(pdf.context.stream(sample))
  pdf.catalog.set(PDFName.of('YLSRecipientPreview'), tag)
}

export function needsRecipient(pdf: Uint8Array) {
  return Buffer.from(pdf.buffer, pdf.byteOffset, pdf.byteLength).includes(sample)
}
