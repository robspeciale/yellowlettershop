import { artworkReference, type ArtworkReference } from './artwork-reference'

export type ImageSource = { src?: unknown; assetId?: unknown; sourceUrl?: unknown }

// This is an opaque design reference, never an image URL. It has no access
// authority. Only a freshly authenticated server can resolve the bytes.
const prefix = 'yls:artwork:v1:'
export function privateSource(input: ArtworkReference) {
  const ref = artworkReference.parse(input)
  return { assetId: ref.id, src: prefix + ref.id + ':' + ref.sha256 }
}

export function sourceReference(source: ImageSource): ArtworkReference | null {
  if (!source || typeof source.src !== 'string' || source.src.length !== prefix.length + 36 + 1 + 64 ||
      !source.src.startsWith(prefix) || source.sourceUrl !== undefined) return null
  const parts = source.src.slice(prefix.length).split(':')
  if (parts.length !== 2 || source.assetId !== parts[0]) return null
  const parsed = artworkReference.safeParse({ id: parts[0], sha256: parts[1] })
  return parsed.success ? parsed.data : null
}
