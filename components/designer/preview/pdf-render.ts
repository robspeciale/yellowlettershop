import type { PDFDocumentLoadingTask, RenderTask } from "pdfjs-dist"

export async function renderProof(
  pdf: Blob,
  canvases: [HTMLCanvasElement, HTMLCanvasElement],
  signal: AbortSignal,
) {
  const [{ openProof }, bytes] = await Promise.all([import("./pdf-engine"), pdf.arrayBuffer()])
  signal.throwIfAborted()
  const task: PDFDocumentLoadingTask = openProof(bytes)
  let render: RenderTask | undefined
  let cleanup: Promise<void> | undefined
  function release() {
    if (!cleanup) {
      render?.cancel()
      cleanup = task.destroy()
    }
    return cleanup
  }
  signal.addEventListener("abort", release, { once: true })
  try {
    const doc = await task.promise
    if (doc.numPages !== 2) throw new Error("Expected a two-sided proof")
    for (const [index, canvas] of canvases.entries()) {
      signal.throwIfAborted()
      const page = await doc.getPage(index + 1)
      signal.throwIfAborted()
      const size = page.getViewport({ scale: 1 })
      // Bound memory on phones, including when previewing a full letter.
      const viewport = page.getViewport({ scale: 1800 / Math.max(size.width, size.height) })
      canvas.width = Math.ceil(viewport.width)
      canvas.height = Math.ceil(viewport.height)
      render = page.render({ canvas, viewport })
      await render.promise
      render = undefined
    }
  } finally {
    signal.removeEventListener("abort", release)
    await release()
  }
}
