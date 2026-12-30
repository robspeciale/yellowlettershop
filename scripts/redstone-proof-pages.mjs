import { createRequire } from 'node:module'
import { dirname, join } from 'node:path'
import { getDocument, OPS, VerbosityLevel } from 'pdfjs-dist/legacy/build/pdf.mjs'

const pdfjs = dirname(createRequire(import.meta.url).resolve('pdfjs-dist/package.json'))
const resources = folder => join(pdfjs, folder) + '/'
const maxBytes = 10 * 1024 * 1024
const maxPagePixels = 4_000_000
const maxImagePixels = 8_000_000

function checkedBytes(bytes) {
  if (!(bytes instanceof Uint8Array) || bytes.length < 16 || bytes.length > maxBytes) {
    throw new Error('Expected PDF bytes up to 10 MiB.')
  }
  const input = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  // PDF.js can otherwise recover truncated files by guessing a new object table.
  const end = input.subarray(-1024).toString('latin1')
  const trailer = /startxref\s+(\d+)\s+%%EOF\s*$/.exec(end)
  const offset = Number(trailer?.[1])
  if (!/^%PDF-\d\.\d/.test(input.toString('latin1', 0, 8)) ||
      !Number.isSafeInteger(offset) || offset < 8 || offset >= input.length ||
      !/^(xref\b|\d+\s+\d+\s+obj\b)/.test(input.toString('latin1', offset, offset + 64))) {
    throw new Error('Invalid PDF header or cross-reference table.')
  }
  // PDF.js can transfer its input buffer. Keep the caller's original bytes intact.
  return Uint8Array.from(input)
}

function imageCount({ fnArray, argsArray }) {
  let count = 0
  for (const [index, op] of fnArray.entries()) {
    const args = argsArray[index]
    switch (op) {
      case OPS.paintImageXObject:
      case OPS.paintInlineImageXObject:
      case OPS.paintImageMaskXObject:
      case OPS.paintSolidColorImageMask:
        count++
        break
      case OPS.paintImageXObjectRepeat:
      case OPS.paintImageMaskXObjectRepeat:
        count += args.at(-1).length / 2
        break
      case OPS.paintImageMaskXObjectGroup:
        count += args[0].length
        break
      case OPS.paintInlineImageXObjectGroup:
        count += args[1].length
        break
    }
  }
  if (!Number.isSafeInteger(count)) throw new Error('Invalid PDF image group.')
  return count
}

async function textRuns(page) {
  const { items, styles } = await page.getTextContent({ disableNormalization: true })
  const runs = []
  for (const item of items) {
    // PDF.js inserts zero-height spaces between distant text boxes on the same line.
    // They carry no ink and cannot count as a new address line or changed artwork.
    if (!item.str || (item.height === 0 && !item.str.trim())) continue
    const { str: value, fontName, width, height, transform } = item
    const [, , , , x, y] = transform
    if (![x, y, width, height].every(Number.isFinite)) throw new Error('Invalid text geometry.')
    // Synthetic PDF.js font IDs change on every load. Compare the source name instead.
    const face = page.commonObjs.has(fontName) ? page.commonObjs.get(fontName) : null
    const font = face?.name || styles[fontName]?.fontFamily
    if (!font || face?.missingFile || face?.isInvalidPDFjsFont) throw new Error('Unresolved PDF font.')
    runs.push({ value, font, x, y, width, height })
  }
  return runs
}

async function decodePage(page, factory) {
  const viewport = page.getViewport({ scale: 144 / 72 })
  const width = Math.ceil(viewport.width)
  const height = Math.ceil(viewport.height)
  if (![width, height].every(n => Number.isSafeInteger(n) && n > 0 && n <= 4096) ||
      width * height > maxPagePixels || page.userUnit !== 1 || page.rotate !== 0) {
    throw new Error('Unsupported postcard page dimensions or rotation.')
  }
  const target = factory.create(width, height)
  try {
    const ops = await page.getOperatorList()
    const images = imageCount(ops)
    const text = await textRuns(page)
    await page.render({ canvasContext: target.context, viewport, background: 'white' }).promise
    const rgba = target.context.getImageData(0, 0, width, height).data
    const pixels = new Uint8Array(rgba.buffer, rgba.byteOffset, rgba.byteLength)
    return { width, height, pixels, text, images }
  } finally {
    factory.destroy(target)
    page.cleanup()
  }
}

/** Offline, 144 dpi RGBA. Text uses the original PDF baseline in points from the lower left. */
export async function decodeProofPages(bytes) {
  const task = getDocument({
    data: checkedBytes(bytes),
    standardFontDataUrl: resources('standard_fonts'),
    cMapUrl: resources('cmaps'),
    iccUrl: resources('iccs'),
    wasmUrl: resources('wasm'),
    useWorkerFetch: false,
    useSystemFonts: false,
    disableFontFace: true,
    fontExtraProperties: true,
    stopAtErrors: true,
    maxImageSize: maxImagePixels,
    verbosity: VerbosityLevel.ERRORS,
  })
  try {
    const pdf = await task.promise
    if (pdf.numPages < 1 || pdf.numPages > 2) throw new Error('Expected one or two postcard pages.')
    const pages = []
    for (let n = 1; n <= pdf.numPages; n++) {
      pages.push(await decodePage(await pdf.getPage(n), pdf.canvasFactory))
    }
    return pages
  } finally {
    await task.destroy()
  }
}
