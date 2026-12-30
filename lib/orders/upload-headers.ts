// Compare labels after compatibility normalization, without rewriting the
// customer's original spelling or values in the selected mailing fields.
export function uniqueUploadHeaders(headers: readonly string[]): boolean {
  const seen = new Set<string>()
  for (const label of headers) {
    const key = label.normalize('NFKC').trim().toLowerCase()
    if (!key || seen.has(key) || key === '__proto__' || key === 'constructor' || key === 'prototype' ||
        /[\uFFFD\p{Cc}\p{Cf}\p{Cs}\p{Zl}\p{Zp}]/u.test(label)) return false
    seen.add(key)
  }
  return seen.size > 0
}

export function damagedCell(value: unknown) {
  return typeof value === 'string' && /[\u0000\uFFFD\p{Cs}]/u.test(value)
}

export function uploadObjects(table: string[][]): Record<string, string>[] {
  const [labels, ...records] = table
  if (!labels || !uniqueUploadHeaders(labels)) throw new Error('Each column needs a unique name.')
  const headers = labels.map(key => key.trim())
  return records.map(row => {
    if (row.length > headers.length && row.slice(headers.length).some(value => value !== '')) {
      throw new Error('Add a column name for every value before uploading.')
    }
    if (row.some(damagedCell)) throw new Error('Check the file encoding before uploading.')
    return Object.fromEntries(headers.map((key, i) => [key, row[i] ?? '']))
  })
}
