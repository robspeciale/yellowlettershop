// TEMPORARY — new-ui-001 concept exploration ("generative-signal").
// Pure data, no side effects: color/type reference tables for the style
// tile, plus the placeholder template catalogue for the gallery section.
// Not wired to the shadcn/HSL token system in app/globals.css on purpose —
// this concept defines its own closed palette (see generative-signal.module.css).

export interface ColorSwatch {
  name: string;
  variable: string;
  hex: string;
  usage: string;
}

export const colorSwatches: ColorSwatch[] = [
  { name: 'Void', variable: '--gs-void', hex: '#0A0712', usage: 'Base canvas' },
  { name: 'Ink', variable: '--gs-ink', hex: '#150F22', usage: 'Panels' },
  { name: 'Ink Raised', variable: '--gs-ink-raised', hex: '#1E1533', usage: 'Elevated cards' },
  { name: 'Signal Magenta', variable: '--gs-magenta', hex: '#FF3D8A', usage: 'Primary accent' },
  { name: 'Signal Cyan', variable: '--gs-cyan', hex: '#23E8D6', usage: 'Secondary accent' },
  { name: 'Signal Violet', variable: '--gs-violet', hex: '#8A6BFF', usage: 'Tertiary accent' },
  { name: 'Signal Ember', variable: '--gs-ember', hex: '#FF7D3C', usage: 'Warm counterpoint' },
  { name: 'Text Primary', variable: '--gs-text', hex: '#F5F1FA', usage: 'Headlines & body' },
];

export interface TypeScaleRow {
  label: string;
  sizeLabel: string;
  family: 'display' | 'body' | 'mono';
  sample: string;
  className: string;
}

export const typeScale: TypeScaleRow[] = [
  {
    label: 'Display / Jumbo',
    sizeLabel: 'clamp(52, 104) / 500',
    family: 'display',
    sample: 'Cut the noise',
    className: 'jumbo',
  },
  {
    label: 'Display / XL',
    sizeLabel: 'clamp(36, 60) / 600',
    family: 'display',
    sample: 'Signal, not noise',
    className: 'xl',
  },
  {
    label: 'Display / LG',
    sizeLabel: 'clamp(24, 36) / 600',
    family: 'display',
    sample: 'Every mailer, tuned',
    className: 'lg',
  },
  {
    label: 'Body / LG',
    sizeLabel: '19px / 400',
    family: 'body',
    sample: 'Direct mail that feels engineered, not templated.',
    className: 'bodyLg',
  },
  {
    label: 'Body / MD',
    sizeLabel: '16px / 400',
    family: 'body',
    sample: 'Precision targeting, personalized at scale.',
    className: 'bodyMd',
  },
  {
    label: 'Mono / Tag',
    sizeLabel: '12px / 500',
    family: 'mono',
    sample: 'SIG-004 // BROADCAST',
    className: 'monoTag',
  },
];

export interface TemplateItem {
  id: string;
  title: string;
  category: string;
  gradient: readonly [string, string];
}

export const templateItems: TemplateItem[] = [
  { id: 'just-listed', title: 'Just Listed', category: 'Real Estate', gradient: ['#FF3D8A', '#8A6BFF'] },
  { id: 'just-sold', title: 'Just Sold', category: 'Real Estate', gradient: ['#23E8D6', '#8A6BFF'] },
  { id: 'farming-postcard', title: 'Neighborhood Farm', category: 'Recurring', gradient: ['#FF7D3C', '#FF3D8A'] },
  { id: 'open-house', title: 'Open House', category: 'Event', gradient: ['#8A6BFF', '#23E8D6'] },
  { id: 'expired-listing', title: 'Expired Listing', category: 'Prospecting', gradient: ['#FF3D8A', '#FF7D3C'] },
  { id: 'market-update', title: 'Market Update', category: 'Newsletter', gradient: ['#23E8D6', '#FF7D3C'] },
];
