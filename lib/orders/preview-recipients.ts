import { mapRowToRecipientDTO } from '../../components/designer/preview/recipient-dto'
import { evaluateOwnedFinishedJob, type ValidationJobRow, type VerifiedRecipient } from './validation-job'

export function previewRecipient(row: VerifiedRecipient, index: number) {
  // Prefer the canonical approved fields even if a source has extra columns
  // that happen to resemble saved-list column names.
  return mapRowToRecipientDTO({ ...row, id: String(index),
    address_line1: row.address_line_1, address_line2: row.address_line_2 })
}

export function orderPreviewRecipients(job: ValidationJobRow | null, userId: string, search: string) {
  const result = evaluateOwnedFinishedJob(job, userId)
  if (!result.ok) return null

  const term = search.trim().toLowerCase()
  const records = []
  for (const [index, row] of result.recipients.entries()) {
    const recipient = previewRecipient(row, index)
    if (term && ![recipient.firstName, recipient.lastName, recipient.addressLine1]
      .join(' ').toLowerCase().includes(term)) continue
    records.push(recipient)
    if (records.length === 25) break
  }
  return records
}
