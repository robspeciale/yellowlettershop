import { createHash } from 'node:crypto'

/** Use one file check for publication, owner download and payment decisions.
 * Historical downloads can lack a digest. Current approval always requires one. */
export async function proofBytes(file: Blob | null, digest?: string) {
  if (!file?.size || file.type.split(';')[0].trim().toLowerCase() !== 'application/pdf') return null
  const bytes = await file.arrayBuffer()
  const pdf = Buffer.from(bytes)
  if (!pdf.subarray(0, 5).equals(Buffer.from('%PDF-'))) return null
  if (digest !== undefined && createHash('sha256').update(pdf).digest('hex') !== digest) return null
  return bytes
}
