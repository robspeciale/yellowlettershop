import { strict as assert } from 'node:assert'
import type { Publication, PublicationIndex } from '@/lib/assets/preview-publication'

// Simulate one independently written, server-only register. Restart by
// copying only the durable data and replacing the adapter instance.
export class Publications implements PublicationIndex {
  readonly rows = new Map<string, Publication>()
  reservations = 0
  confirmations = 0
  afterReserve?: () => void
  afterConfirm?: () => void
  afterRead?: () => void
  unavailable = false

  async get(path: string) {
    assert.match(path, /^[0-9a-f-]{36}\/(?:proofs\/)?[0-9a-f-]{36}\.pdf$/)
    if (this.unavailable) throw new Error('Internal offline index')
    const record = structuredClone(this.rows.get(path) ?? null)
    this.afterRead?.()
    return record
  }

  async reserve(path: string, record: Publication) {
    if (this.unavailable) throw new Error('No storage')
    assert.equal(record.status, 'pending')
    if (this.rows.has(path)) return false
    this.rows.set(path, structuredClone(record))
    this.reservations++
    this.afterReserve?.()
    return true
  }

  async confirm(path: string, fingerprint: string) {
    if (this.unavailable) throw new Error('No storage')
    const entry = this.rows.get(path)
    if (entry?.status !== 'pending' || entry.fingerprint !== fingerprint) return false
    this.rows.set(path, { ...entry, status: 'confirmed' })
    this.confirmations++
    this.afterConfirm?.()
    return true
  }

  restart() {
    const fresh = new Publications()
    for (const [path, entry] of this.rows) fresh.rows.set(path, structuredClone(entry))
    return fresh
  }
}
