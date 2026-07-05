/**
 * PRINT STUDIO — paper stock catalogue for the 3D proof viewer.
 *
 * This is deliberately modeled on a real paper-stock picker: each entry
 * changes physical properties (thickness, surface roughness, sheen) that a
 * flat 2D design canvas cannot communicate, but that matter to someone about
 * to spend money mailing thousands of these. Values are exaggerated slightly
 * versus real-world caliper so the difference reads clearly at card scale.
 */

export interface PaperStock {
  id: string;
  label: string;
  /** Short caption shown under the stock name in the picker. */
  caption: string;
  /** Base paper color. */
  colorHex: string;
  /** Color of the exposed edge faces — the deckle/cut edge of the sheet. */
  edgeHex: string;
  /** Card thickness in scene units (the box geometry's Z depth). */
  thickness: number;
  /** PBR roughness of the front/back faces (0 = mirror, 1 = chalky matte). */
  roughness: number;
  /** Clearcoat amount — a thin lacquer layer for duplex/pearl stocks. */
  clearcoat: number;
  clearcoatRoughness: number;
}

export const PAPER_STOCKS: PaperStock[] = [
  {
    id: 'cotton',
    label: 'Cotton Bright',
    caption: '18pt · smooth · bright white',
    colorHex: '#fbfaf6',
    edgeHex: '#ece7d8',
    thickness: 0.16,
    roughness: 0.62,
    clearcoat: 0,
    clearcoatRoughness: 1,
  },
  {
    id: 'fiber',
    label: 'Textured Fiber',
    caption: '28pt · fibrous · natural ecru',
    colorHex: '#ece1cb',
    edgeHex: '#c9b284',
    thickness: 0.26,
    roughness: 0.9,
    clearcoat: 0,
    clearcoatRoughness: 1,
  },
  {
    id: 'pearl',
    label: 'Pearl Duplex',
    caption: '32pt · double-thick · soft sheen',
    colorHex: '#f2ede0',
    edgeHex: '#b99a63',
    thickness: 0.32,
    roughness: 0.28,
    clearcoat: 0.65,
    clearcoatRoughness: 0.32,
  },
];

export const DEFAULT_STOCK_ID = PAPER_STOCKS[0].id;

export function getStockById(id: string): PaperStock {
  return PAPER_STOCKS.find((s) => s.id === id) ?? PAPER_STOCKS[0];
}
