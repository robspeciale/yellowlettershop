// Offline test inputs only. This is neither a printer product nor a payment instrument.
export function checkLetterOrder(fictionalYellowLetterRetailCents?: number) {
  if (fictionalYellowLetterRetailCents !== undefined &&
      (!Number.isSafeInteger(fictionalYellowLetterRetailCents) || fictionalYellowLetterRetailCents < 0)) {
    throw new RangeError('Use a fictional Yellow Letter price in whole cents.')
  }
  return {
    label:'Check Letter', marking:'VOID - NON-NEGOTIABLE', retailBasis:'Yellow Letter',
    retailCents:fictionalYellowLetterRetailCents ?? null,
    sheet:{ widthIn:8.5, heightIn:11, perforation:'bottom' },
    envelope:{ size:'#10', windowed:true, supplierTemplate:null },
    fold:{ owner:'Redstone', instructions:null },
    productionApproved:false, releasable:false,
  } as const
}

// A fictional viewing area on the sample sheet, in PDF points from the lower left.
// These are not #10 window offsets, equipment settings, or a fold specification.
export const mockWindow = { x:48, y:68, width:304, height:120 } as const
export const variants = ['aligned','shifted','obscured'] as const
export type Variant = typeof variants[number]
export const fields = [
  { label:'Pay line', value:'Pay to the order of', x:66, y:166, size:14 },
  { label:'Recipient', value:'Avery Example', x:66, y:138, size:16 },
  { label:'Street', value:'123 Fictional Lane', x:66, y:114, size:14 },
  { label:'City, state and ZIP', value:'Testville, ZZ 00000', x:66, y:90, size:14 },
] as const

export type WindowRun = { value:string; x:number; y:number; width:number; height:number }

export function checkWindow(text: readonly WindowRun[], matchesPixels:(index:number) => boolean) {
  const { x, y, width, height } = mockWindow
  const visible = text.filter(run => run.x < x + width && run.x + run.width > x &&
    run.y + run.height > y && run.y - run.height / 4 < y + height)
  const lines = fields.map((field, index) => {
    const found = text.filter(run => run.value === field.value)
    const run = found[0]
    let issue = ''
    if (found.length !== 1) issue = 'Missing, changed or repeated'
    else if (![run.x,run.y,run.width,run.height].every(Number.isFinite) ||
      run.width <= 0 || run.height !== field.size || run.x < x || run.x + run.width > x + width ||
      run.y - run.height / 4 < y || run.y + run.height > y + height) issue = 'Outside window or invalid'
    else if (run.x !== field.x || run.y !== field.y) issue = 'Misaligned'
    else if (!matchesPixels(index)) issue = 'Obscured or changed'
    return { label:field.label, issue }
  })
  return { passed:visible.length === fields.length && lines.every(line => !line.issue), lines }
}

export type WindowExample = {
  variant:Variant
  image:string
  review:ReturnType<typeof checkWindow>
}
