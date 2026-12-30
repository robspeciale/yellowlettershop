import { degrees, rgb, type PDFDocument, type PDFFont, type PDFPage } from 'pdf-lib'
import { DESIGN_PPI } from '@/components/designer/mail-spec'
import { checkTextFrame, layoutText } from '@/components/designer/text-layout'
import type { TextDesignElement } from '@/types/designer'
import { hexToRgb01 } from './colors'
import { pdfAngleFromCss, rotateAbout } from './transform'

const scale = 72 / DESIGN_PPI

export type DrawCopy = ReturnType<typeof proofText>

// The PDF origin is at the bottom left. Layout uses the editor's top left.
// Rotate each baseline about the original frame, including on wrapped lines.
export function proofText(pdf: PDFDocument, stock: PDFFont[]) {
  const cache = new Map(stock.map(font => [font.name, font]))
  return async function draw(page: PDFPage, inset: number, item: TextDesignElement, text: string) {
    const { face, lines } = layoutText(item, text)
    let font = cache.get(face)
    if (!font) {
      font = await pdf.embedFont(face)
      cache.set(face, font)
    }
    const angle = pdfAngleFromCss(item.rotation)
    const x = inset + item.x * scale, top = page.getHeight() - inset - item.y * scale
    const width = item.width * scale, height = item.height * scale
    const center = { x: x + width / 2, y: top - height / 2 }
    const pivot = (u: number, v: number) => rotateAbout({ x: u, y: v }, center, angle)
    checkTextFrame(item, lines, (page.getWidth() - 2 * inset) / scale, (page.getHeight() - 2 * inset) / scale)
    const { r, g, b } = hexToRgb01(item.color ?? '#111827')
    for (const line of lines) {
      if (!line.copy) continue
      const start = pivot(x + line.x * scale, top - line.baseline * scale)
      page.drawText(line.copy, {
        ...start, size: item.fontSize * scale, font, color: rgb(r, g, b),
        opacity: item.opacity ?? 1, rotate: degrees(angle),
      })
    }
  }
}
