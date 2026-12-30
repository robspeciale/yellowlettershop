// JSONB can reorder keys. Array order, wizard step and every field still count.
// Use the same representation to recover a save and bind a proof to the draft.
export function draftJSON(value: unknown) {
  return JSON.stringify(value, (_, current) => current && typeof current === 'object' && !Array.isArray(current)
    ? Object.fromEntries(Object.keys(current).sort().map(key => [key, current[key]])) : current)
}
