import { createHash } from 'node:crypto'
import type { SupabaseClient } from '@supabase/supabase-js'
import { createTag, editTag, fields, labelKey, sameFields, tagId, type PersonalTag } from './contract'
import { columns, loadTags, verifiedTag } from './service'

// The existing unique index distinguishes uppercase from lowercase. New
// creators also contend on the same primary key for equivalent personal names.
// The key only prevents duplicate inserts. It never grants access.
export function newTagId(owner: string, name: string) {
  const bytes = createHash('sha256').update(JSON.stringify(['yls.tag.1', owner, labelKey(name)])).digest()
  bytes[6] = (bytes[6] & 15) | 128
  bytes[8] = (bytes[8] & 63) | 128
  const hex = bytes.toString('hex')
  return [hex.slice(0,8), hex.slice(8,12), hex.slice(12,16), hex.slice(16,20), hex.slice(20,32)].join('-')
}

async function verify(db: SupabaseClient, owner: string, result: { data: unknown, error: unknown },
  id: string, expected: ReturnType<typeof fields>) {
  if (result.error) return null
  const receipt = verifiedTag(owner, result.data)
  if (receipt.id !== id || !sameFields(receipt, expected)) return null
  const saved = await loadTags(db, owner)
  const matches = saved.filter(item => labelKey(item.name) === labelKey(expected.name))
  return matches.length === 1 && matches[0].id === id && sameFields(matches[0], expected) ? matches[0] : null
}

export async function addTag(db: SupabaseClient, owner: string, value: unknown) {
  const input = createTag.parse(value)
  const tags = await loadTags(db, owner)
  if (tags.some(item => labelKey(item.name) === labelKey(input.name))) return null
  const id = newTagId(owner, input.name)
  const row = { ...input, id, user_id: owner, created_by: owner, team_id: null,
    is_system: false, visibility: 'private' as const }
  const result = await db.from('tags').insert(row).select(columns).single()
  return verify(db, owner, result, id, row)
}

export async function updateTag(db: SupabaseClient, owner: string, id: string, value: unknown) {
  tagId.parse(id)
  const { expected, ...changes } = editTag.parse(value)
  const tags = await loadTags(db, owner)
  const matches = tags.filter(item => labelKey(item.name) === labelKey(expected.name))
  const current: PersonalTag | undefined = matches[0]
  if (matches.length !== 1 || current?.id !== id || !sameFields(current, expected)) return null

  if (sameFields(current, { ...expected, ...changes })) return current

  // No updated_at column exists on tags. Compare every displayed editable
  // value in the update itself, including nulls. Never overwrite a newer edit.
  const query = db.from('tags').update(changes).eq('id', id)
    .eq('user_id', owner).eq('created_by', owner).is('team_id', null)
    .eq('is_system', false).eq('visibility', 'private')
    .eq('name', expected.name).eq('sort_order', expected.sort_order)
  for (const key of ['description', 'category', 'color'] as const) {
    const prior = expected[key]
    if (prior === null) query.is(key, null)
    else query.eq(key, prior)
  }
  const result = await query.select(columns).single()
  return verify(db, owner, result, id, { ...expected, ...changes })
}
