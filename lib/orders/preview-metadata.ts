import 'server-only'
import { z } from 'zod'
import { PROOF_BUCKET } from './proof-storage'
import { previewOptions } from './preview-retention'

export const previewMetadata = z.object({
  name: z.string(),
  bucketId: z.literal(PROOF_BUCKET),
  createdAt: z.string().datetime({ offset: true }),
  // Storage info() returns upload metadata with camel-cased keys.
  metadata: z.object({
    ylsPreview: z.literal(previewOptions.metadata.yls_preview),
    ylsPublication: z.string().regex(/^[0-9a-f]{64}$/).optional(),
    ylsSample: z.string().regex(/^[A-Za-z0-9_-]{1,640}\.[a-f0-9]{64}$/).optional(),
    ylsDraft: z.string().uuid().optional(),
    ylsBinding: z.string().regex(/^[0-9a-f]{64}$/).optional(),
  }).refine(value => Boolean(value.ylsDraft) === Boolean(value.ylsBinding)),
})
