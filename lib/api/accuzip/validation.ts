import 'server-only'
import type { Progress } from '@/lib/orders/validation-receipt'
import { cassResults } from './cass-results'
import { DirectMail, ProviderError, type BatchRow } from './direct-mail'
import { providerAvailable } from '../../orders/accuzip-mode'

// The Direct Mail license does not cover point-of-entry validation.
export async function validateAddress(address: {
  line1: string, line2?: string, city: string, state: string, zip: string,
}): Promise<{
  valid: boolean
  standardized?: { line1: string, line2?: string, city: string, state: string, zip: string, plus4?: string }
  errors?: string[]
}> {
  if (!address.line1.trim()) return { valid: false, errors: ['An address is required.'] }
  return { valid: false, errors: ['New address checks require a batch of at least two recipients.'] }
}

export async function batchValidateRecords(
  records: BatchRow[],
  validationType: 'address' | 'full' = 'address',
  report?: Progress, resume?: string
) {
  if (validationType !== 'address') throw new Error('Only address validation is supported')
  if (!report || !providerAvailable(records.length)) throw new ProviderError('configuration')
  const client = new DirectMail(process.env.ACCUZIP_API_KEY ?? '')
  if (resume) return cassResults(await client.resumeConfirmed(resume, records.length), records)
  const id = await client.upload(records, report)
  await client.process(id, records.length, report)
  return cassResults(await client.download(id), records)
}
