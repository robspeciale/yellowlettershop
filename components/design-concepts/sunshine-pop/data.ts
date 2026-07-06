/**
 * TEMPORARY — dev-only concept route sample data (sunshine-pop).
 * Realistic YLS product content: campaigns, orders, USPS tracking, stats.
 */

export type CampaignStatus = 'IN PRODUCTION' | 'DELIVERING' | 'DRAFT' | 'DELIVERED' | 'ON HOLD';

export interface Campaign {
  name: string;
  format: string;
  status: CampaignStatus;
  recipients: number;
  dateLabel: string;
  progress: number;
}

export const CAMPAIGNS: Campaign[] = [
  {
    name: 'Absentee Owners — Maricopa Q3',
    format: 'Yellow Letter',
    status: 'IN PRODUCTION',
    recipients: 2400,
    dateLabel: 'Drops Jul 9',
    progress: 68,
  },
  {
    name: 'Pre-Foreclosure — Tampa Bay',
    format: 'Postcard 6×9',
    status: 'DELIVERING',
    recipients: 1180,
    dateLabel: 'Dropped Jul 1',
    progress: 91,
  },
  {
    name: 'Probate Leads — Cook County',
    format: 'Handwritten + Check',
    status: 'DRAFT',
    recipients: 3750,
    dateLabel: 'Scheduled Jul 14',
    progress: 12,
  },
];

export interface Stat {
  label: string;
  value: number;
  decimals: number;
  suffix: string;
  delta: string;
}

export const STATS: Stat[] = [
  { label: 'Pieces in production', value: 12480, decimals: 0, suffix: '', delta: '+8% this week' },
  { label: 'Avg response rate', value: 4.7, decimals: 1, suffix: '%', delta: 'vs 0.5% industry' },
  { label: 'Active campaigns', value: 9, decimals: 0, suffix: '', delta: '3 dropping soon' },
  { label: 'Days proof → postage', value: 2.3, decimals: 1, suffix: '', delta: 'avg turnaround' },
];

export interface TrackingEvent {
  title: string;
  meta: string;
  time: string;
  hot: boolean;
}

export const TRACKING: TrackingEvent[] = [
  { title: 'Delivered — 1,072 pieces (91%)', meta: 'Pre-Foreclosure — Tampa Bay', time: '9:41 AM', hot: true },
  { title: 'Out for delivery — 610 pieces', meta: 'USPS Informed Visibility scan', time: '7:12 AM', hot: false },
  { title: 'Entered USPS facility — Phoenix AZ', meta: 'Absentee Owners — Maricopa Q3', time: 'Yesterday', hot: false },
  { title: 'CASS corrected 38 addresses', meta: 'List: probate-cook-jun.csv', time: 'Yesterday', hot: false },
  { title: 'Proof approved — payment captured', meta: 'Order #YL-30215 · $2,280.00', time: 'Jul 2', hot: false },
];

export interface OrderRow {
  id: string;
  campaign: string;
  pieces: string;
  format: string;
  status: CampaignStatus;
  mailDate: string;
  total: string;
}

export const ORDERS: OrderRow[] = [
  { id: 'YL-30221', campaign: 'Absentee Owners — Maricopa Q3', pieces: '2,400', format: 'Yellow Letter', status: 'IN PRODUCTION', mailDate: 'Jul 9', total: '$2,280.00' },
  { id: 'YL-30215', campaign: 'Pre-Foreclosure — Tampa Bay', pieces: '1,180', format: 'Postcard 6×9', status: 'DELIVERING', mailDate: 'Jul 1', total: '$743.40' },
  { id: 'YL-30208', campaign: 'Probate Leads — Cook County', pieces: '3,750', format: 'Handwritten + Check', status: 'DRAFT', mailDate: 'Jul 14', total: '$4,912.50' },
  { id: 'YL-30197', campaign: 'FSBO Follow-up — Austin', pieces: '640', format: 'Yellow Letter', status: 'DELIVERED', mailDate: 'Jun 24', total: '$608.00' },
  { id: 'YL-30189', campaign: 'Tired Landlords — Memphis', pieces: '1,925', format: 'Postcard 4×6', status: 'DELIVERED', mailDate: 'Jun 20', total: '$981.75' },
  { id: 'YL-30184', campaign: 'Code Violations — Jacksonville', pieces: '860', format: 'Yellow Letter', status: 'ON HOLD', mailDate: 'TBD', total: '$817.00' },
  { id: 'YL-30177', campaign: 'Inherited Homes — Sacramento', pieces: '1,310', format: 'Letter #10 Window', status: 'DELIVERED', mailDate: 'Jun 12', total: '$1,153.80' },
];

export const MARQUEE_ITEMS: string[] = [
  'REAL PEN HANDWRITING',
  'FIRST-CLASS POSTAGE',
  'CASS-CERTIFIED LISTS',
  '48-HOUR TURNAROUND',
  'PROOF BEFORE YOU PAY',
  'TRACKED TO THE MAILBOX',
];

export interface Swatch {
  name: string;
  hex: string;
  brand: boolean;
  darkText: boolean;
}

export const SWATCHES: Swatch[] = [
  { name: 'Logo yellow', hex: '#FBD364', brand: true, darkText: true },
  { name: 'Hover', hex: '#F6CF62', brand: true, darkText: true },
  { name: 'CTA', hex: '#E0B431', brand: true, darkText: true },
  { name: 'Yellow 400', hex: '#FACC15', brand: true, darkText: true },
  { name: 'Yellow 500', hex: '#EAB308', brand: true, darkText: true },
  { name: 'Ink', hex: '#221D11', brand: false, darkText: false },
  { name: 'Cream ground', hex: '#FFF7E6', brand: false, darkText: true },
  { name: 'Card', hex: '#FFFDF6', brand: false, darkText: true },
  { name: 'Tint', hex: '#FDEEC3', brand: false, darkText: true },
  { name: 'Coral pop', hex: '#FF6B4A', brand: false, darkText: true },
];
