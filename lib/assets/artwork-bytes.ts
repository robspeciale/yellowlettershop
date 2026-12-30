import { artworkMessage, imageLimits, supportedArtwork, type ArtworkMime } from './artwork-limits'

export type ArtworkInput = { bytes: Uint8Array, mime: ArtworkMime }
export type PreparedImage = { png: Uint8Array, width: number, height: number }
export class ArtworkReview extends Error {
  constructor() {
    super(artworkMessage)
  }
}

export function inlineImage(source: unknown): ArtworkInput {
  if (typeof source !== 'string' || source.length > Math.ceil(imageLimits.bytes / 3) * 4 + 32) {
    throw new ArtworkReview()
  }
  const header = /^data:image\/(png|jpeg|jpg);base64,/i.exec(source)
  if (!header) throw new ArtworkReview()
  const encoded = source.slice(header[0].length)
  if (!encoded.length || encoded.length % 4 || !/^[a-zA-Z0-9+/]+={0,2}$/.test(encoded)) throw new ArtworkReview()
  const bytes = Buffer.from(encoded, 'base64')
  if (bytes.byteLength > imageLimits.bytes || bytes.toString('base64') !== encoded) throw new ArtworkReview()
  return { bytes, mime: header[1].toLowerCase() === 'png' ? 'image/png' : 'image/jpeg' }
}

// Some decoders accept a damaged PNG checksum. Check the chunk type
// and payload before decoding, including on Node versions without zlib.crc32.
const crcTable = Uint32Array.from({ length: 256 }, (_, value) => {
  for (let bit = 0; bit < 8; bit++) value = (value >>> 1) ^ (value & 1 ? 0xedb88320 : 0)
  return value
})

function validChunk(data: Buffer, start: number, end: number) {
  if (end + 4 > data.length) return false
  let crc = 0xffffffff
  for (let i = start; i < end; i++) crc = (crc >>> 8) ^ crcTable[(crc ^ data[i]) & 255]
  return ((crc ^ 0xffffffff) >>> 0) === data.readUInt32BE(end)
}

// A second image after the first JPEG must not pass as a single file.
// Respect segment lengths (including embedded previews) and encoded scans.
function oneJpeg(data: Buffer) {
  if (data[0] !== 0xff || data[1] !== 0xd8) return false
  let index = 2, scans = 0
  while (index < data.length) {
    if (data[index++] !== 0xff) return false
    while (data[index] === 0xff) index++
    const marker = data[index++]
    if (marker === 0xd9) return scans > 0 && index === data.length
    if (!marker || (marker >= 0xd0 && marker <= 0xd8) || index + 2 > data.length) return false
    const length = data.readUInt16BE(index)
    if (length < 2 || index + length > data.length) return false
    index += length
    if (marker !== 0xda) continue
    scans++
    while (index < data.length) {
      index = data.indexOf(0xff, index)
      if (index < 0) return false
      while (data[index + 1] === 0xff) index++
      const code = data[index + 1]
      if (code !== 0 && !(code >= 0xd0 && code <= 0xd7)) break
      index += 2
    }
  }
  return false
}

function containerMatches(bytes: Uint8Array, type: ArtworkMime) {
  const data = Buffer.from(bytes.buffer, bytes.byteOffset, bytes.byteLength)
  if (type === 'image/jpeg') return oneJpeg(data)
  if (data.length < 33 || data.readUInt32BE(0) !== 0x89504e47 || data.readUInt32BE(4) !== 0x0d0a1a0a) return false
  for (let index = 8; index + 12 <= data.length;) {
    const size = data.readUInt32BE(index)
    const kind = data.toString('latin1', index + 4, index + 8)
    if (index === 8 && (kind !== 'IHDR' || size !== 13)) return false
    if (kind === 'acTL' || kind === 'fcTL' || kind === 'fdAT') return false
    if (!validChunk(data, index + 4, index + 8 + size)) return false
    index += size + 12
    if (kind === 'IEND') return size === 0 && index === data.length
  }
  return false
}

// Decode all pixels before embedding. Normalizing orientation, color and
// transparency here also avoids passing private source metadata into a proof.
// Missing native image support must stop this proof, never drop an image.
export async function prepareImage(
  { bytes, mime }: ArtworkInput, remaining: number = imageLimits.pixels,
): Promise<PreparedImage> {
  if (!supportedArtwork(mime) || !bytes.byteLength || bytes.byteLength > imageLimits.bytes ||
      !containerMatches(bytes, mime) || !Number.isSafeInteger(remaining) || remaining < 1) throw new ArtworkReview()
  try {
    const { default: sharp } = await import('sharp')
    const image = sharp(bytes, {
      limitInputPixels: Math.min(remaining, imageLimits.pixels), failOn: 'warning',
    })
    const { width, height, pages, format } = await image.metadata()
    if ((pages && pages !== 1) || format !== mime.slice(6) ||
        !(width > 0 && height > 0) || width > imageLimits.edge || height > imageLimits.edge ||
        width * height > Math.min(remaining, imageLimits.pixels)) throw new ArtworkReview()
    const { data, info } = await image.autoOrient().toColourspace('srgb').png().toBuffer({ resolveWithObject: true })
    if (!data.length || info.width * info.height !== width * height || info.format !== 'png') throw new ArtworkReview()
    return { png: data, width: info.width, height: info.height }
  } catch {
    throw new ArtworkReview()
  }
}
