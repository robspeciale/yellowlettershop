/**
 * TEMPORARY — dev-only concept route ("golden-standard"), not shipping UI.
 * Realistic sample product data: KPIs (numeric, for count-ups), campaigns,
 * orders, and one order's USPS tracking timeline. Static content that
 * proves the system on real operational shapes.
 */

export interface Stat {
  label: string;
  value: number;
  decimals: number;
  prefix?: string;
  suffix?: string;
  delta: string;
  hint: string;
  spark: readonly number[];
}

export const STATS: readonly Stat[] = [
  {
    label: 'Pieces in production',
    value: 8340,
    decimals: 0,
    delta: '+12%',
    hint: 'vs. last week',
    spark: [22, 30, 26, 38, 34, 46, 44, 58, 52, 64],
  },
  {
    label: 'Response rate · 90d',
    value: 4.7,
    decimals: 1,
    suffix: '%',
    delta: '+0.6 pt',
    hint: 'across 12 campaigns',
    spark: [30, 28, 34, 33, 40, 38, 44, 43, 47, 50],
  },
  {
    label: 'Active campaigns',
    value: 12,
    decimals: 0,
    delta: '3 mailing',
    hint: 'this week',
    spark: [20, 26, 24, 30, 36, 34, 40, 44, 42, 48],
  },
  {
    label: 'Revenue attributed',
    value: 86200,
    decimals: 0,
    prefix: '$',
    delta: '+$14k',
    hint: 'closed from mail leads',
    spark: [12, 20, 18, 28, 26, 36, 42, 40, 52, 60],
  },
];

export type CampaignStatus =
  | 'production'
  | 'proof'
  | 'mailed'
  | 'delivered'
  | 'draft';

export interface Campaign {
  name: string;
  audience: string;
  format: string;
  pieces: number;
  status: CampaignStatus;
  statusLabel: string;
  response: string;
  inHome: string;
}

export const CAMPAIGNS: readonly Campaign[] = [
  {
    name: 'Absentee Owners — Maricopa Co.',
    audience: 'High-equity, out-of-state',
    format: 'Yellow letter',
    pieces: 2500,
    status: 'production',
    statusLabel: 'In production',
    response: '4.8%',
    inHome: 'Jul 14',
  },
  {
    name: 'Pre-Foreclosure Follow-Up #3',
    audience: 'NOD filings, 30–60 days',
    format: 'Handwritten postcard',
    pieces: 1180,
    status: 'mailed',
    statusLabel: 'Mailed',
    response: '6.1%',
    inHome: 'Jul 9',
  },
  {
    name: 'Probate Leads — Tarrant Co.',
    audience: 'Executor contacts, Q2',
    format: 'Yellow letter',
    pieces: 940,
    status: 'proof',
    statusLabel: 'Proof ready',
    response: '—',
    inHome: 'Awaiting OK',
  },
  {
    name: 'High-Equity 65+ — Pinellas',
    audience: '20+ yrs owned, no lien',
    format: 'Postcard 6×9',
    pieces: 5200,
    status: 'delivered',
    statusLabel: 'Delivered',
    response: '3.9%',
    inHome: 'Jun 28',
  },
  {
    name: 'Code Violations — Fresno',
    audience: 'Open cases, 90 days',
    format: 'Yellow letter',
    pieces: 760,
    status: 'mailed',
    statusLabel: 'Mailed',
    response: '5.4%',
    inHome: 'Jul 8',
  },
  {
    name: 'Tired Landlords Q3',
    audience: '3+ units, 10+ yrs held',
    format: 'Letter, #10 window',
    pieces: 3400,
    status: 'draft',
    statusLabel: 'Draft',
    response: '—',
    inHome: '—',
  },
];

export interface Order {
  id: string;
  campaign: string;
  pieces: number;
  amount: string;
  status: CampaignStatus;
  statusLabel: string;
  progress: number;
  eta: string;
}

export const ORDERS: readonly Order[] = [
  {
    id: 'YLS-20841',
    campaign: 'Absentee Owners — Maricopa Co.',
    pieces: 2500,
    amount: '$2,187.50',
    status: 'production',
    statusLabel: 'In production',
    progress: 62,
    eta: 'In-home Jul 9–11',
  },
  {
    id: 'YLS-20838',
    campaign: 'Pre-Foreclosure Follow-Up #3',
    pieces: 1180,
    amount: '$1,079.30',
    status: 'mailed',
    statusLabel: 'Mailed',
    progress: 84,
    eta: 'First scans Jul 7',
  },
  {
    id: 'YLS-20834',
    campaign: 'Probate Leads — Tarrant Co.',
    pieces: 940,
    amount: '$822.50',
    status: 'proof',
    statusLabel: 'Proof awaiting approval',
    progress: 28,
    eta: 'Hold — not captured',
  },
  {
    id: 'YLS-20829',
    campaign: 'High-Equity 65+ — Pinellas',
    pieces: 5200,
    amount: '$3,588.00',
    status: 'delivered',
    statusLabel: 'Delivered',
    progress: 100,
    eta: 'Completed Jun 28',
  },
];

export interface TrackingStep {
  label: string;
  date: string;
  note?: string;
  state: 'done' | 'current' | 'pending';
}

export interface TrackedOrder {
  id: string;
  name: string;
  qty: string;
  steps: readonly TrackingStep[];
}

export const TRACKED_ORDER: TrackedOrder = {
  id: 'ORDER YLS-20841',
  name: 'Absentee Owners — Maricopa Co.',
  qty: '2,500',
  steps: [
    {
      label: 'Proof approved',
      date: 'Jul 2',
      note: 'Annotated PDF signed off by you',
      state: 'done',
    },
    {
      label: 'Printed & inserted',
      date: 'Jul 3',
      note: 'Yellow letter, hand-addressed style',
      state: 'done',
    },
    {
      label: 'Entered USPS — SCF Phoenix AZ',
      date: 'Jul 5',
      note: 'IMb scans arriving from 850–853',
      state: 'current',
    },
    {
      label: 'Estimated in-home',
      date: 'Jul 9–11',
      state: 'pending',
    },
  ],
};

export interface ZipRow {
  zip: string;
  city: string;
  pieces: number;
  scanned: string;
  delivered: string;
}

/** Quiet dense-table data for the style tile — per-ZIP delivery ops. */
export const ZIP_ROWS: readonly ZipRow[] = [
  { zip: '85021', city: 'Phoenix AZ', pieces: 412, scanned: '96%', delivered: '71%' },
  { zip: '85032', city: 'Phoenix AZ', pieces: 388, scanned: '94%', delivered: '68%' },
  { zip: '85254', city: 'Scottsdale AZ', pieces: 341, scanned: '97%', delivered: '74%' },
  { zip: '85304', city: 'Glendale AZ', pieces: 296, scanned: '92%', delivered: '63%' },
  { zip: '85374', city: 'Surprise AZ', pieces: 244, scanned: '95%', delivered: '66%' },
];
