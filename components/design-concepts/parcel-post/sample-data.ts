/**
 * TEMPORARY — dev-only concept route (round 4, "parcel-post").
 * Realistic sample product content: featured shipment labels, the manifest
 * table (campaign mail entering USPS), weight-dial KPIs, and a postage
 * rate card for the packing-slip style tile.
 */

export type ServiceClass = 'FIRST-CLASS' | 'STANDARD' | 'EDDM';

export interface ShipmentLabel {
  id: string;
  campaign: string;
  service: ServiceClass;
  piece: string;
  pieces: string;
  weight: string;
  dims: string;
  zone: string;
  from: { name: string; line: string };
  to: { name: string; line: string };
  tracking: string;
  status: string;
  scan: string;
}

export const SHIPMENT_LABELS: readonly ShipmentLabel[] = [
  {
    id: 'YL-4812',
    campaign: 'Absentee owners — Hillsborough Q3',
    service: 'FIRST-CLASS',
    piece: 'Yellow letter No. 4 · handwritten font',
    pieces: '4,812',
    weight: '128.4 KG',
    dims: '#10 WINDOWLESS',
    zone: 'ZONE 4',
    from: { name: 'YELLOW LETTER SHOP', line: 'Dock 3 · Bay Shore, NY 11706' },
    to: { name: 'TAMPA NDC', line: 'Entry 33605 · Hillsborough Co, FL' },
    tracking: '9400 1102 0483 7712 4812 09',
    status: 'IN TRANSIT',
    scan: 'Depart USPS facility · Jacksonville FL · 06:41',
  },
  {
    id: 'PC-2140',
    campaign: 'Pre-foreclosure — Maricopa County',
    service: 'STANDARD',
    piece: 'Postcard 6×9 · “Sold Nearby”',
    pieces: '2,140',
    weight: '54.1 KG',
    dims: '6 × 9 IN',
    zone: 'ZONE 7',
    from: { name: 'YELLOW LETTER SHOP', line: 'Dock 3 · Bay Shore, NY 11706' },
    to: { name: 'PHOENIX P&DC', line: 'Entry 85043 · Maricopa Co, AZ' },
    tracking: '9400 1102 0483 7712 2140 66',
    status: 'OUT FOR DELIVERY',
    scan: 'Arrived at unit · Phoenix AZ 85043 · 08:02',
  },
  {
    id: 'YL-9906',
    campaign: 'Probate leads — Cook County refresh',
    service: 'FIRST-CLASS',
    piece: 'Yellow letter No. 2 · blue ballpoint',
    pieces: '9,906',
    weight: '263.9 KG',
    dims: '#10 WINDOWLESS',
    zone: 'ZONE 5',
    from: { name: 'YELLOW LETTER SHOP', line: 'Dock 3 · Bay Shore, NY 11706' },
    to: { name: 'CHICAGO NDC', line: 'Entry 60607 · Cook Co, IL' },
    tracking: '9400 1102 0483 7712 9906 31',
    status: 'DELIVERED 94%',
    scan: 'IMb final scans posting · Chicago IL · rolling',
  },
];

export interface ManifestRow {
  id: string;
  campaign: string;
  pieces: string;
  service: ServiceClass;
  facility: string;
  lastScan: string;
  status: 'PACKED' | 'IN TRANSIT' | 'OUT FOR DELIVERY' | 'DELIVERED';
}

export const MANIFEST_ROWS: readonly ManifestRow[] = [
  { id: 'YL-4812', campaign: 'Absentee owners — Hillsborough Q3', pieces: '4,812', service: 'FIRST-CLASS', facility: 'Tampa NDC · 33605', lastScan: 'JUL 05 · 06:41', status: 'IN TRANSIT' },
  { id: 'PC-2140', campaign: 'Pre-foreclosure — Maricopa County', pieces: '2,140', service: 'STANDARD', facility: 'Phoenix P&DC · 85043', lastScan: 'JUL 06 · 08:02', status: 'OUT FOR DELIVERY' },
  { id: 'YL-9906', campaign: 'Probate leads — Cook County refresh', pieces: '9,906', service: 'FIRST-CLASS', facility: 'Chicago NDC · 60607', lastScan: 'JUL 04 · 19:15', status: 'DELIVERED' },
  { id: 'ED-0331', campaign: 'EDDM — Riverside routes 92503-C', pieces: '11,204', service: 'EDDM', facility: 'Riverside DDU · 92503', lastScan: 'JUL 03 · 11:27', status: 'DELIVERED' },
  { id: 'YL-7723', campaign: 'Tired landlords — Franklin County', pieces: '3,377', service: 'FIRST-CLASS', facility: 'Columbus P&DC · 43217', lastScan: 'JUL 06 · 05:58', status: 'IN TRANSIT' },
  { id: 'PC-8845', campaign: 'Just-sold radius — Scottsdale 85254', pieces: '1,488', service: 'STANDARD', facility: 'Phoenix P&DC · 85043', lastScan: 'JUL 05 · 14:33', status: 'IN TRANSIT' },
  { id: 'YL-1029', campaign: 'Code-violation list — Memphis metro', pieces: '2,914', service: 'FIRST-CLASS', facility: 'Memphis NDC · 38101', lastScan: 'JUL 06 · 04:12', status: 'PACKED' },
  { id: 'ED-5517', campaign: 'EDDM — Boise bench routes', pieces: '7,650', service: 'EDDM', facility: 'Boise P&DC · 83708', lastScan: 'JUL 02 · 09:44', status: 'DELIVERED' },
  { id: 'PC-6402', campaign: 'Vacant homes — Charlotte NoDa', pieces: '5,061', service: 'STANDARD', facility: 'Charlotte P&DC · 28228', lastScan: 'JUL 06 · 07:19', status: 'PACKED' },
];

export interface DialKpi {
  label: string;
  unit: string;
  value: number;
  decimals: number;
  display: string;
  note: string;
  /** Needle sweep target, 0..1 across the gauge. */
  sweep: number;
}

export const DIAL_KPIS: readonly DialKpi[] = [
  { label: 'Pieces on dock', unit: 'PCS', value: 48552, decimals: 0, display: '48,552', note: 'This week · 9 campaigns', sweep: 0.78 },
  { label: 'Gross weight out', unit: 'KG', value: 1284.6, decimals: 1, display: '1,284.6', note: 'Manifested to USPS', sweep: 0.64 },
  { label: 'Deliverability', unit: '%', value: 96.4, decimals: 1, display: '96.4', note: 'CASS-certified · AccuZip', sweep: 0.9 },
  { label: 'Avg door time', unit: 'DAYS', value: 3.2, decimals: 1, display: '3.2', note: 'IMb scan to mailbox', sweep: 0.4 },
];

export interface RateRow {
  piece: string;
  size: string;
  postage: string;
  print: string;
  qty1k: string;
  qty5k: string;
  qty10k: string;
}

export const RATE_ROWS: readonly RateRow[] = [
  { piece: 'Yellow letter', size: '#10 windowless', postage: '$0.69', print: '$0.42', qty1k: '$1.11', qty5k: '$1.04', qty10k: '$0.98' },
  { piece: 'Yellow letter', size: '6×9 flat', postage: '$0.97', print: '$0.51', qty1k: '$1.48', qty5k: '$1.39', qty10k: '$1.31' },
  { piece: 'Postcard', size: '4×6', postage: '$0.56', print: '$0.19', qty1k: '$0.75', qty5k: '$0.69', qty10k: '$0.64' },
  { piece: 'Postcard', size: '6×9', postage: '$0.69', print: '$0.26', qty1k: '$0.95', qty5k: '$0.88', qty10k: '$0.82' },
  { piece: 'Postcard', size: '6×11', postage: '$0.69', print: '$0.31', qty1k: '$1.00', qty5k: '$0.93', qty10k: '$0.86' },
  { piece: 'EDDM postcard', size: '6.5×9', postage: '$0.239', print: '$0.24', qty1k: '$0.479', qty5k: '$0.459', qty10k: '$0.439' },
  { piece: 'Greeting card', size: 'A7 + envelope', postage: '$0.69', print: '$0.88', qty1k: '$1.57', qty5k: '$1.48', qty10k: '$1.39' },
];

export const BRAND_SWATCHES = [
  { name: 'Packing tape', hex: '#FBD364', note: 'Logo-sampled · dominant' },
  { name: 'Tape lit', hex: '#F6CF62', note: 'Tape highlight' },
  { name: 'Tape shadow', hex: '#E0B431', note: 'Tape edge / press' },
  { name: 'Caution', hex: '#FACC15', note: 'Marks + sweeps' },
  { name: 'Deep caution', hex: '#EAB308', note: 'Hover saturation' },
] as const;

export const MATERIAL_SWATCHES = [
  { name: 'Kraft', hex: '#C9A377', note: 'Ground · corrugated' },
  { name: 'Kraft deep', hex: '#B08A5C', note: 'Flute shadow' },
  { name: 'Label white', hex: '#FDFCF7', note: 'Dense content panels' },
  { name: 'Carton ink', hex: '#26190C', note: 'Type + stamps' },
] as const;
