// Offline analysis of independently reviewed, deduplicated postage-only amounts.
// A billing amount can score an estimate. It must never select the rate scenario.
import { estimatePostage, type PostageOptions } from '@/lib/orders/postage-estimate'

export interface PostageObservation {
  quantity: number
  options: PostageOptions
  actualCents: number
}

export function comparePostage(rows: readonly PostageObservation[]) {
  if (!rows.length) return null
  const lines = rows.map(({quantity,options,actualCents}) => {
    const estimate = estimatePostage(quantity,options)
    if (estimate.status !== 'estimate') throw Error('Review unsupported postage separately')
    if (!Number.isSafeInteger(actualCents) || actualCents <= 0) throw Error('Review missing or credited postage')
    const {minCents,maxCents} = estimate.postage
    return {
      quantity,actualCents,estimateCents:maxCents,errorCents:maxCents-actualCents,
      range:minCents !== null && minCents !== maxCents
        ? actualCents < minCents ? 'below' : actualCents > maxCents ? 'above' : 'inside'
        : null,
    }
  })
  const sum = (read:(line:typeof lines[number])=>number) => {
    const amount=lines.reduce((total,line)=>total+read(line),0)
    if (!Number.isSafeInteger(amount)) throw Error('Invalid total')
    return amount
  }
  const pieces=sum(line=>line.quantity)
  const actualCents=sum(line=>line.actualCents)
  const absoluteCents=sum(line=>Math.abs(line.errorCents))
  return {
    jobs:lines.length,pieces,estimateCents:sum(line=>line.estimateCents),actualCents,
    signedCents:sum(line=>line.errorCents),absoluteCents,
    absoluteCentsPerPiece:absoluteCents/pieces,absolutePercent:100*absoluteCents/actualCents,
    shortCount:lines.filter(line=>line.errorCents<0).length,
    shortCents:sum(line=>Math.max(0,-line.errorCents)),
    largestShortCents:lines.reduce((worst,line)=>Math.max(worst,-line.errorCents),0),
    ranges:lines.filter(line=>line.range!==null).length,
    inside:lines.filter(line=>line.range==='inside').length,
    below:lines.filter(line=>line.range==='below').length,
    above:lines.filter(line=>line.range==='above').length,
  }
}
