/**
 * Command Deck — mail tracking mock data.
 *
 * Represents the "Mail Tracking" feature concept: real mail-piece batches
 * moving from the fulfillment hub to destination markets. In production
 * this would be sourced from order/fulfillment records (piece counts,
 * carrier scans, statuses); here it is a representative static dataset so
 * the signature interactive moment has something real to render and the
 * HUD readouts have real numbers to aggregate.
 */

export type MailPieceStatus = 'processing' | 'in-transit' | 'delivered' | 'delayed';

export interface MailFlightRecord {
  id: string;
  campaign: string;
  destCity: string;
  destState: string;
  lon: number;
  lat: number;
  pieces: number;
  status: MailPieceStatus;
  carrier: string;
  etaLabel: string;
}

export const HUB = {
  name: 'Kansas City, MO',
  label: 'Fulfillment Hub',
  lon: -94.58,
  lat: 39.1,
} as const;

/** Status -> accent color, shared by blips, arcs, and the HUD legend. */
export const STATUS_COLORS: Record<MailPieceStatus, string> = {
  'in-transit': '#2fe6c4',
  processing: '#ffb13b',
  delivered: '#5c6b74',
  delayed: '#ff5c5c',
};

export const STATUS_LABELS: Record<MailPieceStatus, string> = {
  'in-transit': 'In Transit',
  processing: 'Press Queue',
  delivered: 'Delivered',
  delayed: 'Delayed',
};

export const MAIL_FLIGHTS: ReadonlyArray<MailFlightRecord> = [
  {
    id: 'flt-001',
    campaign: 'Absentee Owner Farm — Round 3',
    destCity: 'Phoenix',
    destState: 'AZ',
    lon: -112.07,
    lat: 33.45,
    pieces: 3200,
    status: 'in-transit',
    carrier: 'USPS Standard',
    etaLabel: 'ETA 2d',
  },
  {
    id: 'flt-002',
    campaign: 'Expired Listings — Farm 14C',
    destCity: 'Denver',
    destState: 'CO',
    lon: -104.99,
    lat: 39.74,
    pieces: 1800,
    status: 'in-transit',
    carrier: 'USPS First-Class',
    etaLabel: 'ETA 1d',
  },
  {
    id: 'flt-003',
    campaign: 'Just Sold Postcard — Uptown Loop',
    destCity: 'Dallas',
    destState: 'TX',
    lon: -96.8,
    lat: 32.78,
    pieces: 2450,
    status: 'processing',
    carrier: 'USPS Standard',
    etaLabel: 'Press queue',
  },
  {
    id: 'flt-004',
    campaign: 'Probate Leads — Q3 Batch',
    destCity: 'Atlanta',
    destState: 'GA',
    lon: -84.39,
    lat: 33.75,
    pieces: 960,
    status: 'in-transit',
    carrier: 'USPS First-Class',
    etaLabel: 'ETA 3d',
  },
  {
    id: 'flt-005',
    campaign: 'FSBO Conversion — West Loop',
    destCity: 'Chicago',
    destState: 'IL',
    lon: -87.63,
    lat: 41.88,
    pieces: 1420,
    status: 'delayed',
    carrier: 'USPS Standard',
    etaLabel: 'Delay — weather hold',
  },
  {
    id: 'flt-006',
    campaign: 'Renewal Reminder — Farm 22',
    destCity: 'Charlotte',
    destState: 'NC',
    lon: -80.84,
    lat: 35.23,
    pieces: 640,
    status: 'delivered',
    carrier: 'USPS First-Class',
    etaLabel: 'Delivered',
  },
  {
    id: 'flt-007',
    campaign: 'New Movers Welcome Kit',
    destCity: 'Seattle',
    destState: 'WA',
    lon: -122.33,
    lat: 47.61,
    pieces: 2100,
    status: 'in-transit',
    carrier: 'USPS Standard',
    etaLabel: 'ETA 4d',
  },
  {
    id: 'flt-008',
    campaign: 'Luxury Listing Announce',
    destCity: 'Miami',
    destState: 'FL',
    lon: -80.19,
    lat: 25.76,
    pieces: 850,
    status: 'in-transit',
    carrier: 'USPS First-Class',
    etaLabel: 'ETA 2d',
  },
  {
    id: 'flt-009',
    campaign: 'Circle Prospecting — 90210',
    destCity: 'Los Angeles',
    destState: 'CA',
    lon: -118.24,
    lat: 34.05,
    pieces: 4200,
    status: 'in-transit',
    carrier: 'USPS Standard',
    etaLabel: 'ETA 3d',
  },
  {
    id: 'flt-010',
    campaign: 'Open House Invite — Back Bay',
    destCity: 'Boston',
    destState: 'MA',
    lon: -71.06,
    lat: 42.36,
    pieces: 520,
    status: 'processing',
    carrier: 'USPS First-Class',
    etaLabel: 'Press queue',
  },
  {
    id: 'flt-011',
    campaign: 'Farm Anniversary Mailer',
    destCity: 'Minneapolis',
    destState: 'MN',
    lon: -93.27,
    lat: 44.98,
    pieces: 1275,
    status: 'in-transit',
    carrier: 'USPS Standard',
    etaLabel: 'ETA 2d',
  },
  {
    id: 'flt-012',
    campaign: 'Investor Cash Offer Blast',
    destCity: 'Las Vegas',
    destState: 'NV',
    lon: -115.14,
    lat: 36.17,
    pieces: 3050,
    status: 'in-transit',
    carrier: 'USPS Standard',
    etaLabel: 'ETA 3d',
  },
  {
    id: 'flt-013',
    campaign: 'Sphere of Influence — Holidays',
    destCity: 'Columbus',
    destState: 'OH',
    lon: -82.99,
    lat: 39.96,
    pieces: 410,
    status: 'delivered',
    carrier: 'USPS First-Class',
    etaLabel: 'Delivered',
  },
  {
    id: 'flt-014',
    campaign: 'Renter to Buyer Pathway',
    destCity: 'Portland',
    destState: 'OR',
    lon: -122.68,
    lat: 45.52,
    pieces: 1690,
    status: 'in-transit',
    carrier: 'USPS Standard',
    etaLabel: 'ETA 4d',
  },
];
