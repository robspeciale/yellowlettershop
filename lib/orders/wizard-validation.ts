import { z } from 'zod'
import type { OrderState, ValidationResults } from '@/types/orders'
import { uploadSchema, validationSource } from './accuzip-intake'
import { currentValidation, validationSummary, type ValidationSummary } from './validation-summary'

const listId = z.string().uuid()

export function validationInput(state: Partial<OrderState>) {
  const list = state.dataAndMapping?.listData ?? state.listData
  const mapping = state.dataAndMapping?.columnMapping ?? state.columnMapping
  if (!list || !mapping || list.useMailingData === false || list.melissaDataCriteria ||
      list.dataSource === 'melissa_data' || (list.selectedRecords != null &&
        (!Array.isArray(list.selectedRecords) || !!list.selectedRecords.length))) return null
  if (list.selectedListId && list.manualRecords?.length) return null
  const listData = validationSource(list)
  const m = mapping.mappedFields
  if (!listData || !m) return null
  const pairs = {
    firstName: m.first_name, lastName: m.last_name, address: m.address_line_1, address2: m.address_line_2,
    city: m.city, state: m.state, zipCode: m.zip_code, email: m.email, phone: m.phone, company: m.company,
  }
  const columnMapping = Object.fromEntries(Object.entries(pairs).filter(([, v]) => v))
  const parsed = uploadSchema.safeParse({ columnMapping, listData })
  return parsed.success ? parsed.data : null
}

export type ValidationInput = NonNullable<ReturnType<typeof validationInput>>

export function sameCheck(a: ValidationSummary, b: ValidationSummary) {
  // "Reused" describes how we obtained a response, not the age of the evidence.
  return a.jobId === b.jobId && a.validationMode === b.validationMode &&
    a.totalRecords === b.totalRecords && a.deliverableRecords === b.deliverableRecords &&
    a.undeliverableRecords === b.undeliverableRecords && Date.parse(a.validatedAt) === Date.parse(b.validatedAt)
}

export function resultForDraft(receipt: ValidationSummary): ValidationResults {
  return {
    orderId: receipt.jobId, totalRecords: receipt.totalRecords,
    deliverableRecords: receipt.deliverableRecords, undeliverableRecords: receipt.undeliverableRecords,
    validationMode: receipt.validationMode, validatedAt: new Date(receipt.validatedAt),
    cassCertified: false, validationReport: [],
  }
}

function decode(job: ValidationResults & { jobId?: unknown }) {
  const date = job.validatedAt
  if (job.jobId !== undefined && job.jobId !== job.orderId) return null
  const parsed = validationSummary.safeParse({
    jobId: job.orderId, totalRecords: job.totalRecords,
    deliverableRecords: job.deliverableRecords, undeliverableRecords: job.undeliverableRecords,
    validationMode: job.validationMode,
    validatedAt: date instanceof Date ? date.toJSON() : date, status: 'completed', reused: false,
  })
  return parsed.success ? parsed.data : null
}

// Cheap render-time checks only. The server independently verifies each
// selected row and owner before restoring a saved result or creating a proof.
export function wizardReceipt(state: Partial<OrderState>, now = Date.now()) {
  if (state.validationReview !== undefined) return null
  const job = state.accuzipValidation ?? state.addressValidation
  const legacy = state.validationJobId
  if (!job || (legacy !== undefined && legacy !== job.orderId)) return null
  const receipt = decode(job)
  if (!receipt || !currentValidation(receipt, now)) return null
  if (state.accuzipValidation && state.addressValidation && state.accuzipValidation !== state.addressValidation) {
    const alternate = decode(state.addressValidation)
    if (!alternate || !sameCheck(receipt, alternate)) return null
  }
  const list = state.dataAndMapping?.listData ?? state.listData
  const map = state.dataAndMapping?.columnMapping ?? state.columnMapping
  if (!list || list.useMailingData === false || list.uploadedFile || list.dataSource === 'melissa_data' ||
      list.melissaDataCriteria || (list.selectedRecords != null && (!Array.isArray(list.selectedRecords) ||
        list.selectedRecords.length > 0))) return null
  const total = receipt.totalRecords
  if ((list.totalRecords !== undefined && total !== list.totalRecords) ||
      (map?.recordCount !== undefined && total !== map.recordCount)) return null
  if (list.selectedListId) {
    if (list.manualRecords?.length || !listId.safeParse(list.selectedListId).success) return null
  } else if (!Array.isArray(list.manualRecords) || list.manualRecords.length !== total) return null
  return receipt
}

// A failed read is recoverable even after a save or navigation. Never count
// the held job as evidence for navigation, approval or payment.
export function pendingReceipt(state: Partial<OrderState>, now = Date.now()) {
  if (!state.validationReview || state.addressValidation || state.accuzipValidation ||
      state.validationJobId !== undefined) return null
  return wizardReceipt({ ...state, validationReview: undefined, addressValidation: state.validationReview }, now)
}
