import { z } from 'zod'
import { labelKey, tagFields, tagId } from '@/lib/tags/contract'
import { validateFilename } from '@/lib/utils/filename'

const instant = z.string().max(40).datetime({ offset: true }).refine(time => Number.isFinite(Date.parse(time)))
const text = z.string().refine(value => value.trim().length > 0)
const names = z.array(tagFields.shape.name)
export const libraryFile = z.object({
  id: tagId, user_id: tagId, filename: text, file_type: text, mime_type: text,
  file_size: z.number().int().safe().nonnegative(), created_at: instant, updated_at: instant,
  tags: names.nullable(),
}).strict()
export type LibraryFile = z.infer<typeof libraryFile>
export const libraryPage = z.object({
  files: z.array(libraryFile), count: z.number().int().safe().nonnegative(),
}).strict().refine(({ files, count }) => count === files.length &&
  files.every((file, index) => !index || file.id.toLowerCase() > files[index - 1].id.toLowerCase()))
export const fileReceipt = z.object({ file: libraryFile }).strict()
export const fileName = z.string().trim().refine(name =>
  !validateFilename(name) && !/[\\/:*?"<>|]/.test(name) && !name.endsWith('.'))
export const fileEdit = z.object({
  expected: libraryFile,
  change: z.union([
    z.object({ kind: z.literal('rename'), name: fileName }).strict(),
    z.object({ kind: z.enum(['add', 'remove']), id: tagId, name: tagFields.shape.name }).strict(),
  ]),
}).strict()
export type FileEdit = z.infer<typeof fileEdit>
export type FileChange = FileEdit['change']

export function sameFile(a: LibraryFile, b: LibraryFile) {
  return a.id === b.id && a.user_id === b.user_id && a.filename === b.filename &&
    a.file_type === b.file_type && a.mime_type === b.mime_type && a.file_size === b.file_size &&
    a.created_at === b.created_at && a.updated_at === b.updated_at &&
    JSON.stringify(a.tags) === JSON.stringify(b.tags)
}

export function extension(name: string) {
  const dot = name.lastIndexOf('.')
  return dot > 0 ? name.slice(dot) : ''
}

// A label may include a comma. Compare whole labels and keep unrelated
// values exactly as supplied, including legacy spellings and order.
export function applyChange(file: LibraryFile, change: FileChange): LibraryFile {
  if (change.kind === 'rename') {
    const name = fileName.parse(change.name)
    if (extension(file.filename) !== extension(name)) throw Error('Keep the original extension')
    return { ...file, filename: name }
  }
  const names = file.tags ?? []
  const key = labelKey(change.name)
  const kept = names.filter(item => labelKey(item) !== key)
  if (change.kind === 'add') return kept.length === names.length
    ? { ...file, tags: [...names, change.name] } : file
  return kept.length === names.length ? file : { ...file, tags: kept }
}

// PostgreSQL returns up to six fractional digits. A different offset or
// timestamp spelling alone cannot establish a new saved revision.
function later(value: string, original: string) {
  const whole = (date: string) => Math.floor(Date.parse(date) / 1000)
  const fraction = (date: string) => (date.match(/\.(\d+)/)?.[1] ?? '').slice(0, 6).padEnd(6, '0')
  const seconds = whole(value) - whole(original)
  return seconds > 0 || (seconds === 0 && fraction(value) > fraction(original))
}

export function confirmsEdit(receipt: LibraryFile, { expected, change }: FileEdit) {
  const projected = applyChange(expected, change)
  const changed = !sameFile(expected, projected)
  return (changed ? later(receipt.updated_at, expected.updated_at) : receipt.updated_at === expected.updated_at) &&
    sameFile(receipt, { ...projected, updated_at: receipt.updated_at })
}
