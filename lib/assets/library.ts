import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { tagId } from '@/lib/tags/contract'
import { libraryFile, type LibraryFile } from './library-contract'

const base = 'id,user_id,uploaded_by,team_id,is_public,filename,file_type,mime_type,file_size,created_at,updated_at'
export const editColumns = base + ',metadata'
const identity = { uploaded_by: tagId, team_id: z.null(), is_public: z.literal(false) }
const projected = libraryFile.extend(identity)
const stored = projected.omit({ tags: true }).extend({
  metadata: z.custom<Record<string, unknown>>(value =>
    value !== null && typeof value === 'object' && !Array.isArray(value)),
})

function checked(owner: string, row: unknown) {
  const { uploaded_by, team_id, is_public, ...file } = projected.parse(row)
  if (team_id || is_public || file.user_id !== owner || uploaded_by !== owner) throw Error('File unavailable')
  return file
}

export function storedFile(owner: string, id: string, row: unknown) {
  const { metadata, ...rest } = stored.parse(row)
  const tags = Object.hasOwn(metadata, 'tags') ? metadata.tags : null
  const file = checked(owner, { ...rest, tags })
  if (file.id !== id) throw Error('Wrong file')
  return { file, metadata }
}

export async function readStored(db: SupabaseClient, owner: string, id: string) {
  tagId.parse(owner)
  tagId.parse(id)
  const { data, error } = await db.from('user_assets').select(editColumns)
    .eq('id', id).eq('user_id', owner).eq('uploaded_by', owner).is('team_id', null)
    .eq('is_public', false).single()
  if (error) throw Error('File unavailable')
  return storedFile(owner, id, data)
}

// Exclude team, public and delegated records, even when the caller can
// read them elsewhere. Avoid loading arbitrary metadata into a directory.
export async function loadLibrary(db: SupabaseClient, owner: string) {
  tagId.parse(owner)
  const files: LibraryFile[] = []
  const size = 1000
  let previous = '', total: number | undefined
  do {
    const start = files.length
    const { data, count, error } = await db.from('user_assets')
      .select(base + ',tags:metadata->tags', { count: 'exact' })
      .eq('user_id', owner).eq('uploaded_by', owner).is('team_id', null).eq('is_public', false)
      .order('id').range(start, start + size - 1)
    if (error || !Array.isArray(data) || count === null || !Number.isSafeInteger(count) ||
        count < 0 || (total !== undefined && count !== total) ||
        data.length !== Math.min(size, count - start)) throw Error('Incomplete library')
    total = count
    for (const row of data) {
      const file = checked(owner, row)
      const key = file.id.toLowerCase()
      if (key <= previous) throw Error('Repeated file')
      files.push(file)
      previous = key
    }
  } while (files.length < total)
  return files
}
