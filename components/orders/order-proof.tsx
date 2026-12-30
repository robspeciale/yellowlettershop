"use client"

import { useCallback, useEffect, useRef, useState } from 'react'
import type { PDFDocumentProxy, PDFDocumentLoadingTask, RenderTask } from 'pdfjs-dist'
import { Download, Eye, ZoomIn, ZoomOut } from 'lucide-react'
import { PdfProof, zoomedPage } from '@/components/designer/preview/pdf-proof'
import { Button } from '@/components/ui/button'
import type { OrderSummary } from '@/lib/orders/order-summary'

async function readPdf(url: string, signal: AbortSignal) {
  const response = await fetch(url, {
    signal, cache: 'no-store', referrerPolicy: 'no-referrer', mode: 'same-origin', redirect: 'error',
  })
  if (!response.ok) throw new Error('Proof unavailable')
  const pdf = await response.blob()
  if (!pdf.size || pdf.type.split(';')[0] !== 'application/pdf') throw new Error('Invalid proof')
  return pdf
}

async function pdfHash(bytes: ArrayBuffer) {
  const digest = await crypto.subtle.digest('SHA-256', bytes)
  return Array.from(new Uint8Array(digest), byte => byte.toString(16).padStart(2, '0')).join('')
}

export async function fetchOrderProof(url: string, revision: string, signal: AbortSignal) {
  const pdf = await readPdf(url, signal)
  const hash = await pdfHash(await pdf.arrayBuffer())
  if (hash !== revision) throw new Error('Proof changed')
  signal.throwIfAborted()
  return pdf
}

// Unlike the two-sided approval viewer, older files can have any number of pages.
// Keep viewing in the order component so a session change removes the canvas.
export type DisplayedSample = { pdfHash: string; pages: number[] }

type PreviewEvents = {
  onOpen: () => void
  beforeDisplay: (signal: AbortSignal) => Promise<void>
  onReviewed: (sample: DisplayedSample) => void
  onFailure: () => void
}

function ArchivePage({ doc, page, zoomed, rendered, failed }: {
  doc: PDFDocumentProxy
  page: number
  zoomed: boolean
  rendered: (page: number) => void
  failed?: () => void
}) {
  const ref = useRef<HTMLCanvasElement>(null)
  const [state, setState] = useState<'loading' | 'ready' | 'failed'>('loading')
  useEffect(() => {
    let active = true
    let task: RenderTask | undefined
    void doc.getPage(page).then(async sheet => {
      const canvas = ref.current
      if (!active || !canvas) return
      const { width, height } = sheet.getViewport({ scale: 1 })
      const viewport = sheet.getViewport({ scale: 1800 / Math.max(width, height) })
      canvas.width = Math.ceil(viewport.width)
      canvas.height = Math.ceil(viewport.height)
      task = sheet.render({ canvas, viewport })
      await task.promise
      if (active) setState('ready')
    }).catch(() => {
      if (active) {
        setState('failed')
        failed?.()
      }
    })
    return () => { active = false; task?.cancel() }
  }, [doc, page, failed])
  // Count only a canvas committed to the visible viewer, never a page request.
  useEffect(() => {
    if (state === 'ready') rendered(page)
  }, [state, rendered, page])
  return <>
    {state === 'loading' && <p role="status">Loading page…</p>}
    {state === 'failed' && <p role="alert">We could not display this page.</p>}
    <div role="region" aria-label="Proof page" tabIndex={zoomed ? 0 : undefined}
      className={zoomed ? 'max-h-[70dvh] overflow-auto' : undefined}>
      <canvas hidden={state !== 'ready'} ref={ref} role="img" aria-label={`Proof page ${page}`}
        className={`mx-auto bg-white ${zoomed ? zoomedPage : 'max-h-[60dvh] max-w-full object-contain'}`} />
    </div>
  </>
}

function ArchiveViewer({ url, review }: { url: string; review?: PreviewEvents }) {
  const [doc, setDoc] = useState<PDFDocumentProxy | null>()
  const [page, setPage] = useState(1)
  const [zoomed, setZoomed] = useState(false)
  const seen = useRef(new Set<number>())
  const hash = useRef('')
  const rendered = useCallback((number: number) => {
    if (!review || !doc || seen.current.has(number)) return
    seen.current.add(number)
    if (seen.current.size === doc.numPages) {
      review.onReviewed({ pdfHash: hash.current, pages: [...seen.current].sort((a, b) => a - b) })
    }
  }, [doc, review])
  const failed = review?.onFailure
  const beforeDisplay = review?.beforeDisplay
  useEffect(() => {
    const controller = new AbortController()
    const { signal } = controller
    let task: PDFDocumentLoadingTask | undefined
    async function open() {
      const pdf = await readPdf(url, signal)
      // The browser can transparently retry a dropped GET for a superseded PDF.
      signal.throwIfAborted()
      await beforeDisplay?.(signal)
      signal.throwIfAborted()
      const [{ openProof }, bytes] = await Promise.all([import('@/components/designer/preview/pdf-engine'), pdf.arrayBuffer()])
      // PDF.js transfers the buffer to its worker. Hash the actual download first.
      const digest = beforeDisplay ? await pdfHash(bytes) : ''
      signal.throwIfAborted()
      hash.current = digest
      task = openProof(bytes)
      const file = await task.promise
      if (!Number.isSafeInteger(file.numPages) || file.numPages < 1) throw Error('Empty preview')
      if (!signal.aborted) setDoc(file)
    }
    void open().catch(() => {
      if (!signal.aborted) {
        setDoc(null)
        failed?.()
      }
    })
    return () => { controller.abort(); void task?.destroy() }
  }, [url, failed, beforeDisplay])
  if (doc === undefined) return <p role="status">Loading proof…</p>
  if (!doc) return <p role="alert">We could not load this proof. Close it and try again.</p>
  return <>
    {doc.numPages > 1 && <div className="flex flex-wrap items-center justify-between gap-2">
      <Button size="sm" variant="outline" disabled={page === 1} onClick={() => setPage(page - 1)}>Previous</Button>
      <span aria-live="polite">Page {page} of {doc.numPages}</span>
      <Button size="sm" variant="outline" disabled={page === doc.numPages} onClick={() => setPage(page + 1)}>Next</Button>
    </div>}
    <div className="flex justify-end">
      <Button size="sm" variant="outline" onClick={() => setZoomed(!zoomed)}>
        {zoomed ? <><ZoomOut /> Fit</> : <><ZoomIn /> Zoom</>}
      </Button>
    </div>
    <ArchivePage key={page} doc={doc} page={page} zoomed={zoomed} rendered={rendered} failed={failed} />
  </>
}

export function ArchivedProof({ url, filename = 'order-proof.pdf', review }: {
  url: string; filename?: string; review?: PreviewEvents
}) {
  const [open, setOpen] = useState(false)
  return <>
    <div className="flex gap-2">
      <Button variant="outline" size="sm" aria-expanded={open} onClick={() => {
        if (!open) review?.onOpen()
        setOpen(!open)
      }}>
        <Eye className="mr-2 h-4 w-4" />{open ? 'Close proof' : 'View'}
      </Button>
      <Button asChild variant="outline" size="sm">
        <a href={url} download={filename}><Download className="mr-2 h-4 w-4" /> Download</a>
      </Button>
    </div>
    {open && <div className="w-full min-w-0 space-y-3 rounded-lg bg-background p-1 text-foreground sm:p-2">
      <ArchiveViewer url={url} review={review} />
    </div>}
  </>
}

type Proof = { pdf: Blob; download: string }

// Never carry the previous file or its approval state into a new order or revision.
export function useOrderProof(order?: OrderSummary) {
  const [result, setResult] = useState<{
    order: OrderSummary; file: Proof | null; Front?: boolean; Back?: boolean
  }>()
  const onDisplay = useCallback((pdf: Blob, side: 'Front' | 'Back') => {
    setResult(current => current?.file?.pdf === pdf && !current[side]
      ? { ...current, [side]: true } : current)
  }, [])
  useEffect(() => {
    setResult(undefined)
    if (order?.displayStatus !== 'proof_ready' || !order.proofUrl || !order.proofRevision) return
    const controller = new AbortController()
    const download = order.proofUrl
    const { signal } = controller
    void fetchOrderProof(order.proofUrl, order.proofRevision, signal).then(pdf => {
      if (signal.aborted) return
      setResult({ order, file: { pdf, download } })
    }).catch(() => {
      if (!signal.aborted) setResult({ order, file: null })
    })
    return () => controller.abort()
  }, [order])
  const current = result?.order === order ? result : undefined
  return {
    file: order?.proofUrl && order.proofRevision ? current?.file : null,
    reviewed: !!current?.Front && !!current.Back,
    onDisplay,
  }
}

export function OrderProof({ file, retry, onDisplay }: {
  file: Proof | null | undefined
  retry: () => void
  onDisplay: (pdf: Blob, side: 'Front' | 'Back') => void
}) {
  if (file === undefined) return <p role="status">Checking your proof…</p>
  if (!file) {
    return (
      <div role="alert" className="space-y-2">
        <p>We could not verify this proof. Reload it or contact support before approving.</p>
        <Button variant="outline" onClick={retry}>Reload proof</Button>
      </div>
    )
  }
  return (
    <div className="space-y-3">
      <div className="flex h-[min(60dvh,440px)] min-h-56 overflow-hidden rounded-lg border bg-muted">
        <PdfProof key={file.download} pdf={file.pdf} retry={retry} onDisplay={onDisplay} />
      </div>
      <Button asChild variant="outline" size="sm">
        <a href={file.download} download="order-proof.pdf"><Download /> Download PDF</a>
      </Button>
    </div>
  )
}
