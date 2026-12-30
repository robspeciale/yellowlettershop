// Existing local upload dialogs use a 10 MiB file limit. Additional decode
// limits bound the memory used by one proof. These are local processing
// limits, not a supplier specification or a print quality qualification.
export const imageLimits = {
  bytes: 10 * 1024 * 1024,
  pixels: 16 * 1024 * 1024,
  edge: 8192,
  proofPixels: 32 * 1024 * 1024,
  proofBytes: 32 * 1024 * 1024,
  placements: 100,
} as const

// Only this client-safe correction may be shown in response to a rejected image.
export const artworkMessage = 'Check every image and QR code on both sides. Replace missing artwork before viewing the proof.'

export type ArtworkMime = 'image/png' | 'image/jpeg'

export function supportedArtwork(type: string): type is ArtworkMime {
  return type === 'image/png' || type === 'image/jpeg'
}
