import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { canApprove, draftPayload, hasMappedRecipients, hasValidation, savedArtwork, updateWizard } from '@/lib/orders/wizard-state'
import type { OrderState } from '@/types/orders'
import type { DesignerDocument } from '@/types/designer'

const listId = randomUUID()
const exampleAddress = { address_line_1: '100 Example Street', city: 'Boston', state: 'MA', zip_code: '02108' }

function checkout(): OrderState {
  const mappedFields = Object.fromEntries(['first_name', 'last_name', 'address_line_1', 'city', 'state', 'zip_code'].map(k => [k, k]))
  return {
    step: 6, isDraft: true,
    listData: { useMailingData: true, dataSource: 'upload', selectedListId: listId, totalRecords: 12 },
    columnMapping: { mappedFields, isComplete: true },
    accuzipValidation: { orderId: randomUUID(), validationMode: 'live', deliverableRecords: 12,
      totalRecords: 12, undeliverableRecords: 0, validatedAt: new Date(), validationReport: [] },
    design: { designId: 'design', designJson: { formatId: 'postcard_4x6', orientation: 'landscape', pages: { front: [{}], back: [] } } },
    contactCard: { contactCardId: 'sender', contactCardData: {
      firstName: 'Fictional', lastName: 'Sender', address: exampleAddress,
    } },
    mailingOptions: { serviceLevel: 'full_service', mailPieceFormat: 'postcard_4x6', includePostage: true,
      postageType: 'first_class_forever', paperStock: 'standard_14pt', finish: 'matte', shippingAddress: exampleAddress },
    campaignOptions: { isSplitCampaign: false, isRepeating: false },
    pricing: { totalPrice: 14.16, quoteRevision: 'rev1', previewId: 'one', previewExpiresAt: Date.now() + 1800000 },
    approval: { approvalId: 'receipt', termsAccepted: true, designLocked: true, quoteRevision: 'rev1', previewId: 'one' },
    payment: { status: 'authorized' }
  } as unknown as OrderState
}

describe('Order wizard recovery and checkout', () => {
  it('preserves unsupported services in drafts and requires an explicit change', () => {
    for (const serviceLevel of ['ship_processed', 'print_only'] as const) {
      const order = checkout()
      order.mailingOptions!.serviceLevel = serviceLevel
      const draft = draftPayload(order)
      assert.equal(draft.step, 4)
      assert.equal(draft.mailingOptions?.serviceLevel, serviceLevel)
    }
  })

  it('returns a reduced postcard mailing to postage selection without replacing the saved stamp', () => {
    const order = checkout()
    order.mailingOptions!.postageType = 'standard'
    order.listData!.totalRecords = 250
    order.accuzipValidation!.totalRecords = 250
    order.accuzipValidation!.deliverableRecords = 250
    assert.equal(draftPayload(order).step, 5)
    const reduced = updateWizard(order, { addressValidation: { ...order.accuzipValidation!, deliverableRecords: 249, undeliverableRecords: 1 } })
    const draft = draftPayload(reduced)
    assert.equal(draft.step, 4)
    assert.equal(draft.mailingOptions?.postageType, 'standard')
    assert.equal(reduced.pricing, undefined)
    assert.equal(reduced.approval, undefined)
    assert.equal(reduced.payment, undefined)
  })

  it('requires a saved list and complete nonempty mappings before leaving uploads', () => {
    const order = checkout()
    assert.equal(hasMappedRecipients(order), true)
    order.listData!.selectedListId = undefined
    assert.equal(hasMappedRecipients(order), false)
    order.listData!.selectedListId = listId
    order.columnMapping!.isComplete = false
    assert.equal(hasMappedRecipients(order), false)
    order.columnMapping!.isComplete = true
    order.columnMapping!.mappedFields.city = ' '
    assert.equal(hasMappedRecipients(order), false)
  })

  it('recovers the persisted list and proof review but never restores file handles, approval or payment', () => {
    const state = checkout()
    state.listData!.uploadedFile = {} as File
    const restored = draftPayload(state)
    assert.equal(restored.step, 5)
    assert.equal(restored.listData?.uploadedFile, undefined)
    assert.equal(restored.dataAndMapping?.listData.selectedListId, listId)
    assert.equal(restored.approval, undefined)
    assert.equal(restored.pricing, undefined)
    assert.equal(restored.payment, undefined)
  })

  it('returns incomplete historical selections to the first affected step', () => {
    const order = checkout()
    for (const field of ['paperStock', 'finish', 'shippingAddress']) {
      const mailingOptions = { ...order.mailingOptions!, [field]: undefined }
      assert.equal(draftPayload({ ...order, mailingOptions }).step, 4, field)
    }
    for (const contactCard of [undefined, {}, { contactCardId: 'sender' },
      { contactCardId: 'sender', contactCardData: { id: 'other', firstName: 'Different', address: exampleAddress } }]) {
      assert.equal(draftPayload({ ...order, contactCard } as OrderState).step, 3)
    }
    const invalid = { ...order, addressValidation: { ...order.accuzipValidation!, orderId: 'other' } }
    assert.equal(draftPayload(invalid).step, 2)
  })

  it('resumes nested sender and campaign options and preserves choices after an address change', () => {
    const current = checkout()
    const nested = { ...current, design: undefined, contactCard: undefined, mailingOptions: undefined,
      campaignOptions: undefined, designAndContent: { design: current.design, contactCard: current.contactCard },
      campaignSettings: { mailingOptions: current.mailingOptions, campaignOptions: current.campaignOptions } }
    const draft = draftPayload(nested)
    assert.equal(draft.step, 5)
    assert.deepEqual(draft.contactCard, current.contactCard)
    assert.deepEqual(draft.mailingOptions, current.mailingOptions)
    const saved = updateWizard(nested, { design: current.design })
    assert.deepEqual(saved.campaignSettings?.mailingOptions, current.mailingOptions)
    const manual = { ...current, campaignOptions: { ...current.campaignOptions!, isRepeating: true },
      mailingOptions: { ...current.mailingOptions!, serviceLevel: 'ship_processed' as const } }
    const changed = updateWizard(manual, { contactCard: { ...current.contactCard!, contactCardId: 'other' } })
    assert.equal(changed.mailingOptions?.shippingAddress, undefined)
    assert.equal(changed.mailingOptions?.serviceLevel, 'ship_processed')
    assert.equal(changed.mailingOptions?.postageType, current.mailingOptions!.postageType)
    assert.equal(changed.campaignOptions?.isRepeating, true)
    assert.equal(changed.pricing, undefined)
    assert.equal(changed.approval, undefined)
    assert.equal(draftPayload(changed).step, 4)
  })

  it('requires revalidation for older jobs and new recipients', () => {
    const order = checkout()
    order.accuzipValidation!.validationMode = undefined
    assert.equal(hasValidation(order), false)
    assert.equal(draftPayload(order).step, 2)
    const changed = updateWizard(checkout(), { listData: { useMailingData: true, selectedListId: 'new' } })
    assert.equal(changed.dataAndMapping?.listData.selectedListId, 'new')
    assert.equal(changed.accuzipValidation, undefined)
    assert.equal(changed.addressValidation, undefined)
    assert.equal(changed.payment, undefined)
    assert.equal(changed.approval, undefined)
    assert.equal(changed.pricing, undefined)
  })

  it('retains exact saved artwork and invalidates pricing after design size changes', () => {
    const doc = { formatId: 'postcard_6x9', orientation: 'portrait', pages: { front: [{ content: '{{first_name}}' }], back: [] } } as unknown as DesignerDocument
    const order = updateWizard(checkout(), { design: savedArtwork('new-design', doc) })
    assert.equal(order.design?.designId, 'new-design')
    assert.deepEqual(order.designAndContent?.design?.designJson, doc)
    assert.deepEqual(order.design?.variablesUsed, ['first_name'])
    assert.equal(order.mailingOptions, undefined)
    assert.equal(order.approval, undefined)
    assert.equal(order.payment, undefined)
  })

  it('rechecks both design slots, incomplete sides, conflicting IDs and rotation before review', () => {
    const current = checkout()
    const selection = current.design!
    const nested = { ...current, design: undefined,
      designAndContent: { design: selection, contactCard: current.contactCard } }
    assert.equal(draftPayload(nested).step, 5)
    for (const change of [{ formatId: 'not-listed' }, { formatId: 'constructor' }, { orientation: null },
      { pages: { front: [] } }, { designId: 'someone-else' }]) {
      const design = { ...selection, designJson: { ...selection.designJson, ...change } }
      assert.equal(draftPayload({ ...current, design }).step, 3)
      assert.equal(draftPayload({ ...current, designAndContent: { design, contactCard: current.contactCard } }).step, 3)
    }
    const rotated = updateWizard(current, {
      design: { ...selection, designJson: { ...selection.designJson, orientation: 'portrait' } },
    })
    assert.equal(rotated.mailingOptions, undefined)
    assert.equal(rotated.pricing, undefined)
    assert.equal(rotated.approval, undefined)
    assert.equal(rotated.payment, undefined)
  })

  it('rejects stale, missing, and unapproved quote revisions', () => {
    const order = checkout()
    assert.equal(canApprove(order), true)
    assert.equal(canApprove(updateWizard(order, { step: 5 })), true)
    const changed = updateWizard(order, { pricing: { ...order.pricing!, quoteRevision: 'rev2' } })
    assert.equal(changed.approval, undefined)
    assert.equal(changed.payment, undefined)
    assert.equal(canApprove({ ...changed, approval: order.approval }), false)
    order.pricing!.quoteRevision = order.approval!.quoteRevision = undefined
    assert.equal(canApprove(order), false)
  })

  it('requires approval for the current unexpired sample even when the quote is unchanged', () => {
    const order = checkout()
    const end = order.pricing!.previewExpiresAt!
    assert.equal(canApprove(order, end - 1), true)
    assert.equal(canApprove({ ...order, approval: { ...order.approval!, approvalId: undefined } }), false)
    assert.equal(canApprove(order, end), false)
    const replacement = updateWizard(order, { pricing: { ...order.pricing!, previewId: 'two' } })
    assert.equal(replacement.approval, undefined)
    assert.equal(replacement.payment, undefined)
    assert.equal(canApprove({ ...replacement, approval: order.approval }), false)
    assert.equal(canApprove({ ...order, pricing: { ...order.pricing!, previewExpiresAt: undefined } }), false)
  })

  it('routes unsupported schedules back to confirmation without changing the saved schedule', () => {
    const order = checkout()
    order.campaignOptions!.isRepeating = true
    const draft = draftPayload(order)
    assert.equal(draft.step, 4)
    assert.equal(draft.campaignOptions?.isRepeating, true)
  })
})
