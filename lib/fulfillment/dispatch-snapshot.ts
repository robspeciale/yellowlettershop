// New orders freeze the server-validated rows at checkout. Only older orders
// without this field return null and must stay on hold until reconciled.
export function fulfillmentRecipients(
  state: { fulfillmentRecipients?: unknown } | null | undefined
): Record<string, unknown>[] | null {
  if (!state || !Object.prototype.hasOwnProperty.call(state, 'fulfillmentRecipients')) return null
  const rows = state.fulfillmentRecipients
  if (
    !Array.isArray(rows) || rows.length === 0 ||
    rows.some((row) => !row || typeof row !== 'object' || Array.isArray(row))
  ) {
    throw new Error('Invalid fulfillment recipient snapshot')
  }
  return rows
}
