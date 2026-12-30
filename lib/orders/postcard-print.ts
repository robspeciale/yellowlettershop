import { postcardIssue, senderBlock } from './postcard-4x6'

export type PostcardColor = '4/1' | '4/4'

// Only the static 4 x 6 subset passes preflight. Keep any colored back in full color.
export function postcardColor(artwork: unknown): PostcardColor {
  const back = (artwork as { pages?: { back?: unknown } } | null)?.pages?.back
  if (!Array.isArray(back)) return '4/4'
  return back.every(item => {
    if (item?.hidden === true) return true
    const paint = item?.type === 'text' ? item.color : item?.type === 'graphic' ? item.fill : null
    return typeof paint === 'string' && /^#([0-9a-f]{2})\1\1$/i.test(paint)
  }) ? '4/1' : '4/4'
}

export function approvedPostcardColor(state: unknown): PostcardColor {
  const snapshot = state as {
    designAndContent?: { design?: { designJson?: unknown }; contactCard?: unknown }
    printColor?: unknown
  } | null
  const section = snapshot?.designAndContent
  const artwork = section?.design?.designJson
  const color = postcardColor(artwork)
  if (!senderBlock(section?.contactCard) || postcardIssue(artwork, section?.contactCard) ||
      snapshot?.printColor !== color) {
    throw new Error('Review the saved postcard artwork, return address and print color')
  }
  return color
}
