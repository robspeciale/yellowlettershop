import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { extension, fileName, type LibraryFile } from './library-contract'
import { editColumns, storedFile } from './library'
import { imageLimits } from './artwork-limits'
import { checksum, originalFile, type OriginalFile, type ArtworkReference } from './artwork-reference'
import { ArtworkConflict, objectPath } from './artwork-store'

export const artworkColumns = editColumns + ',original_filename,file_path,file_url'
const marker = z.object({ version: z.literal(1), sha256: checksum }).strict()
const record = z.object({
  original_filename: z.string(), file_path: z.string(), file_url: z.null(),
}).passthrough()

export type ArtworkRow = { entry: LibraryFile; file: OriginalFile }

export async function artworkRow(db: SupabaseClient, owner: string, id: string): Promise<ArtworkRow | null> {
  const { data, count, error } = await db.from('user_assets').select(artworkColumns, { count: 'exact' })
    .eq('id', id).eq('user_id', owner).eq('uploaded_by', owner).is('team_id', null)
    .eq('is_public', false).limit(2)
  if (error || !Array.isArray(data) || data.length !== count || count > 1) throw new ArtworkConflict()
  if (!count) return null
  return parseRow(owner, id, data[0])
}

function parseRow(owner: string, id: string, value: unknown): ArtworkRow {
  const path = objectPath(owner, id)
  const parsed = record.parse(value)
  const { original_filename: name, file_path, file_url, ...rest } = parsed
  const { file: entry, metadata } = storedFile(owner, id, rest)
  const { sha256 } = marker.parse(metadata.artwork)
  const file = originalFile.parse({ id, sha256, name, mime: entry.mime_type, size: entry.file_size })
  if (file_url !== null || file_path !== path || file.name !== name || entry.file_type !== 'image' ||
      fileName.parse(entry.filename) !== entry.filename || extension(name) !== extension(entry.filename)) {
    throw new ArtworkConflict()
  }
  return { entry, file }
}

// One owner-filtered query gives every original the same directory snapshot.
export async function checkArtworkSet(
  db: SupabaseClient, owner: string, expected: ReadonlyMap<string, ArtworkReference>,
) {
  const remaining = new Map(expected)
  const ids = [...remaining.keys()]
  if (!ids.length || ids.length > imageLimits.placements) throw new ArtworkConflict()
  for (const id of ids) objectPath(owner, id)
  const { data, count, error } = await db.from('user_assets').select(artworkColumns, { count: 'exact' })
    .in('id', ids).eq('user_id', owner).eq('uploaded_by', owner).is('team_id', null)
    .eq('is_public', false).limit(ids.length + 1)
  if (error || !Array.isArray(data) || count !== ids.length || data.length !== count) throw new ArtworkConflict()
  for (const raw of data) {
    const id = z.object({ id: z.string() }).parse(raw).id
    const reference = remaining.get(id)
    if (!reference || reference.id !== id || parseRow(owner, id, raw).file.sha256 !== reference.sha256) {
      throw new ArtworkConflict()
    }
    remaining.delete(id)
  }
  if (remaining.size) throw new ArtworkConflict()
}

// Never update or delete on retry. A competing insert may only be treated
// as the same operation after checking the full row and protected original.
export async function indexArtwork(db: SupabaseClient, owner: string, file: OriginalFile) {
  const { error } = await db.from('user_assets').insert({
    id: file.id, user_id: owner, uploaded_by: owner, team_id: null, is_public: false,
    filename: file.name, original_filename: file.name, file_type: 'image',
    mime_type: file.mime, file_size: file.size, file_url: null, file_path: objectPath(owner, file.id),
    metadata: { tags: [], artwork: { version: 1, sha256: file.sha256 } },
  })
  if (error && error.code !== '23505') throw Error('File index unavailable')
}
