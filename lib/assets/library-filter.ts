import { labelKey } from '@/lib/tags/contract'
import type { LibraryFile } from './library-contract'

export type LibraryFilter = {
  search: string
  type: string
  tags: string[]
  sort: 'newest' | 'name' | 'oldest' | 'largest'
}
export const initialFilter: LibraryFilter = { search: '', type: '', tags: [], sort: 'newest' }

export function fileLabels(files: LibraryFile[]) {
  const names = new Map<string, string>()
  for (const file of files) {
    for (const name of file.tags ?? []) {
      const key = labelKey(name)
      if (!names.has(key)) names.set(key, name.trim())
    }
  }
  return [...names].sort(([a], [b]) => a.localeCompare(b))
}

export function matchingFiles(files: LibraryFile[], filter: LibraryFilter) {
  const term = labelKey(filter.search)
  const tags = filter.tags.map(labelKey)
  return files.filter(file => {
    if (filter.type && file.file_type !== filter.type) return false
    const names = (file.tags ?? []).map(labelKey)
    if (!tags.every(name => names.includes(name))) return false
    return !term || labelKey(file.filename).includes(term) || names.some(name => name.includes(term))
  }).sort((left, right) => {
    const time = Date.parse(right.created_at) - Date.parse(left.created_at)
    const delta = filter.sort === 'name' ? left.filename.localeCompare(right.filename, 'en', { numeric: true }) :
      filter.sort === 'largest' ? right.file_size - left.file_size : filter.sort === 'oldest' ? -time : time
    return delta || left.id.localeCompare(right.id)
  })
}

export function byteCount(files: LibraryFile[]) {
  const bytes = files.reduce((sum, file) => sum + file.file_size, 0)
  if (!Number.isSafeInteger(bytes)) return 'Size unavailable'
  if (bytes < 1024) return bytes.toLocaleString('en-US') + (bytes === 1 ? ' byte' : ' bytes')
  const power = Math.min(4, Math.floor(Math.log2(bytes) / 10))
  return (bytes / 1024 ** power).toLocaleString('en-US', { maximumFractionDigits: 1 }) +
    ' ' + ['', 'KiB', 'MiB', 'GiB', 'TiB'][power]
}
