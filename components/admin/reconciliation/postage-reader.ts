// Loaded only when authorized staff select training PDFs. Reuse the app's local PDF.js worker.
import { openProof } from '@/components/designer/preview/pdf-engine'
import { OPS } from 'pdfjs-dist/legacy/build/pdf.mjs'
import { readPostagePdfs } from '@/lib/reconciliation/postage-pdf'

export function extractSelectedPdfs(files:File[],signal:AbortSignal) {
  return readPostagePdfs(files,{open:openProof,ops:OPS},signal)
}
