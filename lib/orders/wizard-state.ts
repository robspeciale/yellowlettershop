import type { OrderState, ListDataSelection, FPDDesignData } from '@/types/orders'
import type { DesignerDocument } from '@/types/designer'
import { hasDesignLayout } from '@/components/designer/design-document'
import { completeAddress, selectedMailingSchema } from './mailing-options'
import { eligiblePostage } from './pricing'
import { wizardReceipt } from './wizard-validation'

const required = ['first_name', 'last_name', 'address_line_1', 'city', 'state', 'zip_code']

export function hasMappedRecipients(state: OrderState) {
  const list = state.dataAndMapping?.listData ?? state.listData
  const mapping = state.dataAndMapping?.columnMapping ?? state.columnMapping
  if (list?.useMailingData === false || list?.dataSource === 'melissa_data' || list?.melissaDataCriteria ||
      (list?.selectedListId && list.manualRecords?.length) || (list?.selectedRecords != null &&
        (!Array.isArray(list.selectedRecords) || list.selectedRecords.length))) return false
  const saved = list?.uploadedFile || list?.dataSource === 'upload' ||
    list?.dataSource === 'mlm_select' || list?.selectedListId
  if (saved ? !list?.selectedListId || !mapping?.isComplete : !list?.manualRecords?.length) return false
  return required.every(key => {
    const value = mapping?.mappedFields?.[key]
    return typeof value === 'string' && value.trim().length > 0
  })
}

export function hasValidation(state: Partial<OrderState>, now = Date.now()) {
  return (wizardReceipt(state, now)?.deliverableRecords ?? 0) > 0
}

export function hasSavedSender(state: OrderState) {
  const sender = state.designAndContent?.contactCard ?? state.contactCard
  const card = sender?.contactCardData
  if (!sender || typeof sender.contactCardId !== 'string' || !sender.contactCardId.trim() ||
      !card || (card.id != null && card.id !== sender.contactCardId) ||
      (state.contactCard && sender.contactCardId !== state.contactCard.contactCardId)) return false
  return [card.firstName, card.lastName, card.company].some(value => typeof value === 'string' && value.trim()) &&
    completeAddress(card.address)
}

export function hasMailingSelection(state: OrderState) {
  const options = state.campaignSettings?.mailingOptions ?? state.mailingOptions
  if (options?.serviceLevel !== 'full_service' || !selectedMailingSchema.safeParse(options).success) return false
  const format = (state.designAndContent?.design ?? state.design)?.designJson?.formatId
  const count = (state.accuzipValidation ?? state.addressValidation)?.deliverableRecords ?? 0
  return options.includePostage === true && options.mailPieceFormat === format &&
    eligiblePostage(options.postageType, count, format)
}

export function canApprove(state: OrderState, now = Date.now()) {
  return Boolean(hasValidation(state, now) && state.approval?.approvalId && state.approval.termsAccepted && state.approval.designLocked &&
    state.pricing?.previewId && state.approval.previewId === state.pricing.previewId &&
    (state.pricing.previewExpiresAt ?? 0) > now &&
    state.pricing?.quoteRevision && state.approval.quoteRevision === state.pricing.quoteRevision)
}

export function hasSavedArtwork(state: OrderState) {
  const design = state.designAndContent?.design ?? state.design
  const id = design?.designId
  const art = design?.designJson
  return typeof id === 'string' && Boolean(id.trim()) && id !== 'local-design-draft' &&
    hasDesignLayout(art) && (art.designId === undefined || art.designId === id)
}

export function savedArtwork(designId: string, document: DesignerDocument): FPDDesignData {
  if (!designId || !hasDesignLayout(document) || (document.designId !== undefined && document.designId !== designId)) throw new Error('Incomplete saved design')
  const matches = JSON.stringify(document.pages).matchAll(/\{\{([a-zA-Z_][a-zA-Z0-9_]*)\}\}/g)
  return {
    designId,
    designJson: document,
    variablesUsed: Array.from(new Set(Array.from(matches, m => m[1]))).sort(),
    isCustomDesign: true
  }
}

// Keep the two wizard representations synchronized until every step uses the nested fields.
export function updateWizard(prev: OrderState, change: Partial<OrderState>): OrderState {
  const next = { ...prev, ...change, updatedAt: new Date() }
  if ('listData' in change || 'columnMapping' in change || change.dataAndMapping) {
    const listData = change.dataAndMapping?.listData ?? change.listData ??
      prev.dataAndMapping?.listData ?? prev.listData ?? { useMailingData: true }
    const columnMapping = change.dataAndMapping ? change.dataAndMapping.columnMapping :
      'columnMapping' in change ? change.columnMapping : prev.dataAndMapping?.columnMapping ?? prev.columnMapping
    Object.assign(next, { listData, columnMapping, dataAndMapping: { listData, columnMapping } })
    delete next.validationJobId
    next.addressValidation = next.accuzipValidation = next.validationReview = undefined
  } else if ('validationReview' in change) {
    delete next.validationJobId
    next.addressValidation = next.accuzipValidation = undefined
  } else if ('addressValidation' in change || 'accuzipValidation' in change) {
    next.validationReview = undefined
    delete next.validationJobId
    next.addressValidation = next.accuzipValidation = change.addressValidation ?? change.accuzipValidation
  }

  if ('contactCard' in change || 'design' in change || change.designAndContent) {
    const contactCard = change.designAndContent?.contactCard ??
      ('contactCard' in change ? change.contactCard : prev.designAndContent?.contactCard ?? prev.contactCard)
    const design = change.designAndContent?.design ??
      ('design' in change ? change.design : prev.designAndContent?.design ?? prev.design)
    Object.assign(next, { contactCard, design, designAndContent: { contactCard, design } })
    const oldArtwork = (prev.designAndContent?.design ?? prev.design)?.designJson
    const oldSender = prev.designAndContent?.contactCard ?? prev.contactCard
    const options = prev.campaignSettings?.mailingOptions ?? prev.mailingOptions
    const campaignOptions = prev.campaignSettings?.campaignOptions ?? prev.campaignOptions
    const sizeChanged = design?.designJson?.formatId !== oldArtwork?.formatId ||
      design?.designJson?.orientation !== oldArtwork?.orientation
    const senderChanged = contactCard?.contactCardId !== oldSender?.contactCardId ||
      JSON.stringify(contactCard?.contactCardData?.address) !== JSON.stringify(oldSender?.contactCardData?.address)
    if (sizeChanged || senderChanged) {
      // Never convert a previously selected service or schedule on a sender
      // change. Require a new address before returning to Review.
      const mailingOptions = sizeChanged && options?.serviceLevel === 'full_service'
        ? undefined : senderChanged && options ? { ...options, shippingAddress: undefined } : options
      Object.assign(next, { mailingOptions, campaignOptions, campaignSettings: { mailingOptions, campaignOptions } })
    }
  }
  if ('mailingOptions' in change || 'campaignOptions' in change || change.campaignSettings) {
    const mailingOptions = change.campaignSettings?.mailingOptions ??
      ('mailingOptions' in change ? change.mailingOptions : prev.campaignSettings?.mailingOptions ?? prev.mailingOptions)
    const campaignOptions = change.campaignSettings?.campaignOptions ??
      ('campaignOptions' in change ? change.campaignOptions : prev.campaignSettings?.campaignOptions ?? prev.campaignOptions)
    Object.assign(next, { mailingOptions, campaignOptions, campaignSettings: { mailingOptions, campaignOptions } })
  }

  if (prev.validationReview !== next.validationReview || prev.dataAndMapping !== next.dataAndMapping ||
      prev.addressValidation !== next.addressValidation ||
      prev.accuzipValidation !== next.accuzipValidation || prev.designAndContent !== next.designAndContent ||
      prev.campaignSettings !== next.campaignSettings) {
    next.pricing = undefined
    next.approval = undefined
    next.payment = undefined
  } else if ('pricing' in change && (prev.pricing?.previewId !== change.pricing?.previewId ||
      prev.pricing?.quoteRevision !== change.pricing?.quoteRevision ||
      prev.pricing?.totalPrice !== change.pricing?.totalPrice)) {
    next.approval = undefined
    next.payment = undefined
  } else if ('approval' in change) {
    next.payment = undefined
  }
  return next
}

function persistedList(list: ListDataSelection | undefined) {
  if (!list) return
  const copy = { ...list }
  delete copy.uploadedFile
  return copy
}

export function draftPayload(state: OrderState) {
  const listData = persistedList(state.dataAndMapping?.listData ?? state.listData)
  const columnMapping = state.dataAndMapping?.columnMapping ?? state.columnMapping
  const draft = {
    ...state, listData, columnMapping, isDraft: true,
    design: state.design ?? state.designAndContent?.design,
    contactCard: state.contactCard ?? state.designAndContent?.contactCard,
    mailingOptions: state.campaignSettings?.mailingOptions ?? state.mailingOptions,
    campaignOptions: state.campaignSettings?.campaignOptions ?? state.campaignOptions,
    dataAndMapping: listData ? { listData, columnMapping } : undefined,
    currentStepValid: false, payment: undefined, approval: undefined, pricing: undefined
  }
  // Never resume directly in checkout. Older drafts may lack a persisted list or validation mode.
  if (!hasMappedRecipients(draft)) draft.step = 1
  else if (draft.step > 2 && !hasValidation(draft)) draft.step = 2
  else if (draft.step > 3 && (!hasSavedArtwork(draft) || !hasSavedSender(draft))) draft.step = 3
  else if (draft.step > 4 && (!hasMailingSelection(draft) ||
    !completeAddress(draft.mailingOptions?.shippingAddress) || !draft.campaignOptions ||
    draft.campaignOptions.isSplitCampaign || draft.campaignOptions.isRepeating || draft.campaignOptions.scheduledStartDate)) draft.step = 4
  else if (draft.step > 5) draft.step = 5
  return draft
}
