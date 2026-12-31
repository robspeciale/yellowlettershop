import { build, change, fresh, revision, type Session, type Action } from './model.ts'

export const storageKey = 'yls.studio.offline.534.v1'
type LocalStore = Pick<Storage, 'getItem' | 'setItem'>
export type Opened = { raw: string | null, state: Session }

// Only the exact versioned layout can reopen. Neither address artwork nor coordinates
// are editable fields. Rebuild from independent inputs to detect altered or stale layouts.
function decode(raw: string): Session {
  const input: Session = JSON.parse(raw)
  if (input?.schema !== 1 || input.master !== revision || !Array.isArray(input.copies)) {
    throw Error('Different master or data version.')
  }
  const state = fresh()
  const ids = new Set(['master'])
  for (const item of input.copies) {
    const { id, cursor, snapshots } = item
    if (ids.has(id) || !Number.isSafeInteger(cursor) || !Array.isArray(snapshots) || !snapshots[cursor]) {
      throw Error('Unknown copy or revision.')
    }
    ids.add(id)
    state.copies.push({
      id, cursor, snapshots: snapshots.map(s => build(id, s.fields, s.document.updatedAt)),
    })
  }
  if (!ids.has(input.selected)) throw Error('Unknown selection.')
  state.selected = input.selected
  if (JSON.stringify(state) !== raw) throw Error('Unexpected layout or field.')
  return state
}

export function openLocal(store: LocalStore): Opened {
  const raw = store.getItem(storageKey)
  if (raw === null) return { raw, state: fresh() }
  try {
    return { raw, state: decode(raw) }
  } catch (cause) {
    throw Error('This saved session is damaged or uses another layout. The original data is untouched.', { cause })
  }
}

// The page holds the origin's exclusive Web Lock around this compare-and-write.
// One atomic storage entry keeps selection, copy history and the two faces together.
export function commit(store: LocalStore, previous: Opened, action: Action): Opened {
  const current = openLocal(store)
  if (previous.raw !== current.raw) throw Error('Another tab changed this session. Copy any unsaved text before reloading.')
  const state = change(current.state, action)
  const raw = JSON.stringify(state)
  try {
    store.setItem(storageKey, raw)
  } catch (cause) {
    throw Error('The browser could not save this change. Your previous save is intact.', { cause })
  }
  return { state, raw }
}
