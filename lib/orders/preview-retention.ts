import { z } from 'zod'

const day = 24 * 60 * 60 * 1000
export const previewLifetimeMs = 30 * 60 * 1000
const digest = z.string().regex(/^[0-9a-f]{64}$/)
const instant = z.number().int().positive().safe()
const uuid = '[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}'
export const previewPath = new RegExp(`^${uuid}/(proofs/)?${uuid}\\.pdf$`)

// Only these two uploaders can opt in. Order proofs and dispatch files never do.
export const previewOptions = {
  contentType: 'application/pdf', upsert: false, metadata: { yls_preview: 'temporary-v1' },
} as const

export const reviewState = z.object({
  checked: instant,
  review: z.array(z.object({ fingerprint: digest, since: instant }).strict()),
  pending: digest.nullable(),
  removed: z.number().int().nonnegative().safe(),
}).strict()
export type ReviewState = z.infer<typeof reviewState>

export const safetyScan = z.object({
  time: instant, private: z.literal(true),
  candidates: z.array(z.object({ name: z.string().regex(previewPath), fingerprint: digest }).strict()),
}).strict()
export type Scan = z.infer<typeof safetyScan>

function validate(scan: Scan) {
  safetyScan.parse(scan)
  const keys = new Set(scan.candidates.map(item => item.fingerprint))
  const paths = new Set(scan.candidates.map(item => item.name))
  if (keys.size !== scan.candidates.length || paths.size !== keys.size) throw Error('Ambiguous preview inventory')
}

// Start a real review interval on first observation, however old the preview is.
// An expired scan, a replacement, or a newly protected file loses its review age.
export function review(scan: Scan, old?: ReviewState): ReviewState {
  validate(scan)
  const since = new Map<string, number>()
  if (old) {
    reviewState.parse(old)
    if (old.pending || old.checked > scan.time) throw Error('Reconcile prior run before continuing')
    for (const item of old.review) {
      if (item.since > old.checked || since.has(item.fingerprint)) throw Error('Invalid review history')
      since.set(item.fingerprint, item.since)
    }
    if (scan.time - old.checked > 36 * 60 * 60 * 1000) since.clear()
  }
  return {
    checked: scan.time, pending: null, removed: old?.removed ?? 0,
    review: scan.candidates.map(({ fingerprint }) => ({ fingerprint, since: since.get(fingerprint) ?? scan.time })),
  }
}

export interface RetentionRun {
  // Re-read on the database clock under write exclusion, just before removal.
  withGuard: (action: (fresh: Scan) => Promise<void>) => Promise<void>
  save: (state: ReviewState) => void
  held: (fingerprint: string) => boolean
  removeOne: (name: string) => Promise<void>
}

export async function cleanPreviews(scan: Scan, old: ReviewState | undefined, run: RetentionRun) {
  let state = review(scan, old)
  run.save(state)
  const due = state.review.filter(item => scan.time - item.since >= 7 * day && !run.held(item.fingerprint))
  // Bound repeated lock acquisitions. Process the oldest reviews first.
  for (const { fingerprint } of due.sort((a, b) => a.since - b.since).slice(0, 5)) {
    await run.withGuard(async fresh => {
      state = review(fresh, state)
      run.save(state)
      const candidate = fresh.candidates.find(c => c.fingerprint === fingerprint)
      if (!candidate || !scan.candidates.some(c => c.fingerprint === fingerprint && c.name === candidate.name)) return
      if (!state.review.some(r => r.fingerprint === fingerprint && fresh.time - r.since >= 7 * day)) return
      if (run.held(fingerprint)) return
      // A lost response or process exit must never turn into a blind retry.
      run.save({ ...state, pending: fingerprint })
      await run.removeOne(candidate.name)
      state = { ...state, review: state.review.filter(r => r.fingerprint !== fingerprint), removed: state.removed + 1 }
      run.save(state)
    })
  }
  return state
}
