import assert from 'node:assert/strict'
import type React from 'react'
import type { MailingOptionsConfig } from '@/types/orders'
import { MailingServiceCard } from '@/components/orders/steps/mailing-options/MailingServiceCard'
import { MailingFormatCard } from '@/components/orders/steps/mailing-options/MailingFormatCard'
import { MailingPostageCard } from '@/components/orders/steps/mailing-options/MailingPostageCard'
import { MailingPricingCard } from '@/components/orders/steps/mailing-options/MailingPricingCard'
import { MailingShippingCard } from '@/components/orders/steps/mailing-options/MailingShippingCard'
import {
  address, contactCard, findButtons, findComponent, hasComponent,
  mailingFixture, mailingOptions, order, price, validation,
} from './mailing-options-fixture'

const serialize = (value: unknown): unknown => JSON.parse(JSON.stringify(value))
const settle = () => new Promise<void>(resolve => setImmediate(resolve))

describe('MailingOptionsStep behavior after card extraction', () => {
  it('keeps an empty form blocked without showing postage, format, shipping, or pricing', () => {
    const fixture = mailingFixture()
    const tree = fixture.render(order())
    assert.equal(findButtons(tree)[1].props.disabled, true)
    assert.equal(findComponent(tree, MailingServiceCard).props.mailingOptions, undefined)
    for (const component of [MailingFormatCard, MailingPostageCard, MailingShippingCard, MailingPricingCard]) {
      assert.equal(hasComponent(tree, component), false)
    }
    fixture.effects.forEach(effect => effect.run())
    assert.equal(fixture.requests.length, 0)
    assert.equal(fixture.updates.length, 0)
  })

  for (const level of ['full_service', 'ship_processed', 'print_only'] as const) {
    it(`keeps the ${level} sections and navigation requirements`, () => {
      const fixture = mailingFixture()
      const options = { ...mailingOptions, serviceLevel: level, includePostage: level === 'full_service' }
      const tree = fixture.render(order({ mailingOptions: options }))
      assert.equal(hasComponent(tree, MailingFormatCard), level !== 'print_only')
      assert.equal(hasComponent(tree, MailingShippingCard), level !== 'print_only')
      assert.equal(hasComponent(tree, MailingPostageCard), level === 'full_service')
      const buttons = findButtons(tree)
      assert.equal(buttons[1].props.disabled, false)
      assert.equal(buttons[1].props.children, level === 'full_service' ? 'Continue to Campaign Setup' : 'Continue to Review')
      buttons[0].props.onClick?.({} as React.MouseEvent<HTMLButtonElement>)
      buttons[1].props.onClick?.({} as React.MouseEvent<HTMLButtonElement>)
      assert.equal(fixture.backCalls(), 1)
      assert.equal(fixture.nextCalls(), 1)
    })
  }

  for (const field of ['mailPieceFormat', 'paperStock', 'finish'] as const) {
    it(`requires ${field} for physical mail`, () => {
      const tree = mailingFixture().render(order({ mailingOptions: { ...mailingOptions, [field]: undefined } }))
      assert.equal(findButtons(tree)[1].props.disabled, true)
    })
  }

  for (const field of ['address_line_1', 'city', 'state', 'zip_code'] as const) {
    it(`requires shipping ${field} for physical mail`, () => {
      const options = { ...mailingOptions, shippingAddress: { ...address, [field]: '' } }
      assert.equal(findButtons(mailingFixture().render(order({ mailingOptions: options })))[1].props.disabled, true)
    })
  }

  it('does not require format or shipping details for digital files', () => {
    const options: MailingOptionsConfig = { serviceLevel: 'print_only', includePostage: false }
    assert.equal(findButtons(mailingFixture().render(order({ mailingOptions: options })))[1].props.disabled, false)
  })

  it('initializes the contact address and default full-service settings only when options are missing', () => {
    const fixture = mailingFixture()
    const state = order({ contactCard: contactCard() })
    fixture.render(state)
    fixture.effects[0].run()
    assert.deepEqual(serialize(fixture.state[0]), address)
    assert.deepEqual(serialize(fixture.updates), [{ mailingOptions }])
    fixture.updates.length = 0
    fixture.render({ ...state, mailingOptions: { serviceLevel: 'print_only', includePostage: false } })
    fixture.effects[0].run()
    assert.equal(fixture.updates.length, 0)
  })

  it('preserves the original contact and pricing effect triggers', () => {
    const fixture = mailingFixture()
    const state = order({ contactCard: contactCard(), mailingOptions, accuzipValidation: validation() })
    fixture.render(state)
    assert.deepEqual(Array.from(fixture.effects[0].dependencies ?? []), [state.contactCard])
    assert.deepEqual(Array.from(fixture.effects[1].dependencies ?? []), ['full_service', 500])
  })

  for (const level of ['full_service', 'ship_processed', 'print_only'] as const) {
    it(`preserves fields when switching to ${level}`, () => {
      const fixture = mailingFixture()
      const tree = fixture.render(order({ mailingOptions }))
      fixture.state[0] = address
      const updatedTree = fixture.render(order({ mailingOptions }))
      findComponent(updatedTree, MailingServiceCard).props.onServiceLevelChange(level)
      const update = fixture.updates[0].mailingOptions
      assert.deepEqual(serialize(update), serialize({
        ...mailingOptions, serviceLevel: level, includePostage: level === 'full_service',
        shippingAddress: level === 'print_only' ? undefined : address,
      }))
      assert.equal(findComponent(tree, MailingServiceCard).props.mailingOptions, mailingOptions)
    })
  }

  it('keeps the include-postage reset and full-service requirement', () => {
    const fixture = mailingFixture()
    const tree = fixture.render(order({ mailingOptions }))
    const postage = findComponent(tree, MailingPostageCard).props
    postage.onIncludePostageChange(false)
    assert.equal(fixture.updates[0].mailingOptions?.postageType, undefined)
    assert.equal(fixture.updates[0].mailingOptions?.includePostage, false)
    assert.equal(findButtons(fixture.render(order(fixture.updates[0])))[1].props.disabled, true)
    postage.onIncludePostageChange(true)
    assert.equal(fixture.updates[1].mailingOptions?.postageType, 'first_class_forever')
    assert.equal(fixture.updates[1].mailingOptions?.includePostage, true)
  })

  for (const [field, value] of [['mailPieceFormat', 'postcard_5x7'], ['paperStock', 'premium_16pt'], ['finish', 'gloss']]) {
    it(`keeps the ${field} update callback and pricing request`, async () => {
      const fixture = mailingFixture()
      const tree = fixture.render(order({ mailingOptions, accuzipValidation: validation() }))
      findComponent(tree, MailingFormatCard).props.onFormatChange(field, value)
      await settle()
      assert.deepEqual(serialize(fixture.updates[0]), { mailingOptions: { ...mailingOptions, [field]: value } })
      assert.equal(fixture.requests[0].url, '/api/orders/calculate-pricing')
      assert.equal(fixture.requests[0].init.method, 'POST')
      assert.deepEqual(JSON.parse(String(fixture.requests[0].init.body)), { mailingOptions, recordCount: 500 })
    })
  }

  it('keeps the postage type update callback and pricing request', async () => {
    const fixture = mailingFixture()
    const tree = fixture.render(order({ mailingOptions, accuzipValidation: validation() }))
    findComponent(tree, MailingPostageCard).props.onPostageTypeChange('standard')
    await settle()
    assert.deepEqual(serialize(fixture.updates[0]), { mailingOptions: { ...mailingOptions, postageType: 'standard' } })
    assert.equal(fixture.requests.length, 1)
  })

  for (const field of ['address_line_1', 'address_line_2', 'city', 'state', 'zip_code']) {
    it(`keeps the editable shipping ${field}`, () => {
      const fixture = mailingFixture()
      fixture.render(order({ mailingOptions }))
      fixture.state[0] = address
      const tree = fixture.render(order({ mailingOptions }))
      findComponent(tree, MailingShippingCard).props.onShippingAddressChange(field, 'changed')
      assert.deepEqual(serialize(fixture.state[0]), { ...address, [field]: 'changed' })
      assert.deepEqual(serialize(fixture.updates[0]), {
        mailingOptions: { ...mailingOptions, shippingAddress: { ...address, [field]: 'changed' } },
      })
    })
  }

  it('copies the contact address with the same empty address-line fallback', () => {
    const fixture = mailingFixture()
    const contact = contactCard()
    const { address_line_2: omitted, ...withoutUnit } = contact.contactCardData.address
    assert.equal(omitted, '')
    contact.contactCardData.address = withoutUnit
    const tree = fixture.render(order({ mailingOptions, contactCard: contact }))
    findComponent(tree, MailingShippingCard).props.onUseContactCardAddress()
    assert.deepEqual(serialize(fixture.state[0]), address)
    assert.deepEqual(serialize(fixture.updates[0].mailingOptions?.shippingAddress), withoutUnit)
  })

  it('does nothing when no contact address is available', () => {
    const fixture = mailingFixture()
    const tree = fixture.render(order({ mailingOptions }))
    findComponent(tree, MailingShippingCard).props.onUseContactCardAddress()
    assert.equal(fixture.updates.length, 0)
  })

  it('loads the price estimate through the fake request boundary', async () => {
    const fixture = mailingFixture()
    const state = order({ mailingOptions, accuzipValidation: validation() })
    fixture.render(state)
    fixture.effects[1].run()
    assert.equal(fixture.state[2], true)
    await settle()
    const result = findComponent(fixture.render(state), MailingPricingCard).props
    assert.equal(result.pricingEstimate, price)
    assert.equal(result.deliverableRecords, 500)
    assert.equal(result.isCalculatingPricing, false)
  })

  it('does not request an estimate for zero deliverable records', () => {
    const fixture = mailingFixture()
    fixture.render(order({ mailingOptions, accuzipValidation: validation(0) }))
    fixture.effects[1].run()
    assert.equal(fixture.requests.length, 0)
  })

  it('keeps the existing estimate when the request fails', async () => {
    const fixture = mailingFixture(async () => ({ ok: false, json: async () => assert.fail('Unexpected JSON read') }))
    const state = order({ mailingOptions, accuzipValidation: validation() })
    fixture.render(state)
    fixture.state[1] = price
    fixture.effects[1].run()
    await settle()
    assert.equal(findComponent(fixture.render(state), MailingPricingCard).props.pricingEstimate, price)
    assert.equal(fixture.state[2], false)
  })

  it('logs a request error and clears the loading state', async () => {
    const fixture = mailingFixture(async () => { throw new Error('Fake request failure') })
    fixture.render(order({ mailingOptions, accuzipValidation: validation() }))
    fixture.effects[1].run()
    await settle()
    assert.equal(fixture.errors.length, 1)
    assert.equal(fixture.errors[0][0], 'Pricing calculation error:')
    assert.equal(fixture.state[2], false)
    assert.equal(fixture.state[1], null)
  })
})
