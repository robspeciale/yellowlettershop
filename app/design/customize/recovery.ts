import { z } from 'zod'
import { designerStorageKey } from '@/components/designer/designer-templates'
import { InvalidArtwork } from '@/components/designer/mail-spec'
import { normalizeProofDocument } from '@/components/designer/design-document'
import type { SaveTarget } from '@/hooks/use-designer-history'
import type { DesignerDocument } from '@/types/designer'
import type { FPDDesignData } from '@/types/orders'

const key = z.string().uuid()
const time = z.string().datetime({ offset: true })
const location = z.object({ id: key, previousUpdate: time.optional() })
const pending = z.object({ draftId: key, expectedUpdate: time.optional() })
const backup = z.object({
  document: z.record(z.unknown()), target: location.optional(), draftRevision: time.optional(),
  attempt: key.optional(), pending: pending.optional(), linked: key.optional(),
})

export type Recovery = Omit<z.infer<typeof backup>, 'document'> & { document: DesignerDocument }
export type Recovered = Recovery & { conflict?: { draft: DesignerDocument | null } }

// A failed read must not turn into a blank design that overwrites the only copy.
export function loadDesignBackup(owner: string, draftId?: string) {
  const stored = window.localStorage.getItem(designerStorageKey(owner, draftId))
  return stored === null ? null : backup.parse(JSON.parse(stored))
}

export function ownsDesignBackup(owner: string, draftId: string | undefined, attempt: string) {
  try {
    return loadDesignBackup(owner, draftId)?.attempt === attempt
  } catch {
    return false
  }
}

// The mounted editor observes the copy it opened, including an absent copy.
// An attempt ID alone cannot detect an edit that kept the same identifier.
export type ObservedBackup = { current: ReturnType<typeof loadDesignBackup> }

export function sameBackup(previous: ObservedBackup['current'], observed: ObservedBackup) {
  return JSON.stringify(previous) === JSON.stringify(observed.current)
}

export function storeDesignBackup(
  owner: string, draftId: string | undefined, snapshot: Recovery, expected?: string, observed?: ObservedBackup,
) {
  try {
    const previous = loadDesignBackup(owner, draftId)
    // A late receipt must never replace another tab's recovery copy. Keep a
    // pending draft ID through an interruption, even if the tab is reloaded.
    if (expected ? previous?.attempt !== expected : previous?.pending) return false
    if (observed && !sameBackup(previous, observed)) return false
    const value = JSON.stringify(snapshot)
    const stored = backup.parse(JSON.parse(value))
    window.localStorage.setItem(designerStorageKey(owner, draftId), value)
    if (observed) observed.current = stored
    return true
  } catch {
    // A quota or storage failure is separate from the server receipt.
    return false
  }
}

// A failed save advances only the time in the browser copy.
function sameContent(saved: Record<string, unknown>, document: DesignerDocument) {
  return JSON.stringify({ ...saved, updatedAt:'' }) === JSON.stringify({ ...document, updatedAt:'' })
}

// Preserve an edit before the debounce fires, without sending a save or
// manufacturing a server receipt. Verify that the copy will actually reopen.
export function preserveDesign(
  owner: string, draft: { id:string; updatedAt:string } | null, observed: ObservedBackup,
  document: DesignerDocument, target: SaveTarget,
) {
  try {
    const existing = loadDesignBackup(owner, draft?.id)
    if (existing?.pending || !sameBackup(existing, observed)) return false
    if (existing?.target?.id === target.id && existing.target.previousUpdate === target.previousUpdate &&
        sameContent(existing.document, document)) return true
    const snapshot = { document, target, draftRevision:draft?.updatedAt, attempt:crypto.randomUUID() }
    const copy = backup.parse(JSON.parse(JSON.stringify(snapshot)))
    if (!recoverDesign(undefined,copy,draft?.updatedAt,draft?.id)?.document) return false
    return storeDesignBackup(owner, draft?.id, snapshot, undefined, observed)
  } catch {
    return false
  }
}

function editable(value: unknown, expectedId?: string): DesignerDocument {
  const doc = normalizeProofDocument(value)
  const updatedAt = time.parse((value as Record<string, unknown>).updatedAt)
  const supplied = doc.designId === 'local-design-draft' ? undefined : doc.designId
  if (supplied !== undefined && expectedId !== undefined && supplied !== expectedId) {
    throw new InvalidArtwork('The saved design references disagree.')
  }
  const designId = key.optional().parse(expectedId ?? supplied)
  const restore = (elements: DesignerDocument['pages']['front']) =>
    elements.map((element, index) => ({
      ...element,
      name: element.name || element.type + ' ' + (index + 1),
      zIndex: element.zIndex ?? index + 1,
    }))
  return {
    ...doc, designId, updatedAt,
    templateId: z.string().trim().min(1).parse(doc.templateId),
    templateName: z.string().trim().min(1).parse(doc.templateName),
    pages: { front: restore(doc.pages.front), back: restore(doc.pages.back) },
  }
}

// PostgreSQL jsonb can reorder object keys. Array and page order still matter.
function ordered(value: unknown): unknown {
  if (Array.isArray(value)) return value.map(ordered)
  if (!value || typeof value !== 'object') return value
  const object = value as Record<string, unknown>
  return Object.fromEntries(Object.keys(object).sort().map(name => [name, ordered(object[name])]))
}

export function matchesDesign(design: FPDDesignData | undefined, document: DesignerDocument) {
  if (!design || !document.designId || design.designId !== document.designId) return false
  const remote = editable(design.designJson, design.designId)
  return remote.updatedAt === document.updatedAt &&
    JSON.stringify(ordered(remote)) === JSON.stringify(ordered(editable(document)))
}

export function recoverDesign(
  design: FPDDesignData | undefined,
  local: ReturnType<typeof loadDesignBackup>,
  draftRevision?: string,
  draftId?: string,
): Recovered | null {
  if (draftRevision !== undefined) time.parse(draftRevision)
  const remote = design === undefined ? null : editable(
    design.designJson, design.designId === 'local-design-draft' ? undefined : key.parse(design.designId),
  )
  if (!local) return remote && { document: remote }
  const document = editable(local.document)
  const target = local.target
  if (target && (target.previousUpdate ? target.id !== document.designId : document.designId !== undefined)) {
    throw new InvalidArtwork('The backup and design references disagree.')
  }
  if (local.pending && (!local.attempt || !target || target.previousUpdate !== document.updatedAt ||
      (draftId ? local.pending.draftId !== draftId || local.pending.expectedUpdate !== local.draftRevision :
        local.pending.expectedUpdate !== undefined) || local.linked)) {
    throw new InvalidArtwork('Check the unconfirmed link before editing.')
  }
  // A successful write with a lost reply still needs to close its pending
  // marker. Recheck it read-only before another edit can advance the design.
  if (remote && matchesDesign(design, document)) {
    return local.pending ? { ...local, document } : { document: remote }
  }
  if (draftId && local.linked === draftId) return remote && { document: remote }
  const copy = { ...local, document, draftRevision }
  if (draftRevision && local.draftRevision !== draftRevision) {
    // A change to another step can advance the draft without touching
    // artwork. Client and server clocks cannot decide which copy to keep.
    const sameBase = Boolean(remote?.designId && remote.designId === target?.id && remote.updatedAt === target.previousUpdate)
    if (!sameBase || local.pending) return { ...copy, conflict: { draft: remote } }
  }
  return copy
}

export function prepareDesignSave(document: DesignerDocument, target: SaveTarget) {
  const { id, previousUpdate } = location.parse(target)
  if (previousUpdate ? id !== document.designId : document.designId !== undefined) {
    throw new InvalidArtwork('Review which design is being saved.')
  }
  const updatedAt = new Date(Math.max(Date.now(), previousUpdate ? Date.parse(previousUpdate) + 1 : 0)).toISOString()
  const designState = { ...document, updatedAt }
  const input = { designState, name: document.templateName, templateId: document.templateId }
  const request = previousUpdate ? { ...input, designId: id, previousUpdate } : { ...input, creationId: id }
  return { designState, request, method: previousUpdate ? 'PUT' : 'POST' }
}

export function confirmedDraft(receipt: unknown, existing: { id: string; updatedAt: string } | null) {
  const result = z.object({ orderId: key, updatedAt: time }).parse(receipt)
  if (existing && (existing.id !== result.orderId || Date.parse(result.updatedAt) <= Date.parse(existing.updatedAt))) {
    throw new InvalidArtwork('Unconfirmed order draft.')
  }
  return result.orderId
}

export function savedRevision(receipt: unknown, target: SaveTarget) {
  const result = z.object({ designId: key, revision: time }).parse(receipt)
  if (result.designId !== target.id ||
    (target.previousUpdate && Date.parse(result.revision) <= Date.parse(target.previousUpdate))) {
    throw new InvalidArtwork('Unconfirmed design revision.')
  }
  return result.revision
}
