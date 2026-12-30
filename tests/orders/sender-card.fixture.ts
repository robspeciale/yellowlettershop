import type { ContactCard, ContactCardSelection } from '@/types/orders'

// In-memory transport only. Preserve the DB field names and postal zeros.
export function senderSelection(owner: string, id: string, last = 'Sender'): ContactCardSelection {
  return { contactCardId: id, contactCardData: {
    id, userId: owner, firstName: 'Fictional', lastName: last, company: 'Sample',
    address: { address_line_1: '100 EXAMPLE WAY', address_line_2: 'UNIT 5', city: 'BOSTON', state: 'MA', zip_code: '02108' },
    email: 'fictional@example.invalid', phone: '202-555-0109',
    isDefault: false, createdAt: new Date(0), updatedAt: new Date(0),
  } }
}

export function senderRow(card: ContactCard) {
  return {
    id: card.id, user_id: card.userId, name: 'Fictional', first_name: card.firstName, last_name: card.lastName,
    company: card.company ?? null, street_address: card.address.address_line_1,
    suite_unit_apt: card.address.address_line_2 ?? null, city: card.address.city, state: card.address.state,
    zip_code: card.address.zip_code, email: card.email, phone: card.phone, is_default: card.isDefault,
    created_at: new Date(card.createdAt).toISOString(), updated_at: new Date(card.updatedAt).toISOString(),
    is_soft_deleted: false,
  }
}
