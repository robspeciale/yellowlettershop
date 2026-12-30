"use client"

import { useCallback, useEffect, useState } from "react"
import { Download, Loader2 } from "lucide-react"
import { z } from "zod"
import { textWarning } from "@/components/designer/text-review"
import { artworkMessage } from "@/lib/assets/artwork-limits"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import { RecipientPicker } from "@/components/designer/preview/recipient-picker"
import { PdfProof } from "@/components/designer/preview/pdf-proof"
import type { SampleChoice } from "@/lib/orders/sample-reference"
import type { CanvasSize, DesignerDocument } from "@/types/designer"
import type { OrderState } from "@/types/orders"
import { extractValidationJobId } from "@/lib/orders/validation-job"

import { previewLifetimeMs } from "@/lib/orders/preview-retention"

const stale = "Check the saved sender and reopen this design from the current order."
const expired = "This preview expired. Get a new preview to check your design."

interface PreviewModalProps {
  request: (path: string, options?: RequestInit) => Promise<Response>
  documentState: DesignerDocument
  canvasSize: CanvasSize
  orderState?: OrderState
  draftId?: string
  draftRevision?: string
  onClose: () => void
}

interface PreviewResult {
  pdf: Blob
  expiresAt: number
  pdfUrl: string
  widthIn: number
  heightIn: number
  dpi: number
}

const changed = "Check the current recipient and reopen the preview."

export function PreviewModal(props: PreviewModalProps) {
  const { draftId, draftRevision, orderState } = props
  const orderJob = orderState ? extractValidationJobId({ ...orderState }) : draftId || draftRevision ? null : undefined
  const sender = orderState?.designAndContent?.contactCard ?? orderState?.contactCard
  const key = JSON.stringify([draftId, draftRevision, orderJob, !!orderState, sender?.contactCardId,
    props.documentState.designId, props.documentState.updatedAt])
  return <Preview key={key} {...props} orderJob={orderJob} />
}

function Preview({ documentState, orderState, draftId, draftRevision, onClose, request, orderJob }:
  PreviewModalProps & { orderJob?: string | null }) {
  const selection = orderState?.designAndContent?.contactCard ?? orderState?.contactCard
  const [checking, setChecking] = useState(false)
  // undefined means the picker is still loading. null is an unpersonalized proof.
  const [recipient, setRecipient] = useState<SampleChoice | null>()
  const [result, setResult] = useState<PreviewResult | null>(null)
  const [error, setError] = useState<string | null>(null)
  const [attempt, setAttempt] = useState(0)
  const [blocked, setBlocked] = useState(false)
  const [choosing, setChoosing] = useState(false)
  const select = useCallback((value: SampleChoice | null | undefined, choose = false) => {
    setBlocked(false)
    setChoosing(choose)
    setChecking(false)
    setResult(null)
    setError(null)
    setRecipient(value)
  }, [])
  const pause = useCallback((message = changed) => {
    setBlocked(true)
    setChoosing(false)
    setRecipient(undefined)
    setChecking(false)
    setResult(null)
    setError(message)
  }, [])
  const retry = () => {
    setBlocked(false)
    setAttempt((value) => value + 1)
  }

  useEffect(() => {
    if (blocked) return
    setResult(null)
    setChecking(false)
    setError(null)
    if (recipient === undefined) return
    const controller = new AbortController()
    const { signal } = controller
    async function generate() {
      const expiresAt = Date.now() + previewLifetimeMs
      if (selection && (!draftId || !draftRevision || !selection.contactCardId)) {
        setError(stale)
        return
      }
      const res = await request("/api/design/preview", {
        signal,
        method: "POST",
        headers: {
          "Content-Type": "application/json",
        },
        body: JSON.stringify({
          designState: documentState,
          formatId: documentState.formatId,
          orientation: documentState.orientation,
          recipient: recipient?.recipient,
          draft: selection ? { draftId, revision: draftRevision, senderId: selection.contactCardId } : undefined,
          addCropMarks: true,
        }),
      })
      signal.throwIfAborted()
      if (res.status === 409) {
        pause(recipient ? changed : stale)
        return
      }
      const json = await res.json()
      signal.throwIfAborted()
      if (res.status === 400) {
        const repair = json?.error === artworkMessage ? artworkMessage : textWarning(json?.error)
        if (repair) return setError(repair)
      }
      const id = z.string().uuid().safeParse(json.previewId)
      if (!res.ok || !id.success || json.pdfUrl !== "/api/design/preview?id=" + id.data ||
          ![json.widthIn, json.heightIn, json.dpi].every(Number.isFinite)) {
        throw new Error("Preview generation failed")
      }
      const response = await request(json.pdfUrl, {
        signal, mode: "same-origin", redirect: "error", cache: "no-store", referrerPolicy: "no-referrer",
      })
      if (!response.ok) throw new Error("Proof unavailable")
      const pdf = await response.blob()
      signal.throwIfAborted()
      if (!pdf.size || pdf.type.split(";")[0] !== "application/pdf") throw new Error("Invalid PDF")
      // Render the bytes here, but recheck the session and expiry on every download.
      if (Date.now() >= expiresAt) return setError(expired)
      setResult({ pdf, expiresAt, pdfUrl: json.pdfUrl, widthIn: json.widthIn, heightIn: json.heightIn, dpi: json.dpi })
    }
    void generate().catch(() => {
      if (!signal.aborted) setError("We could not load the proof. Please try again.")
    })
    return () => controller.abort()
  }, [documentState, recipient, selection, draftId, draftRevision, request, attempt, blocked, pause])

  useEffect(() => {
    if (!result) return
    const { pdfUrl, expiresAt } = result
    let pending: AbortController | undefined
    const close = (reason: string) => {
      pending?.abort()
      setChecking(false)
      setResult(null)
      setError(reason)
    }
    const timer = window.setTimeout(() => close(expired), Math.max(0, expiresAt - Date.now()))
    const check = async () => {
      if (document.hidden) return
      if (Date.now() >= expiresAt) return close(expired)
      if (!selection && !recipient) return
      pending?.abort()
      pending = new AbortController()
      const { signal } = pending
      setChecking(true)
      try {
        const response = await request(pdfUrl, { signal, referrerPolicy: "no-referrer" })
        const file = response.ok && await response.blob()
        if (signal.aborted) return
        if (!file || !file.size || file.type.split(";")[0] !== "application/pdf") {
          return pause(recipient ? changed : stale)
        }
        if (Date.now() >= expiresAt) return close(expired)
        setChecking(false)
      } catch {
        if (!signal.aborted) pause(recipient ? changed : stale)
      }
    }
    window.addEventListener("focus", check)
    document.addEventListener("visibilitychange", check)
    return () => {
      pending?.abort()
      window.clearTimeout(timer)
      window.removeEventListener("focus", check)
      document.removeEventListener("visibilitychange", check)
    }
  }, [result, request, selection, recipient, pause])

  return (
    <Dialog open onOpenChange={(open) => (!open ? onClose() : undefined)}>
      <DialogContent className="max-h-[92dvh] max-w-5xl overflow-auto p-3 sm:p-6">
        <DialogHeader>
          <DialogTitle>Design Preview</DialogTitle>
          <DialogDescription>Check both sides of this sample. {selection
            ? "It uses your saved sender. Review the final order proof separately."
            : "Select a recipient to preview their details."}</DialogDescription>
        </DialogHeader>
        <div className="grid min-w-0 gap-4 md:grid-cols-[260px_minmax(0,1fr)]">
          <div className="min-w-0 rounded-lg bg-card p-3">
            <RecipientPicker held={blocked} request={request} orderJob={orderJob} draftId={draftId} revision={draftRevision}
              selectedId={recipient?.recipient.fingerprint} onSelect={select} onUnavailable={pause} />
          </div>
          <div className="order-first min-w-0 space-y-2 md:order-none">
            <div className="flex h-[min(60dvh,520px)] min-h-56 items-center justify-center overflow-hidden rounded-lg border bg-muted">
              {choosing && !error && <p role="status">Select a recipient to make a new preview.</p>}
              {!choosing && !result && !error && (
                <div role="status" className="flex items-center gap-2 text-sm text-muted-foreground">
                  <Loader2 className="h-4 w-4 animate-spin" /> Rendering print proof…
                </div>
              )}
              {error && (
                <div role="alert" className="space-y-2 text-center text-sm text-destructive">
                  <p>{error}</p>
                  <Button type="button" variant="outline" size="sm" onClick={error === artworkMessage || textWarning(error) ? onClose : retry}>
                    {error === artworkMessage || textWarning(error) ? "Return to design" : "Retry"}
                  </Button>
                </div>
              )}
              {checking && <p role="status">{recipient ? "Checking this recipient…" : "Checking the saved sender…"}</p>}
              {result && !checking && <PdfProof key={result.pdfUrl} pdf={result.pdf} retry={retry} />}
            </div>
            {result && !checking && (
              <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-muted-foreground">
                <span>
                  {result.widthIn.toFixed(2)}″ × {result.heightIn.toFixed(2)}″ @ {result.dpi} DPI · front + back · RGB
                </span>
                <a href={result.pdfUrl} download="design-proof.pdf" className="inline-flex items-center gap-1 font-medium text-foreground hover:underline">
                  <Download className="h-3.5 w-3.5" /> Download PDF
                </a>
              </div>
            )}
          </div>
        </div>
      </DialogContent>
    </Dialog>
  )
}
