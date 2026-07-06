// TEMPORARY — dev-only concept route (round 3, "signal-press").
// Realistic direct-mail sample data: KPI stats, campaign press runs,
// dispatch/tracking scans, and a dense orders ledger.

export type PressStatus =
  | 'proof'
  | 'press'
  | 'transit'
  | 'delivered'
  | 'exception';

export const STATUS_LABEL: Record<PressStatus, string> = {
  proof: 'Proof review',
  press: 'On press',
  transit: 'In transit',
  delivered: 'Delivered',
  exception: 'Exception',
};

export interface KpiStat {
  label: string;
  /** Numeric part rendered by the odometer, formatted with separators. */
  value: string;
  suffix?: string;
  note: string;
}

export const KPI_STATS: KpiStat[] = [
  { label: 'Pieces on press', value: '18,240', note: '11 runs · 4 plants' },
  { label: 'Pieces in transit', value: '42,913', note: '31 active campaigns' },
  { label: 'Delivered this week', value: '12,406', note: '98.6% deliverability' },
  { label: 'Avg response rate', value: '3.1', suffix: '%', note: 'trailing 90 days' },
];

export interface CampaignRow {
  run: string;
  name: string;
  owner: string;
  product: string;
  qty: string;
  status: PressStatus;
  progress: number;
}

export const CAMPAIGNS: CampaignRow[] = [
  {
    run: 'RUN-0311',
    name: 'Pre-Foreclosure Q3 — Tampa',
    owner: 'R. Alvarez',
    product: 'Yellow Letter #10',
    qty: '4,120',
    status: 'transit',
    progress: 72,
  },
  {
    run: 'RUN-0310',
    name: 'Absentee Owners — Maricopa',
    owner: 'K. Osei',
    product: '6×9 Postcard',
    qty: '8,844',
    status: 'press',
    progress: 38,
  },
  {
    run: 'RUN-0308',
    name: 'Probate Leads — Cook County',
    owner: 'R. Alvarez',
    product: 'Yellow Letter #10',
    qty: '5,006',
    status: 'proof',
    progress: 8,
  },
  {
    run: 'RUN-0305',
    name: 'Just Sold — Oak Park Farm',
    owner: 'M. Brandt',
    product: '4×6 Postcard',
    qty: '12,500',
    status: 'delivered',
    progress: 100,
  },
  {
    run: 'RUN-0302',
    name: 'Expired Listings — Charlotte',
    owner: 'D. Whitfield',
    product: 'Yellow Letter #10',
    qty: '2,980',
    status: 'transit',
    progress: 64,
  },
  {
    run: 'RUN-0299',
    name: 'Open House — Maple Grove',
    owner: 'M. Brandt',
    product: '5×7 Postcard',
    qty: '3,300',
    status: 'exception',
    progress: 51,
  },
];

export interface DispatchRow {
  tracking: string;
  campaign: string;
  event: string;
  stamp: string;
  status: PressStatus;
}

export const DISPATCH_LOG: DispatchRow[] = [
  {
    tracking: 'YLS-88251-TPA',
    campaign: 'New Listing — Bayshore',
    event: 'Induction scan — Tampa NDC',
    stamp: '07/05 · 09:41',
    status: 'transit',
  },
  {
    tracking: 'YLS-88240-DFW',
    campaign: 'Open House — Maple Grove',
    event: 'Proof approved by client',
    stamp: '07/05 · 08:16',
    status: 'press',
  },
  {
    tracking: 'YLS-88214-TPA',
    campaign: 'Pre-Foreclosure Q3 — Tampa',
    event: 'Out for delivery — ZIP 33614',
    stamp: '07/04 · 17:02',
    status: 'transit',
  },
  {
    tracking: 'YLS-88209-ORD',
    campaign: 'Just Sold — Oak Park Farm',
    event: 'Delivery confirmed — 12,500 pcs',
    stamp: '07/04 · 11:48',
    status: 'delivered',
  },
  {
    tracking: 'YLS-88187-PHX',
    campaign: 'Absentee Owners — Maricopa',
    event: 'Address correction — 41 pcs NCOA',
    stamp: '07/03 · 15:27',
    status: 'exception',
  },
  {
    tracking: 'YLS-88155-ORD',
    campaign: 'Probate Leads — Cook County',
    event: 'Awaiting proof approval',
    stamp: '07/03 · 10:05',
    status: 'proof',
  },
];

export interface OrderRow {
  id: string;
  campaign: string;
  product: string;
  qty: string;
  status: PressStatus;
  tracking: string;
  total: string;
}

export const ORDERS: OrderRow[] = [
  {
    id: 'ORD-10412',
    campaign: 'Pre-Foreclosure Q3 — Tampa',
    product: 'Yellow Letter #10',
    qty: '4,120',
    status: 'transit',
    tracking: 'YLS-88214-TPA',
    total: '$3,542.20',
  },
  {
    id: 'ORD-10411',
    campaign: 'Absentee Owners — Maricopa',
    product: '6×9 Postcard',
    qty: '8,844',
    status: 'press',
    tracking: 'YLS-88187-PHX',
    total: '$5,215.96',
  },
  {
    id: 'ORD-10409',
    campaign: 'Probate Leads — Cook County',
    product: 'Yellow Letter #10',
    qty: '5,006',
    status: 'proof',
    tracking: 'YLS-88155-ORD',
    total: '$4,304.16',
  },
  {
    id: 'ORD-10405',
    campaign: 'Just Sold — Oak Park Farm',
    product: '4×6 Postcard',
    qty: '12,500',
    status: 'delivered',
    tracking: 'YLS-88209-ORD',
    total: '$6,875.00',
  },
  {
    id: 'ORD-10402',
    campaign: 'Expired Listings — Charlotte',
    product: 'Yellow Letter #10',
    qty: '2,980',
    status: 'delivered',
    tracking: 'YLS-88118-CLT',
    total: '$2,562.80',
  },
  {
    id: 'ORD-10398',
    campaign: 'Open House — Maple Grove',
    product: '5×7 Postcard',
    qty: '3,300',
    status: 'exception',
    tracking: 'YLS-88240-DFW',
    total: '$2,145.00',
  },
];

export const HERO_META = [
  'CASS-CERTIFIED VALIDATION',
  'NCOA MOVE-UPDATE',
  'PROOF BEFORE ANYTHING PRINTS',
  'PAY PER CAMPAIGN — NO SUBSCRIPTIONS',
] as const;
