import { z } from 'zod'

export const mailingSchema = z.object({
  serviceLevel: z.enum(['full_service', 'ship_processed', 'print_only']),
  mailPieceFormat: z.enum(['postcard_4x6', 'postcard_5x7', 'postcard_6x9', 'postcard_6x11', 'letter_8_5x11', 'letter_folded']),
  paperStock: z.enum(['standard_14pt', 'premium_16pt', 'luxury_18pt']).default('standard_14pt'),
  finish: z.enum(['matte', 'gloss', 'uv_coating']).default('matte'),
  postageType: z.enum(['first_class_forever', 'first_class_discounted', 'standard']).optional(),
  includePostage: z.boolean().default(false),
  shippingAddress: z.object({
    address_line_1: z.string(),
    address_line_2: z.string().nullish().transform(value => value ?? ''),
    city: z.string(),
    state: z.string(),
    zip_code: z.string(),
  }).optional(),
})

// Active orders must carry the choices the customer reviewed. Keep the
// historical defaults separate for clients that request a price example.
export const selectedMailingSchema = mailingSchema.extend({
  paperStock: mailingSchema.shape.paperStock.removeDefault(),
  finish: mailingSchema.shape.finish.removeDefault(),
  includePostage: mailingSchema.shape.includePostage.removeDefault(),
})

export function completeAddress(address: z.input<typeof mailingSchema>['shippingAddress']) {
  return [address?.address_line_1, address?.city, address?.state, address?.zip_code]
    .every(value => typeof value === 'string' && value.trim().length > 0)
}
