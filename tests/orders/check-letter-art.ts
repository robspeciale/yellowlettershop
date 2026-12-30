import { PDFDocument, StandardFonts, rgb } from 'pdf-lib'

export async function checkLetterArt(variant: 'aligned' | 'shifted' | 'obscured'): Promise<Uint8Array> {
  const pdf = await PDFDocument.create()
  const date = new Date('2026-01-01T00:00:00Z')
  pdf.setCreationDate(date)
  pdf.setModificationDate(date)
  pdf.setTitle('Fictional Check Letter - SAMPLE - NON-NEGOTIABLE')
  const regular = await pdf.embedFont(StandardFonts.Helvetica)
  const bold = await pdf.embedFont(StandardFonts.HelveticaBold)
  const page = pdf.addPage([612, 792])
  const ink = rgb(0.07, 0.16, 0.23)
  const teal = rgb(0.02, 0.37, 0.38)
  const pale = rgb(0.88, 0.95, 0.97)
  const white = rgb(1, 1, 1)
  const line = (text: string, x: number, y: number, size: number, font = regular, color = ink) =>
    page.drawText(text, { x, y, size, font, color })

  page.drawRectangle({ x:0, y:0, width:612, height:792, color:white })
  page.drawRectangle({ x:0, y:705, width:612, height:87, color:pale })
  page.drawRectangle({ x:48, y:731, width:5, height:34, color:teal })
  line('Testville Garden Club', 66, 742, 19, bold)
  line('SAMPLE', 420, 752, 12, bold, teal)
  line('NON-NEGOTIABLE', 420, 734, 11, bold)

  line('COMMUNITY LETTER', 48, 656, 11, bold, teal)
  line('A place to grow together', 48, 610, 34, bold)
  line('Dear neighbor,', 48, 552, 15, bold)
  line('This spring, our garden club is turning the empty corner of the park', 48, 516, 15)
  line('into a shared herb garden. We would love your help choosing what to plant.', 48, 493, 15)
  line('Which herbs do you use most often? Bring your ideas to our next', 48, 455, 15)
  line('seed swap. New gardeners are always welcome.', 48, 432, 15)
  line('About this sample', 48, 352, 14, bold, teal)
  line('This fictional letter tests address placement. The sample below has no value.', 48, 329, 13)

  page.drawLine({ start:{ x:0, y:250 }, end:{ x:612, y:250 }, thickness:1, dashArray:[5, 4], color:teal })
  line('SAMPLE CHECK', 48, 214, 12, bold, teal)
  page.drawRectangle({ x:376, y:68, width:188, height:120, color:pale })
  line('VOID', 394, 126, 39, bold, teal)
  line('NON-NEGOTIABLE', 394, 99, 12, bold)
  line('VOID - NON-NEGOTIABLE', 48, 35, 11, bold, teal)

  const x = variant === 'shifted' ? 84 : 66
  line('Pay to the order of', x, 166, 14)
  line('Avery Example', x, 138, 16, bold)
  line('123 Fictional Lane', x, 114, 14)
  line('Testville, ZZ 00000', x, 90, 14)
  // The text remains extractable even though the printed street is hidden.
  if (variant === 'obscured') {
    page.drawRectangle({ x:58, y:108, width:235, height:22, color:ink })
  }
  return pdf.save()
}
