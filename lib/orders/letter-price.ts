import type { PostageType } from './pricing'

// The Yellow Letter prices published at yellowlettershop.com/#pricing, checked
// December 30, 2026. Each price is in cents for ONE letter and already includes
// printing AND postage. Update this list whenever the website changes.
const LETTER_PRICES = [
  // from = the smallest order that gets this price
  { from: 1, firstClass: 170, standard: 115 },
  { from: 250, firstClass: 165, standard: 110 },
  { from: 500, firstClass: 143, standard: 107 },
  { from: 750, firstClass: 136, standard: 102 },
  { from: 1000, firstClass: 123, standard: 92 },
  { from: 2500, firstClass: 121, standard: 91 },
  { from: 5000, firstClass: 117, standard: 88 },
  { from: 10000, firstClass: 114, standard: 85 },
] as const

/** Full price in cents for one mailed letter, or null when the quantity is invalid. */
export function letterPrice(quantity: number, postage: PostageType): number | null {
  if (!Number.isSafeInteger(quantity) || quantity < 1) return null
  // The list runs from small to large, so the last row we qualify for is ours.
  const row = LETTER_PRICES.filter(price => quantity >= price.from).at(-1)
  if (!row) return null
  // The website has one First Class price, so both First Class options share it.
  return postage === 'standard' ? row.standard : row.firstClass
}
