import { z } from 'zod'
import type { ContactCard } from '@/types/orders'

const required = z.string().trim().min(1)
const optional = z.string().nullish().transform(s => s?.trim() ?? '')
const fields = z.object({
  contactCardId: z.string().uuid(),
  contactCardData: z.object({
    id: z.string().uuid(), userId: z.string().uuid(),
    firstName: required, lastName: required, company: optional, email: required, phone: required,
    address: z.object({
      address_line_1: required, address_line_2: optional, city: required,
      state: z.string().regex(/^[A-Z]{2}$/), zip_code: z.string().regex(/^\d{5}(-\d{4})?$/),
    }),
  }),
})

// The same printable fields define the selection in the browser and at every
// server check. Labels, default status and date serialization are not artwork.
export function selectedSender(input: unknown) {
  const value = fields.safeParse(input)
  if (!value.success || value.data.contactCardData.id !== value.data.contactCardId) return null
  return value.data
}

type Sender = NonNullable<ReturnType<typeof selectedSender>>
export function sameSender(left: Sender | null, right: Sender | null) {
  return !!left && !!right && JSON.stringify(left) === JSON.stringify(right)
}

export function orderSender(state: { designAndContent?: unknown; contactCard?: unknown }) {
  const section = state.designAndContent
  if (section != null && (typeof section !== 'object' || Array.isArray(section))) return null
  const nested = (section as { contactCard?: unknown } | undefined)?.contactCard
  const sender = selectedSender(nested ?? state.contactCard)
  if (nested != null && state.contactCard != null && !sameSender(sender, selectedSender(state.contactCard))) return null
  return sender
}

const record = z.record(z.unknown())

export function senderFromRecord(owner: string, input: unknown) {
  const row = record.safeParse(input)
  if (!row.success || row.data.user_id !== owner || row.data.is_soft_deleted !== false) return null
  const data = row.data
  return selectedSender({
    contactCardId: data.id,
    contactCardData: {
      id: data.id, userId: data.user_id, firstName: data.first_name, lastName: data.last_name,
      company: data.company, email: data.email, phone: data.phone, address: {
        address_line_1: data.street_address, address_line_2: data.suite_unit_apt,
        city: data.city, state: data.state, zip_code: data.zip_code,
      },
    },
  })
}

const list = z.array(z.object({
  id: z.string().uuid(), user_id: z.string().uuid(), is_soft_deleted: z.literal(false),
  is_default: z.boolean().nullable(), created_at: z.string().datetime({ offset: true }),
  updated_at: z.string().datetime({ offset: true }),
}).passthrough())

export function readSenderCards(owner: string, input: unknown) {
  const rows = list.parse(input)
  const seen = new Set<string>()
  const cards: ContactCard[] = []
  for (const row of rows) {
    if (row.user_id !== owner || seen.has(row.id)) throw Error('Check the saved senders again.')
    seen.add(row.id)
    const card = senderFromRecord(owner, row)?.contactCardData
    if (card) cards.push({ ...card, isDefault: row.is_default === true,
      createdAt: new Date(row.created_at), updatedAt: new Date(row.updated_at) })
  }
  return { cards, incomplete: rows.length - cards.length }
}
