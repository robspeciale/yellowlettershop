/**
 * TEMPORARY — dev-only concept route (round 2, "swiss-precision").
 * Realistic sample product content: merge records for the kinetic headline,
 * campaigns, an order timeline, tracking scans, and a dense orders table.
 */

export interface MergeRecord {
  firstName: string;
  street: string;
  city: string;
}

/** Sample rows a customer's mailing list would actually contain. */
export const MERGE_RECORDS: readonly MergeRecord[] = [
  { firstName: 'Maria', street: 'Oakdale Ave', city: 'Tampa' },
  { firstName: 'James', street: 'Fulton St', city: 'Columbus' },
  { firstName: 'Denise', street: 'Larchmont Blvd', city: 'Pasadena' },
  { firstName: 'Robert', street: 'Cypress Ln', city: 'Scottsdale' },
  { firstName: 'Aisha', street: 'Bellview Dr', city: 'Charlotte' },
  { firstName: 'Tom', street: 'Meridian Rd', city: 'Boise' },
];

export interface CampaignRow {
  name: string;
  audience: string;
  pieces: string;
  status: 'In production' | 'Mailed' | 'Proof ready' | 'Draft';
  progress: number; // 0–100
}

export const CAMPAIGNS: readonly CampaignRow[] = [
  {
    name: 'Absentee owners — Hillsborough Q3',
    audience: 'Yellow letter No. 4 · handwritten',
    pieces: '4,812',
    status: 'In production',
    progress: 68,
  },
  {
    name: 'Pre-foreclosure — Maricopa County',
    audience: '6×9 postcard · first-class',
    pieces: '2,140',
    status: 'Mailed',
    progress: 100,
  },
  {
    name: 'Just-sold radius — Larchmont 0.5 mi',
    audience: '8.5×11 letter · window envelope',
    pieces: '640',
    status: 'Proof ready',
    progress: 24,
  },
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
  /** Relative bar height, 0–100. */
  value: number;
  current?: boolean;
}

export const SCAN_WEEKS: readonly ScanWeek[] = [
  { week: 'W1', value: 22 },
  { week: 'W2', value: 41 },
  { week: 'W3', value: 34 },
  { week: 'W4', value: 58 },
  { week: 'W5', value: 49 },
  { week: 'W6', value: 73 },
  { week: 'W7', value: 66 },
  { week: 'W8', value: 88, current: true },
];

export interface StatBlock {
  value: string;
  unit?: string;
  label: string;
}

export const STATS: readonly StatBlock[] = [
  { value: '2.4', unit: 'M', label: 'Pieces mailed per year' },
  { value: '94.2', unit: '%', label: 'Scan-verified delivery' },
  { value: '18,306', label: 'Campaigns fulfilled' },
  { value: '4.1', unit: 'd', label: 'Median proof-to-drop' },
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
