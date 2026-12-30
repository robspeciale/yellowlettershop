// The stock inputs describe only the two fictional windowless ivory invitation envelopes.
export const sizes = ['A6', 'A7'] as const
export type Size = typeof sizes[number]
type Stock = 'available' | 'confirmed-out' | 'unknown'
export type IvoryStock = Partial<Record<Size, Stock>>
type Preference = { preferred?: Size; mustHave?: boolean }

export function invitation(stock: IvoryStock, { preferred = 'A6', mustHave = false }: Preference = {}) {
  const other = preferred === 'A6' ? 'A7' : 'A6'
  const selected = mustHave ? null
    : stock[preferred] === 'available' ? preferred
    : stock[preferred] === 'confirmed-out' && stock[other] === 'available' ? other : null
  return {
    label:'Ivory invitation envelope', type:'invitation', color:'ivory', window:false,
    preferred, mustHave, selected, layoutReview:selected, approvedArtwork:null,
    note:mustHave ? null :
      'If ivory ' + preferred + ' is out of stock, we’ll use ivory ' + other + ' so your order can move ahead.',
    hold:mustHave ? 'required size needs manual review'
      : selected ? 'manual layout and supplier review' : 'stock unknown or unavailable',
  } as const
}
