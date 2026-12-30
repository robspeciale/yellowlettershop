import { getDocument, GlobalWorkerOptions } from "pdfjs-dist/legacy/build/pdf.mjs"

// Bundle the matching worker with the app. Private proof URLs never go to a viewer service.
GlobalWorkerOptions.workerSrc = new URL(
  "pdfjs-dist/legacy/build/pdf.worker.min.mjs",
  import.meta.url,
).toString()

export function openProof(bytes: ArrayBuffer) {
  return getDocument({ data: bytes, stopAtErrors: true, useSystemFonts: true })
}
