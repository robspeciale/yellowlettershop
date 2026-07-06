// signal-yellow concept — sample mail pieces riding the conveyor hero.
// Realistic YLS product content: yellow letters + postcards for real-estate
// direct mail. Dev-only sample data, no real addresses.

export interface MailPiece {
  id: string;
  kind: 'letter' | 'postcard';
  face?: string;
  addressee: string;
  line1: string;
  line2: string;
  campaign: string;
  stat: string;
  statLabel: string;
  detail: string;
  tracking: string;
  priority?: boolean;
}

export const MAIL_PIECES: MailPiece[] = [
  {
    id: 'mp-01',
    kind: 'letter',
    addressee: 'Marcus & Dena Whitfield',
    line1: '4187 Cypress Bend Dr',
    line2: 'Tampa, FL 33614-2205',
    campaign: 'Pre-Foreclosure Q3 — Tampa',
    stat: '4.2%',
    statLabel: 'Response rate',
    detail: '4,120 DELIVERED · 173 SELLER CALLS',
    tracking: 'YLS-88214-TPA',
    priority: true,
  },
  {
    id: 'mp-02',
    kind: 'postcard',
    face: 'Just sold',
    addressee: 'Current Resident',
    line1: '922 Oak Park Ave',
    line2: 'Oak Park, IL 60302-1911',
    campaign: 'Just Sold — Oak Park Farm',
    stat: '12,500',
    statLabel: 'Pieces delivered',
    detail: '6×9 POSTCARD · FIRST-CLASS',
    tracking: 'YLS-88209-ORD',
  },
  {
    id: 'mp-03',
    kind: 'letter',
    addressee: 'Rosa Delgado Trust',
    line1: '77 E Monterey Way',
    line2: 'Phoenix, AZ 85012-1408',
    campaign: 'Absentee Owners — Maricopa',
    stat: '3.1%',
    statLabel: 'Response rate',
    detail: '8,844 DELIVERED · HANDWRITTEN FONT',
    tracking: 'YLS-88187-PHX',
  },
  {
    id: 'mp-04',
    kind: 'postcard',
    face: 'Open house',
    addressee: 'The Nguyen Family',
    line1: '310 Maple Grove Ln',
    line2: 'Plano, TX 75023-4416',
    campaign: 'Open House — Maple Grove',
    stat: '98.6%',
    statLabel: 'Deliverability',
    detail: 'CASS + NCOA VERIFIED LIST',
    tracking: 'YLS-88240-DFW',
  },
  {
    id: 'mp-05',
    kind: 'letter',
    addressee: 'Estate of H. Kowalski',
    line1: '1530 W Augusta Blvd',
    line2: 'Chicago, IL 60642-3902',
    campaign: 'Probate Leads — Cook County',
    stat: '217',
    statLabel: 'Seller calls',
    detail: '5,006 DELIVERED · 3 TOUCHES',
    tracking: 'YLS-88155-ORD',
    priority: true,
  },
  {
    id: 'mp-06',
    kind: 'postcard',
    face: 'New listing',
    addressee: 'Current Resident',
    line1: '48 Bayshore Terrace',
    line2: 'St. Petersburg, FL 33701-2210',
    campaign: 'New Listing — Bayshore',
    stat: '48 hrs',
    statLabel: 'Proof to press',
    detail: 'APPROVED 07/03 · SHIPPED 07/05',
    tracking: 'YLS-88251-TPA',
  },
  {
    id: 'mp-07',
    kind: 'letter',
    addressee: 'Gerald & Faye Okafor',
    line1: '2205 Larkspur Ct',
    line2: 'Charlotte, NC 28211-3307',
    campaign: 'Expired Listings — Q3',
    stat: '6.8×',
    statLabel: 'ROI on spend',
    detail: '2,980 DELIVERED · 41 LISTINGS WON',
    tracking: 'YLS-88118-CLT',
  },
];
