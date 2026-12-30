import type { SupabaseClient } from '@supabase/supabase-js'
import { z } from 'zod'
import { tagFields, tagId } from '@/lib/tags/contract'

const association = z.object({
  mailing_list_id: tagId, tag_id: tagId,
  mailing_lists: z.object({ id: tagId, is_active: z.literal(true) }).strict(),
  tag: z.object({
    id: tagId, name: tagFields.shape.name,
    user_id: tagId, created_by: tagId, team_id: z.null(),
    visibility: z.literal('private'), is_system: z.literal(false),
  }).strict(),
}).strict()
type TagRef = { tag: { id: string; name: string } }
const pageSize = 1000
class IncompleteDirectory extends Error {}

// Parent totals cannot establish that every tag link was returned. Traverse
// each relation separately. Never append a partial final page or a repeated ID.
export async function readDirectoryPages<T>(
  signal: AbortSignal,
  page: (start: number, end: number) => PromiseLike<{ data: unknown; count: number | null; error: unknown }>,
  parse: (row: unknown) => T,
  key: (item: T) => string,
) {
  const items: T[] = []
  let expected: number | undefined
  let last = ''
  do {
    signal.throwIfAborted()
    const start = items.length
    const { data, count, error } = await page(start, start + pageSize - 1)
    signal.throwIfAborted()
    if (error || !Array.isArray(data) || count === null || !Number.isSafeInteger(count) || count < 0 ||
        (expected !== undefined && expected !== count) || data.length !== Math.min(pageSize, count - start)) {
      throw new IncompleteDirectory('Could not verify this directory')
    }
    expected = count
    for (const raw of data) {
      const item = parse(raw)
      const id = key(item).toLowerCase()
      if (id <= last) throw new IncompleteDirectory('Directory rows changed')
      items.push(item)
      last = id
    }
  } while (items.length < expected)
  return items
}

const links = 'mailing_list_id,tag_id,mailing_lists!inner(id,is_active),tag:tags!inner(id,name,user_id,created_by,team_id,visibility,is_system)'

// A list grant does not convey permission to see someone else's private
// labels. Restrict the server response before mapping anything into the UI.
export async function readDirectoryTags(
  db: SupabaseClient, owner: string, signal: AbortSignal, lists: ReadonlySet<string>,
) {
  const result = new Map<string, TagRef[]>()
  if (lists.size === 0) return result
  try {
    const rows = await readDirectoryPages(
      signal, (start, end) => db.from('mailing_list_tags').select(links, { count: 'exact' })
        .eq('mailing_lists.is_active', true).eq('tag.user_id', owner).eq('tag.created_by', owner)
        .is('tag.team_id', null).eq('tag.visibility', 'private').eq('tag.is_system', false)
        .order('mailing_list_id').order('tag_id').range(start, end).abortSignal(signal),
      raw => association.parse(raw), row => row.mailing_list_id + '/' + row.tag_id,
    )
    const names = new Map<string, string>()
    for (const { mailing_list_id: id, tag_id, mailing_lists: parent, tag } of rows) {
      if (!lists.has(id) || parent.id !== id || tag.id !== tag_id ||
          tag.user_id !== owner || tag.created_by !== owner ||
          (names.has(tag.id) && names.get(tag.id) !== tag.name)) return null
      names.set(tag.id, tag.name)
      const tags = result.get(id) ?? []
      tags.push({ tag: { id: tag.id, name: tag.name } })
      result.set(id, tags)
    }
    return result
  } catch (error) {
    signal.throwIfAborted()
    if (error instanceof IncompleteDirectory || error instanceof z.ZodError) return null
    throw error
  }
}
