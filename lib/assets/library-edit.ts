import { isDeepStrictEqual } from 'node:util'
import type { SupabaseClient } from '@supabase/supabase-js'
import { labelKey } from '@/lib/tags/contract'
import { loadTags } from '@/lib/tags/service'
import { applyChange, confirmsEdit, fileEdit, sameFile, type FileChange } from './library-contract'
import { editColumns, readStored, storedFile } from './library'

async function verifyTag(db: SupabaseClient, owner: string, change: FileChange) {
  if (change.kind === 'rename') return
  const matches = (await loadTags(db, owner)).filter(tag => labelKey(tag.name) === labelKey(change.name))
  if (matches.length !== 1 || matches[0].id !== change.id || matches[0].name !== change.name) {
    throw Error('Tag changed')
  }
}

// Assets reference display labels. Do not accept caller-supplied metadata,
// identifiers from a different login or storage paths for these edits.
export async function editFile(db: SupabaseClient, owner: string, raw: unknown) {
  const edit = fileEdit.parse(raw)
  const { expected, change } = edit
  if (expected.user_id !== owner) throw Error('Account changed')
  const { file, metadata } = await readStored(db, owner, expected.id)
  if (!sameFile(expected, file)) throw Error('File changed')
  const next = applyChange(file, change)
  await verifyTag(db, owner, change)
  if (sameFile(next, file)) return file
  const target = change.kind === 'rename' ? metadata : { ...metadata, tags: next.tags }
  const patch = change.kind === 'rename' ? { filename: next.filename } : { metadata: target }
  const { data, error } = await db.from('user_assets').update(patch)
    .eq('id', file.id).eq('user_id', owner).eq('uploaded_by', owner).is('team_id', null)
    .eq('is_public', false).eq('updated_at', file.updated_at).select(editColumns).single()
  if (error) throw Error('Edit unconfirmed')
  const saved = storedFile(owner, file.id, data)
  if (!confirmsEdit(saved.file, edit) || !isDeepStrictEqual(saved.metadata, target)) {
    throw Error('Unexpected receipt')
  }
  const current = await readStored(db, owner, file.id)
  if (!sameFile(saved.file, current.file) || !isDeepStrictEqual(current.metadata, target)) {
    throw Error('Edit unconfirmed')
  }
  await verifyTag(db, owner, change)
  return current.file
}
