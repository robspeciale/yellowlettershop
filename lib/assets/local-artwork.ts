import type { ArtworkTransfers, OriginalImage } from './artwork-client'

// Do not put a capability, an original file or a blob URL into a design,
// an upload recovery ticket, a drag payload, a cross-tab event or history.
export type LocalArtwork = { url: string; close: () => void }

export function presentArtwork(
  client: ArtworkTransfers, signal: AbortSignal, image: OriginalImage, expired: () => void,
): LocalArtwork {
  signal.throwIfAborted()
  const remaining = client.check(image)
  const url = URL.createObjectURL(image.blob)
  let open = true
  function close() {
    if (!open) return
    open = false
    clearTimeout(timer)
    signal.removeEventListener('abort', close)
    URL.revokeObjectURL(url)
  }
  const timer = setTimeout(() => {
    close()
    expired()
  }, remaining)
  signal.addEventListener('abort', close, { once: true })
  return { url, close }
}

export function downloadArtwork(
  client: ArtworkTransfers, signal: AbortSignal, image: OriginalImage, name: string,
) {
  const visible = presentArtwork(client, signal, image, () => undefined)
  const link = document.createElement('a')
  try {
    link.download = name
    link.href = visible.url
    link.rel = 'noreferrer'
    document.body.appendChild(link)
    signal.throwIfAborted()
    client.check(image)
    link.click()
  } finally {
    link.remove()
    // Give the browser a turn to accept a user-initiated download.
    setTimeout(visible.close, 0)
  }
}
