/**
 * TEMPORARY — dev-only concept route (round 3, "kinetic-post").
 * Realistic sample product content: merge records for the flap headline,
 * dispatch-board rows, KPI values, an order timeline, USPS scan weeks, and
 * a dense orders table.
 */

export interface MergeRecord {
  firstName: string;
  street: string;
  city: string;
}

export const MERGE_RECORDS: readonly MergeRecord[] = [
  { firstName: 'MARIA', street: 'OAKDALE AVE', city: 'Tampa' },
  { firstName: 'JAMES', street: 'FULTON ST', city: 'Columbus' },
  { firstName: 'DENISE', street: 'LARCHMONT BLVD', city: 'Pasadena' },
  { firstName: 'ROBERT', street: 'CYPRESS LN', city: 'Scottsdale' },
  { firstName: 'AISHA', street: 'BELLVIEW DR', city: 'Charlotte' },
  { firstName: 'TOM', street: 'MERIDIAN RD', city: 'Boise' },
];

/** Dispatch-board status cycle — one campaign lifecycle, board-style. */
export const STATUS_CYCLE = [
  'PROOF',
  'PRINTING',
  'IN TRANSIT',
  'DELIVERED',
] as const;

export type BoardStatus = (typeof STATUS_CYCLE)[number];

/** Longest status ("IN TRANSIT") — every status cell is padded to this. */
export const STATUS_LEN = 10;

export interface BoardRow {
  ref: string;
  campaign: string;
  dest: string;
  pieces: string;
  drop: string;
  statusIndex: number;
  detail: {
    template: string;
    mailClass: string;
    facility: string;
    imb: string;
    deliverable: string;
  };
}

export const BOARD_ROWS: readonly BoardRow[] = [
  {
    ref: 'YL-4812',
    campaign: 'Absentee owners — Hillsborough Q3',
    dest: 'TPA',
    pieces: '4,812',
    drop: 'JUL 08',
    statusIndex: 1,
    detail: {
      template: 'Yellow letter No. 4 · handwritten',
      mailClass: 'First-Class · #10 windowless',
      facility: 'Tampa NDC · entry 33605',
      imb: 'IMb 00040-0912-4812',
      deliverable: '4,812 of 4,988 deliverable (CASS)',
    },
  },
  {
    ref: 'PC-2140',
    campaign: 'Pre-foreclosure — Maricopa County',
    dest: 'PHX',
    pieces: '2,140',
    drop: 'JUN 24',
    statusIndex: 2,
    detail: {
      template: 'Postcard 6×9 “Sold Nearby”',
      mailClass: 'First-Class · postcard rate',
      facility: 'Phoenix P&DC · entry 85043',
      imb: 'IMb 00040-0887-2140',
      deliverable: '2,140 of 2,201 deliverable (CASS)',
    },
  },
  {
    ref: 'LT-0640',
    campaign: 'Just-sold radius — Larchmont 0.5 mi',
    dest: 'LAX',
    pieces: '640',
    drop: 'JUL 11',
    statusIndex: 0,
    detail: {
      template: 'Letter 8.5×11 · window envelope',
      mailClass: 'First-Class · window #10',
      facility: 'Los Angeles NDC · entry 90052',
      imb: 'IMb 00040-0921-0640',
      deliverable: '640 of 655 deliverable (CASS)',
    },
  },
  {
    ref: 'YL-1905',
    campaign: 'Expired listings — Denton County',
    dest: 'DFW',
    pieces: '1,905',
    drop: 'JUN 12',
    statusIndex: 3,
    detail: {
      template: 'Yellow letter No. 2 · blue ink',
      mailClass: 'First-Class · invitation A7',
      facility: 'Dallas NDC · entry 75260',
      imb: 'IMb 00040-0850-1905',
      deliverable: '1,905 of 1,962 deliverable (CASS)',
    },
  },
  {
    ref: 'GC-0388',
    campaign: 'Probate leads — Cook County May',
    dest: 'ORD',
    pieces: '388',
    drop: 'JUN 05',
    statusIndex: 3,
    detail: {
      template: 'Greeting card A7 · script',
      mailClass: 'First-Class · A7 envelope',
      facility: 'Chicago NDC · entry 60666',
      imb: 'IMb 00040-0833-0388',
      deliverable: '388 of 401 deliverable (CASS)',
    },
  },
  {
    ref: 'PC-3266',
    campaign: 'Vacant land owners — Ocala',
    dest: 'MCO',
    pieces: '3,266',
    drop: 'JUL 15',
    statusIndex: 0,
    detail: {
      template: 'Postcard 4×6 · aerial photo',
      mailClass: 'Marketing Mail · EDDM-eligible',
      facility: 'Orlando P&DC · entry 32824',
      imb: 'IMb 00040-0930-3266',
      deliverable: '3,266 of 3,391 deliverable (CASS)',
    },
  },
];

export interface Kpi {
  /** Digits roll like an odometer; non-digits render static. */
  value: string;
  label: string;
  note: string;
}

export const KPIS: readonly Kpi[] = [
  { value: '2,412,880', label: 'Pieces mailed per year', note: 'letters + postcards' },
  { value: '94.2%', label: 'Scan-verified delivery', note: 'IMb tracking' },
  { value: '18,306', label: 'Campaigns fulfilled', note: 'since 2002' },
  { value: '4.1', label: 'Days, proof to mail drop', note: 'median' },
];

export interface OrderStep {
  label: string;
  detail: string;
  state: 'done' | 'active' | 'next';
}

export const ORDER_ID = 'ORD-10496';

export const ORDER_STEPS: readonly OrderStep[] = [
  { label: 'List validated', detail: 'CASS · 4,812 of 4,988 deliverable', state: 'done' },
  { label: 'Proof approved', detail: 'Jun 30 · 2 annotations resolved', state: 'done' },
  { label: 'In production', detail: 'Batch 2 of 3 · printing now', state: 'active' },
  { label: 'Mail drop', detail: 'Scheduled Jul 08 · Tampa NDC', state: 'next' },
  { label: 'Delivery scans', detail: 'IMb tracking begins in transit', state: 'next' },
];

export interface ScanWeek {
  week: string;
  scans: string;
  /** Relative bar height, 0–100. */
  value: number;
  current?: boolean;
}

export const SCAN_WEEKS: readonly ScanWeek[] = [
  { week: 'W1', scans: '212', value: 22 },
  { week: 'W2', scans: '397', value: 41 },
  { week: 'W3', scans: '329', value: 34 },
  { week: 'W4', scans: '561', value: 58 },
  { week: 'W5', scans: '474', value: 49 },
  { week: 'W6', scans: '706', value: 73 },
  { week: 'W7', scans: '639', value: 66 },
  { week: 'W8', scans: '851', value: 88, current: true },
];

export interface OrderTableRow {
  order: string;
  campaign: string;
  template: string;
  pieces: string;
  mailDate: string;
  status: 'Delivered' | 'In production' | 'Mailed' | 'Proof ready' | 'Draft';
  total: string;
}

export const ORDER_TABLE: readonly OrderTableRow[] = [
  {
    order: 'ORD-10496',
    campaign: 'Absentee owners — Hillsborough Q3',
    template: 'Yellow letter No. 4',
    pieces: '4,812',
    mailDate: 'Jul 08',
    status: 'In production',
    total: '$3,271.16',
  },
  {
    order: 'ORD-10482',
    campaign: 'Pre-foreclosure — Maricopa County',
    template: 'Postcard 6×9 “Sold Nearby”',
    pieces: '2,140',
    mailDate: 'Jun 24',
    status: 'Mailed',
    total: '$1,240.06',
  },
  {
    order: 'ORD-10477',
    campaign: 'Just-sold radius — Larchmont 0.5 mi',
    template: 'Letter 8.5×11 · window',
    pieces: '640',
    mailDate: '—',
    status: 'Proof ready',
    total: '$487.20',
  },
  {
    order: 'ORD-10461',
    campaign: 'Expired listings — Denton County',
    template: 'Yellow letter No. 2',
    pieces: '1,905',
    mailDate: 'Jun 12',
    status: 'Delivered',
    total: '$1,318.27',
  },
  {
    order: 'ORD-10458',
    campaign: 'Probate leads — Cook County May',
    template: 'Greeting card A7 · script',
    pieces: '388',
    mailDate: 'Jun 05',
    status: 'Delivered',
    total: '$433.58',
  },
  {
    order: 'ORD-10440',
    campaign: 'Vacant land owners — Ocala',
    template: 'Postcard 4×6 · aerial',
    pieces: '3,266',
    mailDate: '—',
    status: 'Draft',
    total: '$1,662.94',
  },
];
