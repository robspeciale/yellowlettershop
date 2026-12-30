import { postcardTextHeight, type RectPx, type SpecRects } from "@/components/designer/mail-spec"
import { resolveFieldKey } from "@/components/designer/tokens/token-engine"
import { checkProofFields, checkTextFrame, checkTextStyle, layoutText, textFootprint } from "@/components/designer/text-layout"
import { TextReview, textMessages } from "@/components/designer/text-review"
import { checkTable, tableCell } from "@/components/designer/table-layout"
import { layerCovers, needsMeasuredCopy } from "@/components/designer/layer-coverage"
import { qrFrame, qrSymbol, QrReview } from "@/components/designer/qr-layout"
import { checkedImage, isPlaceholder } from "@/components/designer/checked-image"
import { rectsOverlap } from "@/components/designer/postage"
import type { DesignElement, DesignerPage, PageBackground } from "@/types/designer"

export type PreflightSeverity = "error" | "warning"

export interface PreflightIssue {
  elementId?: string
  label: string
  message: string
  severity: PreflightSeverity
  rule: string
}

export interface PreflightContext {
  activePage?: DesignerPage
  specRects?: SpecRects
  naturalSizes?: Record<string, { w: number; h: number }>
  knownTokens?: Set<string>
  // Editor display only. The PDF service checks the original independently.
  resolveImage?: typeof checkedImage
  waiting?: (source: Parameters<typeof checkedImage>[0]) => string | undefined
  background?: PageBackground
  backgroundPixels?: { w: number; h: number }
}

// Canonical tokens the renderer can resolve (matches recipient-map).
const DEFAULT_KNOWN = new Set([
  "first_name", "last_name", "full_name", "address_line_1", "address_line_2",
  "mailing_address", "city", "state", "zip_code",
  "company", "email", "phone", "sender_first", "sender_last",
  "sender_phone", "sender_company", "sender_email",
])

const PRINT_SCALE = 3 // 300 DPI / DESIGN_PPI(100)

function validOpacity(value?: number) {
  return value === undefined || (Number.isFinite(value) && value > 0 && value <= 1)
}

function box(el: Pick<DesignElement, "x" | "y" | "width" | "height">): RectPx {
  return { x: el.x, y: el.y, w: el.width, h: el.height }
}
function inside(inner: RectPx, outer: RectPx): boolean {
  return (
    inner.x >= outer.x &&
    inner.y >= outer.y &&
    inner.x + inner.w <= outer.x + outer.w &&
    inner.y + inner.h <= outer.y + outer.h
  )
}

export function runPreflight(elements: DesignElement[], ctx: PreflightContext): PreflightIssue[] {
  const issues: PreflightIssue[] = []
  const known = ctx.knownTokens ?? DEFAULT_KNOWN
  const resolve = ctx.resolveImage ?? checkedImage
  const backdrop = ctx.background?.image
  const pilot = ctx.specRects?.textMetrics === "postcard_4x6"
  if (pilot && (backdrop || elements.some(el => !el.hidden && el.type === "image"))) {
    issues.push({
      rule: "postcard-image-review", label: "Print review", severity: "error",
      message: "Images are for previews only. The current 4 x 6 print check accepts text and simple shapes on solid backgrounds.",
    })
  }
  if (ctx.activePage === "back") {
    if (pilot && (backdrop || (ctx.background?.color ?? "#ffffff").toLowerCase() !== "#ffffff")) {
      issues.push({
        rule: "postcard-back", label: "Address side", severity: "error",
        message: "Keep the address side white. Remove any background image.",
      })
    } else if (backdrop && ctx.specRects?.reservedBack?.length) {
      issues.push({
        rule: "background-mailing-area", label: "Address side", severity: "warning",
        message: "Check that the background leaves the mailing area clear.",
      })
    }
  }
  const pixels = ctx.backgroundPixels
  const bleed = ctx.specRects?.bleed
  if (backdrop && pixels && bleed) {
    const ratio = backdrop.fit === "contain" ? Math.min : Math.max
    if (ratio(bleed.w / pixels.w, bleed.h / pixels.h) * PRINT_SCALE > 1 / 0.66) {
      issues.push({
        rule: "background-resolution", label: "Background", severity: "warning",
        message: "The background may look blurry at this print size. Check it at full size.",
      })
    }
  }
  if (backdrop && !validOpacity(backdrop.opacity)) {
    issues.push({
      rule: "background-opacity", label: "Background", severity: "error",
      message: "Increase the background image opacity or remove it before viewing the proof.",
    })
  }
  if (backdrop && !resolve(backdrop)) {
    issues.push({
      rule: "background-unavailable", label: "Background", severity: "error",
      message: ctx.waiting?.(backdrop) ?? "The background image is unavailable. Replace it or remove it.",
    })
  }

  for (const el of elements) {
    if (el.hidden === true || (el.hidden && el.type !== "table" && el.type !== "qr")) continue
    const label = el.name || el.type
    const add = (severity: PreflightSeverity, rule: string, message: string) =>
      issues.push({ elementId: el.id, label, message, severity, rule })

    if ((el.type === "image" || el.type === "qr") && !validOpacity(el.opacity)) {
      add("error", "image-opacity", "Set the opacity above zero or remove the image before viewing the proof.")
    }
    if (el.type === "image") {
      if (isPlaceholder(el.src)) add("error", "placeholder", "Replace the placeholder before viewing the proof.")
      else if (!resolve(el)) add("error", "image-unavailable", ctx.waiting?.(el) ?? "This image is unavailable. Replace it or remove it.")
    }
    let footprint = (el.type === "text" || el.type === "table") && el.rotation ? textFootprint(el) : el
    if (el.type === "qr") {
      if (pilot) add("error", "postcard-qr-review", "QR codes are for preview only on a 4 x 6 postcard. Use static text and simple shapes for print.")
      try {
        footprint = qrFrame(el, ctx.specRects?.trim)
        if (layerCovers(el, elements, footprint)) add("error", "qr-covered", new QrReview("covered").message)
        if (elements.some(other => other.type === "postage" && !other.hidden && rectsOverlap(textFootprint(other), footprint))) {
          add("error", "qr-postage", new QrReview("postage").message)
        }
        const symbol = qrSymbol(el)
        if (symbol.pending) {
          if (symbol.fields.some(field => !known.has(resolveFieldKey(field)))) throw new QrReview("value")
          add("warning", "qr-merge", symbol.message)
        }
      } catch (error) {
        if (!(error instanceof QrReview)) throw error
        add("error", "qr-" + error.issue, error.message)
      }
    }
    if (el.type === "table") {
      if (pilot) add("error", "postcard-table-review", "Tables are for preview only on a 4 x 6 postcard. Use static text and simple shapes for print.")
      try {
        if (el.hidden !== undefined && el.hidden !== false) throw new TextReview("visibility")
        const bounds = checkTable(el, ctx.specRects?.trim)
        if (layerCovers(el, elements)) add("error", "table-covered", textMessages.covered)
        if (elements.some(item => item.type === "postage" && !item.hidden && rectsOverlap(item, bounds))) {
          add("error", "table-postage", "Move the table clear of the postage area.")
        }
        let review = false
        for (let r = 0; r < el.rows; r++) for (let c = 0; c < el.columns; c++) {
          const cell = tableCell(el, r, c)
          const fields = checkProofFields(cell.content)
          if (fields.some(field => !known.has(resolveFieldKey(field)))) throw new TextReview("field")
          if (fields.length) review = true
          // The recipient is unknown here. Even a blank cell needs one line.
          layoutText(cell, fields.length ? "" : cell.content)
        }
        if (review) add("warning", "merge-review", "Check the table with each recipient. Line lengths can change.")
      } catch (error) {
        if (!(error instanceof TextReview)) throw error
        const reason = error.reason === "fit" ? "cell" : error.reason
        add("error", reason === "table" ? "table-structure" : "table-" + reason, textMessages[reason])
        continue
      }
    }
    if (el.type === "text" && typeof el.content !== "string") {
      add("error", "text-field", "Check the text and personalization fields before previewing.")
      continue
    }
    if (el.type === "text" && !el.content.trim()) {
      add("warning", "empty-text", `${label} has no text.`)
    }
    if (el.type === "text") {
      if (el.fontSize < 6) add("error", "tiny-font", `${label} font is too small to print.`)
      else if (el.fontSize < 8) add("warning", "tiny-font", `${label} font may be too small to print.`)
      if (ctx.specRects?.textMetrics === 'postcard_4x6' && el.height < postcardTextHeight(el)) {
        add("error", "postcard-text-height", `Make the ${label} box taller or reduce the font size to keep printed text inside it.`)
      }
      if (el.content.trim()) {
        try {
          const fields = checkProofFields(el.content)
          for (const field of fields) {
            if (!known.has(resolveFieldKey(field))) {
              add("error", "unknown-token", `Unknown personalization field {{${field}}}.`)
            }
          }
          if (!pilot || needsMeasuredCopy(el, elements)) {
            checkTextStyle(el)
            if (fields.length) {
              add("warning", "merge-review", "Check the text with each recipient. Line lengths can change.")
            } else {
              const layout = layoutText(el, el.content)
              if (ctx.specRects) checkTextFrame(el, layout.lines, ctx.specRects.trim.w, ctx.specRects.trim.h)
            }
          }
        } catch (error) {
          if (!(error instanceof TextReview)) throw error
          add("error", "text-" + error.reason, error.message)
        }
      }
    }
    if (
      el.type === "image" &&
      !isPlaceholder(el.src) &&
      ctx.naturalSizes?.[el.id]
    ) {
      const nat = ctx.naturalSizes[el.id]
      const ratio = el.fit === "cover" ? Math.max : Math.min
      if (ratio(el.width / nat.w, el.height / nat.h) * PRINT_SCALE > 1 / 0.66) {
        add("error", "low-dpi", `${label} is too low-resolution for print (needs ~300 DPI at this size).`)
      }
    }
    if (ctx.specRects) {
      const r = box(footprint)
      if (!inside(r, ctx.specRects.safe)) {
        add("warning", "out-of-safe", `${label} is outside the safe area and may be trimmed.`)
      }
      if (ctx.activePage === "back") {
        const zone = ctx.specRects.reservedBack?.find(area => rectsOverlap(area, footprint))
        if (zone) add("error", "mailing-area", `Move ${label} clear of the ${zone.area} area.`)
      }
    }
  }
  return issues
}
