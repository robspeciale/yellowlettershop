import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { describe, it } from 'mocha'
import { currentOrderSender, returnAddress } from '@/lib/orders/current-sender'
import { orderSender, readSenderCards, sameSender, selectedSender, senderFromRecord } from '@/lib/orders/sender-selection'
import { senderRow, senderSelection } from './sender-card.fixture'

const owner = randomUUID(), other = randomUUID(), id = randomUUID()
const contactCard = senderSelection(owner, id)
const card = contactCard.contactCardData
const row = senderRow(card)
const selection = selectedSender(contactCard)

describe('Order sender checks', () => {
  it('matches saved fields, including postal zeros and unit, without relying on timestamps or defaults', () => {
    assert.ok(selection)
    assert.deepEqual(returnAddress(selection),
      ['Fictional Sender', 'Sample', '100 EXAMPLE WAY', 'UNIT 5', 'BOSTON, MA 02108'])
    assert.deepEqual(senderFromRecord(owner, { ...row, is_default: true, company: ' Sample  ' }), selection)
    const nested = { contactCardId: id, contactCardData: { ...card, isDefault: true, updatedAt: 'new date' } }
    assert.deepEqual(orderSender({ designAndContent: { contactCard: nested }, contactCard }), selection)
    assert.deepEqual(orderSender({ contactCard }), selection)
    assert.deepEqual(orderSender({ designAndContent: { contactCard: nested } }), selection)
    assert.deepEqual(readSenderCards(owner, [row]).cards[0], card)
  })

  it('rejects conflicting, duplicate, inactive, incomplete and foreign records', () => {
    const changed = { contactCardId: id, contactCardData: { ...card, email: 'other@example.invalid' } }
    assert.equal(orderSender({ designAndContent: { contactCard: changed }, contactCard }), null)
    assert.equal(orderSender({ designAndContent: { contactCard }, contactCard: {} }), null)
    assert.equal(returnAddress({ ...contactCard, contactCardId: other }), null)
    assert.throws(() => readSenderCards(owner, [row, row]))
    assert.throws(() => readSenderCards(owner, [row, { ...row, id: other, user_id: other }]))
    assert.throws(() => readSenderCards(owner, [{ ...row, is_soft_deleted: true }]))
    assert.equal(readSenderCards(owner, [{ ...row, phone: '' }]).incomplete, 1)
    for (const edit of [
      { first_name: 'Changed' }, { last_name: 'Changed' }, { company: null }, { street_address: 'Changed' },
      { suite_unit_apt: 'UNIT 1' }, { city: 'NEW CITY' }, { state: 'NY' }, { zip_code: '2108' },
      { email: 'revised@example.invalid' }, { phone: '2025550110' }, { is_soft_deleted: true },
      { user_id: other }, { id: other },
    ]) assert.equal(sameSender(selection, senderFromRecord(owner, { ...row, ...edit })), false)
  })

  it('checks exactly one owned, active record and refuses a stale lookup result', async () => {
    let reads = 0
    let current = row
    const db = { from(name: string) {
      assert.equal(name, 'contact_cards')
      reads++
      const filters: Record<string, unknown> = {}
      return { select() { return this }, eq(key: string, value: unknown) { filters[key] = value; return this },
        maybeSingle() {
          assert.deepEqual(filters, { id, user_id: owner, is_soft_deleted: false })
          return { data: current, error: null }
        } }
    } } as unknown as Parameters<typeof currentOrderSender>[0]
    assert.equal(await currentOrderSender(db, other, { contactCard }), null)
    assert.equal(await currentOrderSender(db, owner, { contactCard: { contactCardId: id } }), null)
    assert.equal(reads, 0)
    assert.deepEqual(await currentOrderSender(db, owner, { contactCard }), selection)
    current = { ...row, user_id: other }
    assert.equal(await currentOrderSender(db, owner, { contactCard }), null)
    assert.equal(reads, 2)
  })
})
