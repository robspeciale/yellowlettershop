import { mediaTagRequest } from '@/lib/tag-manager/tag-utils'
import { confirmTag, saveTag } from '@/lib/tags/client'
import { labelKey, type PersonalTag } from '@/lib/tags/contract'
import {
  applyChange, fileEdit, libraryFile, sameFile, type FileChange, type LibraryFile,
} from './library-contract'
import { fileOperation, readFiles, readLabels, writeFile, type FileSession } from './library-client'

export type LibraryChange = FileChange | { kind: 'create', name: string }
export type EditProgress = {
  saved: number, unchanged: number, uncertain: number, remaining: number,
  creation: 'none' | 'uncertain' | 'confirmed',
}

function current(expected: LibraryFile[], actual: LibraryFile[]) {
  const files = new Map(actual.map(file => [file.id, file]))
  for (const original of expected) {
    const file = files.get(original.id)
    if (!file || !sameFile(original, file)) throw Error('Review changed files')
  }
}

async function checkLabels(session: FileSession, action: LibraryChange, progress: EditProgress) {
  if (action.kind === 'rename') return
  const tags = await readLabels(session)
  const matches = tags.filter(tag => labelKey(tag.name) === labelKey(action.name))
  if (action.kind !== 'create') {
    if (matches.length !== 1 || matches[0].name !== action.name || matches[0].id !== action.id) throw Error('Review tag')
    return matches[0]
  }
  if (matches.length) throw Error('Tag already exists')
  const input = mediaTagRequest(action.name.trim())
  progress.creation = 'uncertain'
  const saved = await fileOperation(session, signal => saveTag(session, signal, input))
  if (!confirmTag(await readLabels(session), saved)) throw Error('Review new tag')
  progress.creation = 'confirmed'
  return saved
}

// The update endpoint confirms each write against a separate read. Stop on
// the first unknown outcome and never repeat a partial request automatically.
export async function editSelection(session: FileSession, selection: LibraryFile[], action: LibraryChange) {
  const progress: EditProgress = {
    saved: 0, unchanged: 0, uncertain: 0, remaining: selection.length, creation: 'none',
  }
  const receipts: LibraryFile[] = []
  let label: PersonalTag | undefined
  let checking = false
  try {
    if (!selection.length || (action.kind === 'rename' && selection.length !== 1) ||
        new Set(selection.map(file => file.id.toLowerCase())).size !== selection.length ||
        selection.some(file => !libraryFile.safeParse(file).success || file.user_id !== session.owner)) {
      throw Error('Invalid selection')
    }
    if (action.kind !== 'create') fileEdit.parse({ expected: selection[0], change: action })
    const original = await readFiles(session)
    current(selection, original)
    if (action.kind === 'create' && original.some(file =>
      file.tags?.some(name => labelKey(name) === labelKey(action.name)))) throw Error('Name already in use')
    label = await checkLabels(session, action, progress)
    let change: FileChange
    if (action.kind === 'create') {
      if (!label) throw Error('Unknown label')
      // Recheck the whole directory after creating a tag. An existing file
      // may have acquired the same label while the creation was pending.
      const after = await readFiles(session)
      current(selection, after)
      if (after.some(file => file.tags?.some(name => labelKey(name) === labelKey(action.name)))) {
        throw Error('Review new label')
      }
      change = { kind: 'add', id: label.id, name: label.name }
    } else change = action
    for (const expected of selection) {
      session.signal.throwIfAborted()
      const next = applyChange(expected, change)
      progress.remaining--
      if (sameFile(next, expected)) {
        receipts.push(expected)
        progress.unchanged++
        continue
      }
      progress.uncertain = 1
      const receipt = await writeFile(session, { expected, change })
      receipts.push(receipt)
      progress.uncertain = 0
      progress.saved++
    }
    checking = true
    const files = await readFiles(session)
    current(receipts, files)
    const tags = label ? await readLabels(session) : undefined
    if (label && (!tags || !confirmTag(tags, label))) throw Error('Label changed')
    return { verified: true, files, tags, progress } as const
  } catch {
    return { verified: false, progress, checking } as const
  }
}
