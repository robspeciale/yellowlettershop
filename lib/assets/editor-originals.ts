import type { DesignElement, PageBackground } from '@/types/designer'
import type { ArtworkTransfers } from './artwork-client'
import { artworkReference, type ArtworkReference } from './artwork-reference'
import { imageLimits } from './artwork-limits'
import { sourceReference, type ImageSource } from './design-source'
import { fileOperation, readFiles, type FileSession } from './library-client'
import { sameFile } from './library-contract'
import { presentArtwork } from './local-artwork'

type Source = (ImageSource & { hidden?: unknown }) | null | undefined
export type Dimensions = { w: number; h: number }
export type EditorOriginal = Dimensions & { url: string }
export type EditorLookup = (source: Source) => EditorOriginal | undefined

// Keep the dependency stable across moving and reordering elements. Do not
// copy inline bytes or an untrusted src into the dependency or a request.
export function pageOriginals(elements: DesignElement[], background?: PageBackground) {
  const originals = new Map<string, string>()
  let placements = 0
  function include(input: ImageSource) {
    if (input.assetId === undefined && !(typeof input.src === 'string' && input.src.startsWith('yls:'))) return true
    const ref = sourceReference(input)
    if (!ref || ++placements > imageLimits.placements) return false
    const existing = originals.get(ref.id)
    if (existing && existing !== ref.sha256) return false
    originals.set(ref.id, ref.sha256)
    return true
  }
  if (background?.image && !include(background.image)) return null
  for (const item of elements) {
    if (item.type === 'image' && item.hidden !== true &&
        (item.hidden !== undefined && item.hidden !== false || !include(item))) return null
  }
  return Array.from(originals, ([id, digest]) => id + '.' + digest).sort().join(',')
}

function dimensions(url: string, signal: AbortSignal): Promise<Dimensions> {
  signal.throwIfAborted()
  return new Promise((resolve, reject) => {
    const image = new Image()
    function release() {
      signal.removeEventListener('abort', fail)
      image.onload = image.onerror = null
      image.removeAttribute('src')
    }
    function fail() {
      release()
      reject(Error('Check the original image'))
    }
    image.onload = () => {
      const w = image.naturalWidth, h = image.naturalHeight
      if (!Number.isSafeInteger(w) || !Number.isSafeInteger(h) || w < 1 || h < 1 ||
          w > imageLimits.edge || h > imageLimits.edge || w * h > imageLimits.pixels) return fail()
      release()
      resolve({ w, h })
    }
    image.onerror = fail
    signal.addEventListener('abort', fail, { once: true })
    image.src = url
  })
}

// A display owns a single AbortSignal. Its caller closes that signal on
// failure, expiry, navigation and tab hiding. Publish all images together.
export async function loadPageOriginals(
  session: FileSession, transfers: ArtworkTransfers, key: string, expired: () => void,
): Promise<EditorLookup> {
  const { signal } = session
  const entries = key.split(',')
  if (!key || entries.length > imageLimits.placements || new Set(entries).size !== entries.length) {
    throw Error('Check the image references')
  }
  const directory = new Map((await readFiles(session)).map(file => [file.id, file]))
  const result = new Map<string, EditorOriginal>()
  const originals: ArtworkReference[] = []
  const checks: (() => number)[] = []
  let bytes = 0, pixels = 0
  for (const member of entries) {
    signal.throwIfAborted()
    const [id, sha256] = member.split('.')
    if (member !== id + '.' + sha256) throw Error('Check the image reference')
    const ref = artworkReference.parse({ id, sha256 })
    const file = directory.get(id)
    if (!file || (bytes += file.file_size) > imageLimits.proofBytes) throw Error('Check the saved images')
    const image = await transfers.read(session, file, ref)
    originals.push(ref)
    const view = presentArtwork(transfers, signal, image, expired)
    checks.push(() => transfers.check(image))
    const size = await fileOperation(session, pending => dimensions(view.url, pending))
    pixels += size.w * size.h
    if (pixels > imageLimits.proofPixels) throw Error('Check the image sizes')
    result.set(member, { url: view.url, ...size })
  }
  const current = new Map((await readFiles(session)).map(file => [file.id, file]))
  for (const member of entries) {
    const [id] = member.split('.')
    const file = current.get(id)
    if (!file || !sameFile(file, directory.get(id)!)) throw Error('Check the changed files')
  }
  // The editable directory cannot prove that every independent acceptance
  // still exists after the last response or a slow image decode.
  await transfers.verify(session, originals)
  for (const check of checks) check()
  signal.throwIfAborted()
  return input => {
    if (signal.aborted || !input || (input.hidden !== undefined && input.hidden !== false)) return
    const ref = sourceReference(input)
    if (ref) return result.get(ref.id + '.' + ref.sha256)
  }
}
