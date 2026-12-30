export type DispatchOutcome = {
  status: 'sent' | 'failed'
  error: string | null
  details?: Record<string, unknown>
}

/** A database failure after a successful send must leave the reservation in
 * place. Never convert that uncertain case into an automatic retry. */
export async function completeDispatchAttempt(
  send: () => Promise<DispatchOutcome>,
  record: (outcome: DispatchOutcome) => Promise<void>
): Promise<void> {
  const outcome = await send()
  await record(outcome)
  if (outcome.status === 'failed') throw new Error(outcome.error ?? 'Dispatch failed')
}

export async function sendDispatchEmail(
  email: string | null,
  send: (email: string) => Promise<boolean>
): Promise<DispatchOutcome> {
  if (!email) return { status: 'failed', error: 'Vendor has no contact email' }
  if (!(await send(email))) {
    return { status: 'failed', error: 'Dispatch email failed. Confirm receipt with the vendor before retrying' }
  }
  return { status: 'sent', error: null }
}
