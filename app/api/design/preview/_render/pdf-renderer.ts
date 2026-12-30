import {
  PDFDocument, StandardFonts, clip, degrees, endPath, popGraphicsState, pushGraphicsState, rectangle, rgb,
  type PDFDocument as PDFDoc, type PDFFont, type PDFPage,
} from "pdf-lib"
import { markProtectedPreview, markRecipientPreview } from "@/lib/assets/preview-marker"
import type { ProofArtwork } from "@/lib/assets/proof-artwork"
import { imageLimits } from "@/lib/assets/artwork-limits"
import { ArtworkReview } from "@/lib/assets/artwork-bytes"
import { checkBackgrounds, proofImages, type DrawImage } from "./pdf-images"
import fontkit from "@pdf-lib/fontkit"
import { rectsOverlap } from "@/components/designer/postage"
import { mergeProofText, textFootprint } from "@/components/designer/text-layout"
import { TextReview } from "@/components/designer/text-review"
import { proofText, type DrawCopy } from "./pdf-text"
import { checkTable, tableStyle } from "@/components/designer/table-layout"
import { drawTable } from "./pdf-table"
import QRCode from "qrcode"
import { MAIL_FORMATS, canvasSizePx, specRectsPx, DESIGN_PPI, type MailFormatId, type MailOrientation } from "@/components/designer/mail-spec"
import { qrFrame, qrMargin, qrSymbol } from "@/components/designer/qr-layout"
import { layerCovers } from "@/components/designer/layer-coverage"
import type { TokenContext } from "@/components/designer/tokens/recipient-map"
import type { DesignElement, DesignerDocument, DesignerPage, PageBackground } from "@/types/designer"
import { hexToRgb01 } from "@/app/api/design/preview/_render/colors"
import { pdfAngleFromCss, rotateAbout, type Pt } from "@/app/api/design/preview/_render/transform"

const PT_PER_IN = 72
const PX_TO_PT = PT_PER_IN / DESIGN_PPI

function col(hex: string) {
  const c = hexToRgb01(hex)
  return rgb(c.r, c.g, c.b)
}

interface FontSet {
  sans: PDFFont
  sansBold: PDFFont
  sansItalic: PDFFont
  serif: PDFFont
  mono: PDFFont
}

function pickFont(fonts: FontSet, family: string | undefined, bold: boolean, italic: boolean): PDFFont {
  const f = (family ?? "").toLowerCase()
  if (f.includes("times") || f.includes("georgia") || f.includes("serif")) return fonts.serif
  if (f.includes("courier") || f.includes("mono")) return fonts.mono
  if (f.includes("hand") || italic) return fonts.sansItalic
  return bold ? fonts.sansBold : fonts.sans
}

async function drawElement(
  pdf: PDFDoc,
  page: PDFPage,
  element: DesignElement,
  ctx: TokenContext,
  geom: { trimInset: number; mediaH: number; staticCopy: boolean },
  fonts: FontSet,
  drawImage: DrawImage,
  drawCopy: DrawCopy,
) {
  const x = geom.trimInset + element.x * PX_TO_PT
  const w = element.width * PX_TO_PT
  const h = element.height * PX_TO_PT
  const yBottom = geom.mediaH - geom.trimInset - (element.y + element.height) * PX_TO_PT

  // Element rotation (CSS clockwise, about the box center) + opacity. Both are
  // no-ops when unset, so unrotated/opaque elements render exactly as before.
  const opacity = element.opacity ?? 1
  const a = pdfAngleFromCss(element.rotation) // pdf-lib angle (CCW, y-up)
  const center: Pt = { x: x + w / 2, y: yBottom + h / 2 }
  const rot = a ? { rotate: degrees(a) } : {}
  // Move a primitive's draw anchor so that, once pdf-lib spins it about that
  // anchor by `a`, its body pivots around the box center instead of a corner.
  const anchor = (px: number, py: number): Pt => rotateAbout({ x: px, y: py }, center, a)

  if (element.type === "graphic") {
    const fill = col(element.fill)
    if (element.shape === "circle") {
      // Ellipse anchor IS the box center, so it pivots about itself.
      page.drawEllipse({ x: center.x, y: center.y, xScale: w / 2, yScale: h / 2, color: fill, opacity, ...rot })
    } else if (element.shape === "line") {
      const thickness = Math.max(1, (element.strokeWidth ?? 4) * PX_TO_PT)
      // drawLine has no rotate option; rotate both endpoints about the center.
      const s = anchor(x, yBottom + h / 2)
      const e = anchor(x + w, yBottom + h / 2)
      page.drawLine({ start: s, end: e, thickness, color: col(element.stroke ?? element.fill), opacity })
    } else {
      const p = anchor(x, yBottom)
      page.drawRectangle({
        x: p.x, y: p.y, width: w, height: h, color: fill, opacity,
        borderColor: element.strokeWidth ? col(element.stroke ?? element.fill) : undefined,
        borderWidth: element.strokeWidth ? element.strokeWidth * PX_TO_PT : undefined,
        borderOpacity: element.strokeWidth ? opacity : undefined,
        ...rot,
      })
    }
    return
  }

  if (element.type === "text") {
    const text = mergeProofText(element.content, ctx)
    if (!text.trim()) return
    if (!geom.staticCopy) return drawCopy(page, geom.trimInset, element, text)

    // Preserve the existing static 4 x 6 layout and its exact comparison bytes.
    const size = element.fontSize * PX_TO_PT
    const bold = element.fontWeight === "bold" || (typeof element.fontWeight === "number" && element.fontWeight >= 600)
    const font = pickFont(fonts, element.fontFamily, bold, element.fontStyle === "italic")
    const padding = 4 * PX_TO_PT
    const advance = /[\r\n]/.test(text) ? Infinity : Array.from(text).reduce((n, ch) => n + font.widthOfTextAtSize(ch, size), 0)
    const singleLine = advance <= w - 2 * padding
    const offset = element.textAlign === "center" ? (w - advance) / 2 :
      element.textAlign === "right" ? w - advance - padding : padding
    const p = singleLine
      ? anchor(x + offset, yBottom + (h - font.heightAtSize(size, { descender: false })) / 2)
      : anchor(x + 2, geom.mediaH - geom.trimInset - element.y * PX_TO_PT - size)
    page.drawText(text, {
      x: p.x,
      y: p.y,
      size,
      font,
      color: col(element.color ?? "#111827"),
      maxWidth: w,
      lineHeight: size * (element.lineHeight ?? 1.2),
      opacity,
      ...rot,
    })
    return
  }

  if (element.type === "image") {
    await drawImage(page, element, { x, y: yBottom, width: w, height: h }, a, opacity, "contain")
    return
  }

  if (element.type === "qr") {
    try {
      const code = qrSymbol(element, ctx)
      if (code.pending) throw new ArtworkReview()
      const png = await QRCode.toBuffer(code.content, {
        margin: qrMargin, scale: 6, color: { dark: code.dark, light: code.light },
        errorCorrectionLevel: "M", version: code.encoded.version, maskPattern: code.encoded.maskPattern,
      })
      const embedded = await pdf.embedPng(Uint8Array.from(png))
      const side = Math.min(w, h)
      const p = anchor(center.x - side / 2, center.y - side / 2)
      page.drawImage(embedded, { x: p.x, y: p.y, width: side, height: side, opacity, ...rot })
    } catch {
      throw new ArtworkReview()
    }
    return
  }

  if (element.type === "table") return drawTable(page, geom.trimInset, element, ctx, drawCopy)
}

function drawCropMarks(page: PDFPage, trimInset: number, gap: number, length: number) {
  const { width, height } = page.getSize()
  const mark = rgb(0, 0, 0)
  for (const y of [trimInset, height - trimInset]) {
    const sy = y < height / 2 ? -1 : 1
    for (const x of [trimInset, width - trimInset]) {
      const sx = x < width / 2 ? -1 : 1
      const leftOrRight = x + sx * gap
      const bottomOrTop = y + sy * gap
      page.drawLine({ start: { x: leftOrRight, y }, end: { x: leftOrRight + sx * length, y }, thickness: 0.5, color: mark })
      page.drawLine({ start: { x, y: bottomOrTop }, end: { x, y: bottomOrTop + sy * length }, thickness: 0.5, color: mark })
    }
  }
}

async function drawBackground(drawImage: DrawImage, page: PDFPage, bg: PageBackground | undefined) {
  if (!bg) return
  const bounds = page.getBleedBox()
  if (bg.color) page.drawRectangle({ ...bounds, color: col(bg.color) })
  if (bg.image !== undefined) {
    if (!bg.image) throw new ArtworkReview()
    await drawImage(page, bg.image, bounds, 0, bg.image.opacity ?? 1, "cover")
  }
}

export async function renderDesignPreview(
  doc: DesignerDocument,
  ctx: TokenContext,
  formatId: MailFormatId,
  orientation: MailOrientation,
  opts?: { addCropMarks?: boolean; artwork?: ProofArtwork; personalizedSample?: boolean },
) {
  checkBackgrounds(doc.backgrounds)
  let placements = 0, tableCells = 0
  const trim = canvasSizePx(formatId, orientation)
  const areas = specRectsPx(formatId, orientation).reservedBack
  for (const side of ["front", "back"] as const) {
    if (doc.backgrounds?.[side]?.image !== undefined) placements++
    const postage = doc.pages[side].filter(item => item?.type === "postage" && !item.hidden)
    for (const item of doc.pages[side]) {
      if (!item || !["text", "graphic", "table", "postage", "image", "qr"].includes(item.type) ||
          (item.type !== "image" && ("src" in item || "assetId" in item || "sourceUrl" in item))) {
        throw new ArtworkReview()
      }
      if ((item.type === "text" || item.type === "table") && item.hidden !== undefined && typeof item.hidden !== "boolean") {
        throw new TextReview("visibility")
      }
      if (item.type === "table" && !item.hidden) {
        const box = checkTable(item, { w: trim.width, h: trim.height })
        if ((side === "back" && areas?.some(area => rectsOverlap(area, box))) ||
            postage.some(stamp => rectsOverlap(stamp, box))) throw new TextReview("mailing")
        if (layerCovers(item, doc.pages[side])) throw new TextReview("covered")
        tableCells += item.rows * item.columns
        if (tableCells > 2 * tableStyle.maxCells) throw new TextReview("table")
      }
      if (item.type !== "image" && item.type !== "qr") continue
      if (item.hidden === true) continue
      if ((item.hidden !== undefined && item.hidden !== false) ||
          ![item.x, item.y, item.width, item.height, item.rotation ?? 0, item.opacity ?? 1].every(Number.isFinite)) {
        throw new ArtworkReview()
      }
      if (item.type === "qr") {
        try {
          const area = qrFrame(item, { w: trim.width, h: trim.height })
          if ((side === "back" && areas?.some(zone => rectsOverlap(zone, area))) ||
              postage.some(stamp => rectsOverlap(textFootprint(stamp), area)) ||
              layerCovers(item, doc.pages[side], area)) throw new ArtworkReview()
        } catch {
          throw new ArtworkReview()
        }
      }
      placements++
    }
  }
  if (placements > imageLimits.placements) throw new ArtworkReview()
  const bleedIn = MAIL_FORMATS[formatId].bleedIn
  const bleedPt = bleedIn * PT_PER_IN
  const postcard = formatId === "postcard_4x6" && orientation === "landscape"
  const withMarks = opts?.addCropMarks !== false
  // Redstone's marked 7 x 5 inch sheet adds a 3/8 inch margin outside each bleed edge.
  const margin = postcard && withMarks ? 0.375 * PT_PER_IN : 0
  const trimInset = margin + bleedPt
  const bleedW = (trim.width / DESIGN_PPI + 2 * bleedIn) * PT_PER_IN
  const bleedH = (trim.height / DESIGN_PPI + 2 * bleedIn) * PT_PER_IN
  const mediaW = bleedW + 2 * margin
  const mediaH = bleedH + 2 * margin
  // Identical postcard inputs must reproduce the same review file even across retries.
  const pdf = await PDFDocument.create({ updateMetadata: !postcard })
  pdf.registerFontkit(fontkit)
  const drawImage = proofImages(pdf, opts?.artwork)
  const fonts: FontSet = {
    sans: await pdf.embedFont(StandardFonts.Helvetica),
    sansBold: await pdf.embedFont(StandardFonts.HelveticaBold),
    sansItalic: await pdf.embedFont(StandardFonts.HelveticaOblique),
    serif: await pdf.embedFont(StandardFonts.TimesRoman),
    mono: await pdf.embedFont(StandardFonts.Courier),
  }

  const drawCopy = proofText(pdf, Object.values(fonts))
  const reserved = !postcard && areas
  for (const pageName of ["front", "back"] as DesignerPage[]) {
    const page = pdf.addPage([mediaW, mediaH])
    if (formatId === "postcard_4x6") {
      page.setBleedBox(margin, margin, bleedW, bleedH)
      page.setTrimBox(trimInset, trimInset, trim.width * PX_TO_PT, trim.height * PX_TO_PT)
    }
    // Keep oversized or rotated artwork out of the printer's marks.
    if (margin) page.pushOperators(pushGraphicsState(), rectangle(margin, margin, bleedW, bleedH), clip(), endPath())
    await drawBackground(drawImage, page, doc.backgrounds?.[pageName])
    const elements = [...doc.pages[pageName]].filter((el) => !el.hidden).sort((a, b) => a.zIndex - b.zIndex)
    let staticCopy = postcard
    for (const element of elements) {
      if (pageName === "back" && reserved && element.type === "text" &&
          reserved.some(area => rectsOverlap(area, textFootprint(element)))) throw new TextReview("mailing")
      // Keep copy above a QR code or table inside its measured frame.
      if (element.type === "qr" || element.type === "table") staticCopy = false
      await drawElement(pdf, page, element, ctx, { trimInset, mediaH, staticCopy }, fonts, drawImage, drawCopy)
    }
    if (margin) page.pushOperators(popGraphicsState())
    if (withMarks) drawCropMarks(page, trimInset, postcard ? bleedPt : 0, postcard ? 14.17 : 9)
  }

  // Report the sheet the viewer opens, including any space outside the bleed for marks.
  const { width, height } = pdf.getPage(0).getMediaBox()
  if (opts?.personalizedSample) markRecipientPreview(pdf)
  if (opts?.artwork?.publications && opts.artwork.references().length) markProtectedPreview(pdf)
  const bytes = await pdf.save()
  await opts?.artwork?.verify()
  return {
    bytes,
    pageCount: pdf.getPageCount(),
    widthIn: width / PT_PER_IN,
    heightIn: height / PT_PER_IN,
  }
}

export async function renderDesignToPdf(...args: Parameters<typeof renderDesignPreview>): Promise<Uint8Array> {
  return (await renderDesignPreview(...args)).bytes
}
