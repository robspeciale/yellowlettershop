/**
 * TEMPORARY — dev-only concept route ("golden-hour"), not shipping UI.
 * Realistic sample product data: campaigns, KPIs, and one order's
 * tracking timeline. Static — proves the system on real content shapes.
 */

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

export interface Stat {
  label: string;
  value: string;
  delta: string;
  hint: string;
  spark: readonly number[];
}

export const STATS: readonly Stat[] = [
  {
    label: 'Pieces in production',
    value: '8,340',
    delta: '+12%',
    hint: 'vs. last week',
    spark: [22, 30, 26, 38, 34, 46, 44, 58, 52, 64],
  },
  {
    label: 'Response rate · 90d',
    value: '4.7%',
    delta: '+0.6 pt',
    hint: 'across 12 campaigns',
    spark: [30, 28, 34, 33, 40, 38, 44, 43, 47, 50],
  },
  {
    label: 'Active campaigns',
    value: '12',
    delta: '3 mailing',
    hint: 'this week',
    spark: [20, 26, 24, 30, 36, 34, 40, 44, 42, 48],
  },
  {
    label: 'Revenue attributed',
    value: '$86,200',
    delta: '+$14k',
    hint: 'closed from mail leads',
    spark: [12, 20, 18, 28, 26, 36, 42, 40, 52, 60],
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
