import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { labelKey, personalTag, tagFields, tagId, type PersonalTag } from './contract'

export const columns = 'id,user_id,created_by,team_id,visibility,is_system,name,description,color,category,sort_order,created_at'
const stored = personalTag.extend({ created_by: tagId, team_id: z.null() })
const asset = z.object({
  id: tagId, user_id: tagId, uploaded_by: tagId, team_id: z.null(), is_public: z.literal(false),
  tags: z.array(tagFields.shape.name).nullable(),
}).strict()
const pageSize = 1000

export function verifiedTag(owner: string, row: unknown): PersonalTag {
  const { created_by, team_id: team, ...tag } = stored.parse(row)
  if (created_by !== owner || tag.user_id !== owner || team !== null) throw Error('Tag unavailable')
  return tag
}

// A partial page, changed total or repeated asset cannot establish zero use.
// Require a complete, strictly increasing traversal. This is not a transactional
// snapshot and is never evidence that a rename or deletion is safe.
async function collect<T extends { id: string }>(
  page: (start: number) => PromiseLike<{ data: unknown, count: number | null, error: unknown }>,
  row: (item: unknown) => T, accept: (value: T) => void,
) {
  let start = 0, last = '', expected: number | undefined
  do {
    const { data, count, error } = await page(start)
    if (error || !Array.isArray(data) || count === null || !Number.isSafeInteger(count) || count < 0 ||
        (expected !== undefined && expected !== count) || data.length !== Math.min(pageSize, count - start)) {
      throw Error('Incomplete directory')
    }
    expected = count
    for (const item of data) {
      const value = row(item)
      const id = value.id.toLowerCase()
      if (id <= last) throw Error('Unexpected row order')
      last = id
      accept(value)
    }
    start += data.length
  } while (start < expected)
}

export async function loadTags(db: SupabaseClient, owner: string) {
  tagId.parse(owner)
  const tags: PersonalTag[] = []
  await collect(start => db.from('tags').select(columns, { count: 'exact' })
    .eq('user_id', owner).eq('created_by', owner).is('team_id', null)
    .eq('visibility', 'private').eq('is_system', false)
    .order('id').range(start, start + pageSize - 1), item => verifiedTag(owner, item), tag => tags.push(tag))
  return tags.sort((a, b) => a.sort_order - b.sort_order || a.name.localeCompare(b.name) || a.id.localeCompare(b.id))
}

export async function mediaNames(db: SupabaseClient, owner: string) {
  tagId.parse(owner)
  const names = new Map<string, number>()
  try {
    await collect(start => db.from('user_assets').select('id,user_id,uploaded_by,team_id,is_public,tags:metadata->tags', { count: 'exact' })
      .eq('user_id', owner).eq('uploaded_by', owner).is('team_id', null).eq('is_public', false)
      .order('id').range(start, start + pageSize - 1),
    item => asset.parse(item), file => {
      if (file.user_id !== owner || file.uploaded_by !== owner) throw Error('Wrong account')
      for (const key of new Set((file.tags ?? []).map(labelKey))) {
        if (key) names.set(key, (names.get(key) ?? 0) + 1)
      }
    })
    return names
  } catch {
    // Never expose partial counts. The personal tag list is independently usable.
    return null
  }
}
