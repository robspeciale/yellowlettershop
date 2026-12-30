import { z } from 'zod'
import { extension, fileName, libraryFile } from './library-contract'
import { imageLimits } from './artwork-limits'

export const artworkLifetime = 30 * 60 * 1000
export const artworkId = z.string().uuid().refine(value => value === value.toLowerCase())
export const checksum = z.string().regex(/^[0-9a-f]{64}$/)
export const artworkReference = z.object({ id: artworkId, sha256: checksum }).strict()
export type ArtworkReference = z.infer<typeof artworkReference>
export const originalSet = z.object({
  checkId: artworkId,
  originals: z.array(artworkReference).min(1).max(imageLimits.placements),
}).strict().refine(({ originals }) => new Set(originals.map(file => file.id)).size === originals.length)
export const originalFile = artworkReference.extend({
  name: fileName,
  mime: z.enum(['image/png', 'image/jpeg']),
  size: z.number().int().positive().max(imageLimits.bytes),
}).refine(({ name, mime }) =>
  name[0] !== '.' && (mime === 'image/png'
    ? extension(name).toLowerCase() === '.png'
    : /^\.jpe?g$/i.test(extension(name))))
export type OriginalFile = z.infer<typeof originalFile>
export const uploadReceipt = z.object({ file: libraryFile, artwork: artworkReference }).strict()
  .refine(({ file, artwork }) => file.id === artwork.id)
export const readRequest = z.object({ expected: libraryFile }).strict()
export const readPermit = z.object({
  artwork: artworkReference,
  token: z.string().max(88).regex(/^[1-9]\d{0,14}\.[0-9a-f]{64}$/),
  expiresAt: z.number().int().safe().positive(),
}).strict()
export type ReadPermit = z.infer<typeof readPermit>
export const artworkHeaders = {
  rejected: 'X-YLS-Rejected-Upload',
  id: 'X-YLS-Upload-Id', name: 'X-YLS-File-Name', hash: 'X-YLS-File-SHA256', token: 'X-YLS-File-Access',
} as const
