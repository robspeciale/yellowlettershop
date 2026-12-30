// Original fictional artwork for P0.9c. No account data or external resources.
import { PDFDocument, StandardFonts, degrees, rgb } from 'pdf-lib'

const ink = rgb(0, 0, 0)
const pine = rgb(0.04, 0.24, 0.20)
const warm = rgb(1, 0.98, 0.88)
const saffron = rgb(1, 0.79, 0.26)
const rose = rgb(1, 0.42, 0.32)
const violet = rgb(0.74, 0.72, 1)
const leaf = rgb(0.57, 0.76, 0.42)
const sage = rgb(0.31, 0.57, 0.38)

function sheet(pdf) {
  const page = pdf.addPage([504, 360])
  page.setTrimBox(36, 36, 432, 288)
  page.setBleedBox(27, 27, 450, 306)
  for (const x of [36, 468]) {
    for (const y of [36, 324]) {
      const dx = x === 36 ? -1 : 1
      const dy = y === 36 ? -1 : 1
      page.drawLine({ start: { x: x + dx * 9, y }, end: { x: x + dx * 23.17, y }, thickness: 0.5 })
      page.drawLine({ start: { x, y: y + dy * 9 }, end: { x, y: y + dy * 23.17 }, thickness: 0.5 })
    }
  }
  return page
}

function flower(page, x, y, radius, petals, color, center) {
  for (let i = 0; i < petals; i++) {
    const angle = 360 * i / petals
    const radians = Math.PI * angle / 180
    page.drawEllipse({
      x: x - Math.sin(radians) * radius * 0.6, y: y + Math.cos(radians) * radius * 0.6,
      xScale: radius * 1.7 / petals, yScale: radius * 0.48, rotate: degrees(angle), color,
    })
  }
  page.drawCircle({ x, y, size: radius * 0.29, color: center })
  for (let i = 0; i < 8; i++) {
    const radians = Math.PI * i / 4
    page.drawCircle({
      x: x + Math.sin(radians) * radius * 0.18, y: y + Math.cos(radians) * radius * 0.18,
      size: radius * 0.033, color: color === ink ? ink : warm,
    })
  }
}

function bouquet(page) {
  // Stems converge at the bottom of the bleed. Each curve uses the top-left SVG origin.
  for (const path of [
    'M357 333 Q366 196 384 127',
    'M391 333 Q401 231 426 203',
    'M377 333 Q352 232 315 186',
    'M415 333 Q419 290 449 256',
    'M328 333 Q335 284 307 247',
    'M359 333 Q367 158 314 87',
  ]) page.drawSvgPath(path, { x: 0, y: 360, borderColor: leaf, borderWidth: 2.4 })

  for (const [x, y, angle, size, color] of [
    [361, 51, 146, 0.95, sage], [368, 60, 75, 1.1, sage], [399, 57, 33, 1.03, leaf],
    [349, 99, 134, 0.87, leaf], [363, 99, 61, 1.0, sage], [373, 157, 126, 0.86, sage],
    [373, 153, 23, 0.83, leaf], [352, 180, 112, 0.64, leaf], [340, 218, 153, 0.64, sage],
    [323, 255, 163, 0.55, leaf], [424, 70, 18, 0.71, sage], [329, 42, 138, 0.86, leaf],
    [374, 69, 110, 0.82, leaf], [408, 118, 9, 0.95, sage], [330, 148, 158, 0.75, sage],
    [400, 65, 101, 0.59, leaf], [313, 102, 173, 0.62, leaf], [352, 179, 77, 0.67, sage],
  ]) {
    page.drawSvgPath('M0 0 Q15 -25 56 -7 Q27 14 0 0 Z', { x, y, color, scale: size, rotate: degrees(angle) })
  }
  flower(page, 385, 233, 57, 8, rose, saffron)
  flower(page, 314, 273, 22, 7, violet, pine)
  flower(page, 315, 174, 31, 9, saffron, pine)
  flower(page, 426, 157, 24, 8, warm, rose)
  flower(page, 307, 113, 15, 6, rose, warm)
  flower(page, 449, 104, 17, 6, violet, saffron)
}

function artwork(front, back, fonts, offer) {
  const { regular, bold, serif, italic } = fonts
  front.drawRectangle({ x: 27, y: 27, width: 450, height: 306, color: pine })
  bouquet(front)
  flower(front, 66, 294, 8, 7, saffron, pine)
  front.drawText('JUNIPER GARDEN CLUB', { x: 82, y: 290, size: 11, font: bold, color: warm })
  front.drawText('Spring', { x: 56, y: 224, size: 58, font: italic, color: saffron })
  front.drawText('Seed Swap', { x: 56, y: 173, size: 46, font: serif, color: warm })
  front.drawText('Bring seeds to trade.', { x: 59, y: 136, size: 15, font: regular, color: warm })
  front.drawText('Save $' + offer + ' on membership.', { x: 59, y: 115, size: 15, font: regular, color: warm })
  front.drawLine({ start: { x: 59, y: 95 }, end: { x: 255, y: 95 }, thickness: 0.7, color: sage })
  front.drawText('SATURDAY, APRIL 24', { x: 59, y: 75, size: 12, font: bold, color: saffron })
  front.drawText('10 AM    /    THE CLUBHOUSE', { x: 59, y: 59, size: 10, font: bold, color: warm })

  back.drawText('Juniper Garden Club', { x: 59, y: 290, size: 12, font: bold })
  back.drawText('100 Example Way\nBoston, MA 02108', { x: 59, y: 275, size: 11, lineHeight: 14, font: regular })
  back.drawText('Grow something new.', { x: 58, y: 219, size: 25, font: italic })
  back.drawText('Label each packet with the plant name and year.', { x: 59, y: 199, size: 11, font: regular })
  back.drawText('SAMPLE ONLY', { x: 59, y: 61, size: 9, font: bold })
  flower(back, 67, 87, 8, 7, ink, rgb(1, 1, 1))
}

function postalOverlay(back, fonts, zip) {
  back.drawRectangle({ x: 394, y: 250, width: 54, height: 54, borderColor: ink, borderWidth: 0.8 })
  back.drawText('POSTAGE', { x: 400, y: 274, size: 8.5, font: fonts.bold })
  const lines = ['Morgan Example', '200 Test Avenue Unit 8', 'Boston MA ' + zip]
  for (const [i, line] of lines.entries()) {
    back.drawText(line, { x: 210, y: 145 - i * 17, size: 13, font: fonts.regular })
  }
  // Repeated pattern for visual tests only. It encodes no address or postal data.
  for (let i = 0; i < 60; i++) {
    back.drawRectangle({ x: 210 + i * 3, y: 83 + (i % 2) * 3, width: 1.4, height: i % 3 === 0 ? 6 : 10 })
  }
}

export async function fictionalPdf(variant) {
  // Suppress wall-clock metadata so a regenerated fixture has the same checksum.
  const pdf = await PDFDocument.create({ updateMetadata: false })
  const fonts = {
    regular: await pdf.embedFont(StandardFonts.Helvetica),
    bold: await pdf.embedFont(StandardFonts.HelveticaBold),
    serif: await pdf.embedFont(StandardFonts.TimesRomanBold),
    italic: await pdf.embedFont(StandardFonts.TimesRomanItalic),
  }
  const front = sheet(pdf)
  const back = sheet(pdf)
  artwork(front, back, fonts, variant === 'offer' ? '15' : '10')
  if (variant !== 'original') postalOverlay(back, fonts, variant === 'zip' ? '02108-0006' : '02108-0005')
  // At 144 dpi half a point is one pixel. Place the test specks outside the bleed.
  const count = variant === 'minor' ? 1 : variant === 'noise' ? 6 : 0
  for (let i = 0; i < count; i++) {
    front.drawRectangle({ x: 100 + 2 * i, y: 345, width: 0.5, height: 0.5, color: rgb(254 / 255, 1, 1) })
  }
  const bytes = await pdf.save()
  return variant === 'failed' ? bytes.slice(0, -32) : bytes
}
