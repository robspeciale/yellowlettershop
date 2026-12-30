import { imageLimits } from '@/lib/assets/artwork-limits'

type Source = { src?: unknown; hidden?: unknown; assetId?: unknown; sourceUrl?: unknown }

export function isPlaceholder(src: unknown): src is string {
  return typeof src === 'string' && src.startsWith('placeholder:')
}

// This permits a local display attempt only. The server still decodes and
// validates the complete image before producing any proof.
export function checkedImage(input?: Source | null): string | undefined {
  const src = input?.src
  if (!input || typeof src !== 'string' || (input.hidden !== undefined && input.hidden !== false) ||
      input.assetId !== undefined || (input.sourceUrl !== undefined && input.sourceUrl !== src) ||
      src.length > Math.ceil(imageLimits.bytes / 3) * 4 + 32) return
  const header = /^data:image\/(png|jpe?g);base64,/i.exec(src)
  if (!header) return
  const data = src.slice(header[0].length)
  if (data.length < 32 || data.length % 4 !== 0 ||
      !(header[1].toLowerCase() === 'png' ? data.startsWith('iVBORw0KGgo') : data.startsWith('/9j/')) ||
      !/^[A-Za-z0-9+/]+={0,2}$/.test(data)) return
  const bytes = data.length / 4 * 3 - (data.endsWith('==') ? 2 : data.endsWith('=') ? 1 : 0)
  if (bytes <= imageLimits.bytes) return src
}
