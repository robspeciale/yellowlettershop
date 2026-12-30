type Row = Record<string, unknown>

const abbreviations: Record<string, string> = {
  STREET: 'ST', ROAD: 'RD', AVENUE: 'AVE', DRIVE: 'DR', BOULEVARD: 'BLVD',
  LANE: 'LN', COURT: 'CT', PLACE: 'PL', NORTH: 'N', SOUTH: 'S', EAST: 'E', WEST: 'W',
}

export function street(row: Row) {
  return [row.address_line_1, row.address_line_2].join(' ').toUpperCase()
    // "Apt #8" has one unit marker. The next token must be the unit number.
    .replace(/[.,]/g, '').replace(/\b(?:APARTMENT|APT|UNIT|SUITE|STE)\b(?:\s*#)?|#/g, ' UNIT ')
    .replace(/\s+/g, ' ').trim().split(' ').map(word => abbreviations[word] ?? word).join(' ')
}

// Only use this key to detect possible duplicates and exclusions. Reuse needs an exact address match.
export function postalKey(row: Row) {
  const zip = /^(\d{5})(?:-?\d{4})?$/.exec(String(row.zip ?? '').trim())
  const line = street(row)
  return zip && line ? zip[1] + '|' + line : null
}
