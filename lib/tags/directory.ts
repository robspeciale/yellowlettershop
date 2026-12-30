import { labelKey, type CountedTag, type PersonalTag } from './contract'

export function countMedia(tags: PersonalTag[], names: Map<string, number> | null): CountedTag[] {
  // Media metadata stores names, never a verified foreign key. Do not assign
  // a name's occurrences to multiple tags, even when their case differs.
  const uses = new Map<string, number>()
  for (const tag of tags) {
    const key = labelKey(tag.name)
    uses.set(key, (uses.get(key) ?? 0) + 1)
  }
  return tags.map(tag => {
    const key = labelKey(tag.name)
    if (!names) return { ...tag, count: null, countStatus: 'unavailable' }
    if (uses.get(key) !== 1) return { ...tag, count: null, countStatus: 'ambiguous' }
    return { ...tag, count: names.get(key) ?? 0, countStatus: 'known' }
  })
}

export type Usage = 'all' | 'with' | 'without' | 'unknown'
export type TagSort = 'name' | 'files' | 'newest'

export function filterTags(
  tags: CountedTag[], query: string, category: string, usage: Usage, sort: TagSort,
) {
  const needle = labelKey(query)
  const result = tags.filter(tag => {
    if (category && tag.category !== category) return false
    if (usage === 'with' && !tag.count) return false
    if (usage === 'without' && tag.count !== 0) return false
    if (usage === 'unknown' && tag.count !== null) return false
    return !needle || [tag.name, tag.description, tag.category].some(value => value && labelKey(value).includes(needle))
  })
  return result.sort((a, b) => {
    if (sort === 'files' && a.count !== b.count) return (b.count ?? -1) - (a.count ?? -1)
    if (sort === 'newest') {
      const delta = (b.created_at ? Date.parse(b.created_at) : -Infinity) -
        (a.created_at ? Date.parse(a.created_at) : -Infinity)
      if (delta) return delta
    }
    return a.name.localeCompare(b.name, 'en', { numeric: true }) || a.id.localeCompare(b.id)
  })
}
