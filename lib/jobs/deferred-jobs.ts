import type { JobType } from './job-mappers'

export const importUnavailable = {
  code: 'STANDALONE_IMPORT_UNAVAILABLE',
  error: 'Standalone spreadsheet imports are unavailable.',
} as const

export const validationUnavailable = {
  code: 'STANDALONE_VALIDATION_UNAVAILABLE',
  error: 'Standalone address validation is unavailable.',
} as const

export const jobUnavailable = {
  code: 'STANDALONE_JOB_UNAVAILABLE',
  error: 'This background task is unavailable. Check the saved list before trying again.',
} as const

// Legacy list utilities must not bypass the same restriction as HTTP and jobs.
export async function rejectStandaloneRows(): Promise<never> {
  throw new Error(importUnavailable.error)
}

// This queue has no verified processors. Never default a new or unknown type
// to runnable work. Order uploads, validation and exports use separate paths.
export function deferredJob(type: JobType) {
  if (type === 'import_spreadsheet') return importUnavailable
  if (type === 'validate_addresses') return validationUnavailable
  return jobUnavailable
}
