import { degrees, rgb, PDFPage, PDFName, PDFRawStream } from 'pdf-lib'
import type { TableDesignElement } from '@/types/designer'
import { DESIGN_PPI } from '@/components/designer/mail-spec'
import { gridPath, tableCell, tableStyle } from '@/components/designer/table-layout'
import { mergeProofText } from '@/components/designer/text-layout'
import { TextReview } from '@/components/designer/text-review'
import type { TokenContext } from '@/components/designer/tokens/recipient-map'
import { hexToRgb01 } from './colors'
import type { DrawCopy } from './pdf-text'
import { pdfAngleFromCss, rotateAbout } from './transform'

const scale = 72 / DESIGN_PPI

function color(value: string) {
  const { r, g, b } = hexToRgb01(value)
  return rgb(r, g, b)
}

// checkTable has checked the entire rotated frame before any page is drawn.
export async function drawTable(
  page: PDFPage, inset: number, item: TableDesignElement, ctx: TokenContext, draw: DrawCopy,
) {
  const x = inset + item.x * scale, top = page.getHeight() - inset - item.y * scale
  const width = item.width * scale, height = item.height * scale
  const center = { x: x + width / 2, y: top - height / 2 }
  const angle = pdfAngleFromCss((item.rotation ?? 0) % 360)
  const rotate = degrees(angle), opacity = item.opacity ?? 1
  if (opacity < 1) {
    // Match the editor's parent opacity. A faded fill underneath equally
    // faded lettering would lighten the header again on dark stock.
    const layer = PDFPage.create(page.doc)
    const { context } = page.doc
    try {
      layer.setSize(width, height)
      await drawTable(layer, 0, { ...item, x: 0, y: 0, opacity: 1, rotation: 0 }, ctx, draw)
      const group = await page.doc.embedPage(layer)
      await group.embed()
      const stream = context.lookup(group.ref)
      if (!(stream instanceof PDFRawStream)) throw new TextReview('table')
      stream.dict.set(PDFName.of('Group'), context.obj({ Type: 'Group', S: 'Transparency', I: true, K: false }))
      page.drawPage(group, {
        ...rotateAbout({ x, y: top - height }, center, angle), rotate, opacity,
      })
    } finally {
      // This scratch page was never a page of the customer's document.
      context.delete(layer.ref)
    }
    return
  }
  if (item.headerRow) {
    const h = height / item.rows
    page.drawRectangle({
      ...rotateAbout({ x, y: top - h }, center, angle),
      width, height: h, color: color(tableStyle.header), rotate, opacity,
    })
  }
  page.drawSvgPath(gridPath(item), {
    ...rotateAbout({ x, y: top }, center, angle), scale, rotate,
    borderWidth: 1, borderColor: color(tableStyle.grid), borderOpacity: opacity,
  })
  for (let r = 0; r < item.rows; r++) for (let c = 0; c < item.columns; c++) {
    const cell = tableCell(item, r, c)
    try {
      await draw(page, inset, cell, mergeProofText(cell.content, ctx))
    } catch (error) {
      if (error instanceof TextReview && error.reason === 'fit') throw new TextReview('cell')
      throw error
    }
  }
}
