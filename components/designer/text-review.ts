export const textMessages = {
  covered: 'Another layer may cover the table. Move it clear and check every cell.',
  table: 'Check the table. Each row needs the same number of cells. Restore a complete version or replace the table.',
  cell: 'Text does not fit a table cell. Enlarge the table or shorten the text and check the proof again.',
  font: 'Check the text style. Use Arial, Times or Courier with standard spacing and no underline.',
  glyph: 'A character cannot print in the selected font. Replace unsupported characters and review the text.',
  fit: 'Text does not fit. Widen or deepen its box, shorten the text or reduce the font size.',
  property: 'Property Address needs a verified property field. Check the address source before using this design.',
  mailing: 'Move the text clear of the reserved mailing area before reviewing the proof.',
  visibility: 'Check that the text uses a printable color, has visible opacity and stays on the page.',
  field: 'Check the personalization fields and preview the design with the intended recipient.',
} as const

export class TextReview extends Error {
  constructor(readonly reason: keyof typeof textMessages) { super(textMessages[reason]) }
}

export function textWarning(input: unknown): string | undefined {
  return Object.values(textMessages).find(message => message === input)
}
