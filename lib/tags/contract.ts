import { z } from 'zod'

export const tagId = z.string().uuid()
const label = z.string().max(100).refine(name => name.trim().length > 0)
const instant = z.string().datetime({ offset: true }).refine(time => Number.isFinite(Date.parse(time)))
const integer = z.number().int().safe().nonnegative()
const color = z.string().regex(/^#[a-f0-9]{6}$/i)
const category = z.enum(['custom', 'campaign', 'geography', 'demographics', 'list_management'])

export const tagFields = z.object({
  name: label, description: z.string().nullable(), color: color.nullable(),
  category: z.string().nullable(), sort_order: z.number().int().safe(),
}).strict()
export const personalTag = tagFields.extend({
  id: tagId, user_id: tagId, is_system: z.literal(false), visibility: z.literal('private'),
  created_at: instant.nullable(),
})
export type PersonalTag = z.infer<typeof personalTag>
export const tagWithCount = personalTag.extend({
  count: integer.nullable(), countStatus: z.enum(['known', 'unavailable', 'ambiguous']),
}).refine(item => (item.countStatus === 'known') === (item.count !== null))
export type CountedTag = z.infer<typeof tagWithCount>

export const labelKey = (name: string) => name.trim().normalize('NFC').toLowerCase()
function uniqueIds(tags: PersonalTag[]) {
  return new Set(tags.map(tag => tag.id.toLowerCase())).size === tags.length
}
export const tagList = z.object({ tags: z.array(personalTag).refine(uniqueIds) }).strict()
export const tagDirectory = z.object({ tags: z.array(tagWithCount).refine(uniqueIds) }).strict()
export const tagReceipt = z.object({ tag: personalTag }).strict()

const edits = z.object({
  description: z.string().trim().nullable().transform(value => value || null),
  category, color, sort_order: integer.max(999),
}).strict()
export const createTag = edits.extend({
  name: z.string().trim().min(1).max(50), description: edits.shape.description.default(null),
  visibility: z.literal('private'), is_system: z.literal(false).optional(),
})
// Older tags may be uncategorized or have no color. An unrelated edit must
// preserve those values. Newly chosen categories and colors stay constrained.
export const editTag = edits.extend({
  expected: tagFields, category: z.string().nullable(), color: color.nullable(),
  description: z.string().nullable(),
}).refine(item => (item.category === item.expected.category || category.safeParse(item.category).success) &&
  (item.color !== null || item.expected.color === null))
  .transform(item => ({
    ...item,
    description: item.description === item.expected.description ? item.description : item.description?.trim() || null,
  }))
export type NewTag = z.infer<typeof createTag>
export type TagEdit = z.infer<typeof editTag>

export function fields(tag: PersonalTag) {
  const { name, description, category, color, sort_order } = tag
  return { name, description, category, color, sort_order }
}

export function sameFields(tag: PersonalTag, expected: z.infer<typeof tagFields>) {
  return tag.name === expected.name && tag.description === expected.description &&
    tag.category === expected.category && tag.color === expected.color && tag.sort_order === expected.sort_order
}
