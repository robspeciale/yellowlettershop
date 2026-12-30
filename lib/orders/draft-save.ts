import { z } from 'zod'
import { draftJSON } from './draft-json'
import { readDraft } from './submission'
import { draftPayload } from './wizard-state'
import type { OrderState } from '@/types/orders'

export type DraftTransport = {
  request: (path: string, options?: RequestInit) => Promise<Response>
  signal: AbortSignal
}

type Snapshot = ReturnType<typeof draftPayload>
type Target = { id?: string; revision?: string }
type Attempt = { id: string; creating: boolean; expected?: string; snapshot: Snapshot }

const saved = z.object({
  orderId: z.string().uuid(),
  updatedAt: z.string().max(40).datetime({ offset: true }).refine(x => Number.isFinite(Date.parse(x))),
}).strict()

export class DraftChanged extends Error {}
export class SaveUnconfirmed extends Error {}

// Freeze nested edits and normalize dates before joining the save queue.
export function captureDraft(state: OrderState): Snapshot {
  return JSON.parse(JSON.stringify(draftPayload(state)))
}

function advanced(at: string, attempt: Attempt) {
  return !attempt.expected || Date.parse(at) > Date.parse(attempt.expected)
}

async function recover(session: DraftTransport, attempt: Attempt) {
  const { request, signal } = session
  let missing = false
  const result = await readDraft(attempt.id, async (path, options) => {
    const response = await request(path, options)
    missing = response.status === 404
    return response
  }).catch(() => {
    if (missing && attempt.creating) return null
    throw new SaveUnconfirmed()
  })
  signal.throwIfAborted()
  if (!result) return null
  if ('submittedOrderId' in result) throw new DraftChanged()
  if (attempt.expected && result.updatedAt === attempt.expected) return null
  if (!advanced(result.updatedAt, attempt) || draftJSON(result.orderState) !== draftJSON(attempt.snapshot)) {
    throw new DraftChanged()
  }
  return { orderId: attempt.id, updatedAt: result.updatedAt }
}

// One per signed-in wizard visit. The caller serializes edits. No uncertain
// response authorizes another write. A deliberate retry checks the original
// ID and revision again before reusing them.
export class DraftWriter {
  private pending?: Attempt

  get pendingCreation() {
    return this.pending?.creating ? this.pending.id : undefined
  }

  async save(session: DraftTransport, target: Target, snapshot: Snapshot, retry: boolean,
    remember: (id: string) => void) {
    const { signal, request } = session
    signal.throwIfAborted()
    let { id, revision } = target
    let creationId: string | undefined
    if (this.pending) {
      if (!retry) throw new SaveUnconfirmed()
      const previous = this.pending
      const original = await recover(session, previous)
      signal.throwIfAborted()
      if (original) {
        if (draftJSON(previous.snapshot) === draftJSON(snapshot)) {
          this.pending = undefined
          return original
        }
        id = original.orderId
        revision = original.updatedAt
      } else if (previous.creating) {
        creationId = previous.id
      } else {
        id = previous.id
        revision = previous.expected
      }
    }
    const attempt = {
      id: id ?? creationId ?? crypto.randomUUID(),
      creating: !id, expected: revision, snapshot,
    }
    if (attempt.creating && !creationId) remember(attempt.id)
    this.pending = attempt
    let response: Response | undefined
    try {
      response = await request('/api/orders/drafts', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          ...(id ? { orderId: id, expectedUpdate: revision } : { creationId: attempt.id }),
          orderState: snapshot,
        }),
      })
      signal.throwIfAborted()
      if (response.status === 200) {
        const receipt = saved.safeParse(await response.json())
        signal.throwIfAborted()
        if (receipt.success && receipt.data.orderId === attempt.id && advanced(receipt.data.updatedAt, attempt)) {
          this.pending = undefined
          return receipt.data
        }
      }
    } catch {
      signal.throwIfAborted()
    }
    // An explicit conflict on an existing draft cannot be resolved by
    // another automatic save, even if the customer edits the same field.
    if (!attempt.creating && response?.status === 409) throw new DraftChanged()
    const original = await recover(session, attempt)
    signal.throwIfAborted()
    if (!original) throw new SaveUnconfirmed()
    this.pending = undefined
    return original
  }
}
