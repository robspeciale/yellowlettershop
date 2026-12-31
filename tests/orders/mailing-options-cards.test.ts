import assert from 'node:assert/strict'
import React from 'react'
import { renderToStaticMarkup } from 'react-dom/server'
import { JSDOM } from 'jsdom'
import { RadioGroup } from '@/components/ui/radio-group'
import { Checkbox } from '@/components/ui/checkbox'
import { Input } from '@/components/ui/input'
import { MailingServiceCard } from '@/components/orders/steps/mailing-options/MailingServiceCard'
import { MailingFormatCard } from '@/components/orders/steps/mailing-options/MailingFormatCard'
import { MailingPostageCard } from '@/components/orders/steps/mailing-options/MailingPostageCard'
import { MailingPricingCard } from '@/components/orders/steps/mailing-options/MailingPricingCard'
import { MailingShippingCard } from '@/components/orders/steps/mailing-options/MailingShippingCard'
import {
  address, findButtons, findComponent, mailingFixture, mailingOptions, order, price,
} from './mailing-options-fixture'

function inspect(tree: React.ReactNode, check: (document: Document, text: string) => void): void {
  const dom = new JSDOM(renderToStaticMarkup(tree))
  try {
    check(dom.window.document, dom.window.document.body.textContent ?? '')
  } finally {
    dom.window.close()
  }
}

describe('Extracted mailing option cards', () => {
  it('preserves the service labels, badges, selected value, and callback', () => {
    const changes: string[] = []
    const tree = MailingServiceCard({ mailingOptions, onServiceLevelChange: value => changes.push(value) })
    const group = findComponent(tree, RadioGroup)
    assert.equal(group.props.value, 'full_service')
    group.props.onValueChange?.('print_only')
    assert.deepEqual(changes, ['print_only'])
    inspect(tree, (document, text) => {
      assert.equal(document.querySelectorAll('[role="radio"]').length, 3)
      assert.equal(document.querySelector('[role="radio"][data-state="checked"]')?.id, 'full_service')
      for (const label of ['Full Service Mailing', 'Ship Processed', 'Print-Ready Files Only', 'USPS Drop-off', 'Digital Download']) {
        assert.ok(text.includes(label))
      }
    })
  })

  it('keeps exact quote characters, paper surcharges, finish labels, and default choices', () => {
    const changes: [string, string][] = []
    const tree = MailingFormatCard({ onFormatChange: (field, value) => changes.push([field, value]) })
    findComponent(tree, RadioGroup).props.onValueChange?.('postcard_5x7')
    assert.deepEqual(changes, [['mailPieceFormat', 'postcard_5x7']])
    inspect(tree, (document, text) => {
      for (const label of ['4" x 6" Postcard', '5" x 7" Postcard', '8.5" x 11" Letter', 'Folded Letter']) {
        assert.ok(text.includes(label))
      }
      for (const label of ['Premium thickness (+$0.05/piece)', 'Luxury thickness (+$0.10/piece)', 'Gloss (+$0.02/piece)', 'UV Coating (+$0.05/piece)']) {
        assert.ok(text.includes(label))
      }
      assert.deepEqual(
        Array.from(document.querySelectorAll('[role="radio"][data-state="checked"]'), node => node.id),
        ['postcard_4x6', 'standard_14pt', 'matte'],
      )
      assert.equal(document.querySelectorAll('[role="radio"]').length, 10)
    })
  })

  it('preserves postage rates, selection, and checkbox callbacks', () => {
    const changes: unknown[] = []
    const tree = MailingPostageCard({
      mailingOptions, onIncludePostageChange: value => changes.push(value),
      onPostageTypeChange: value => changes.push(value),
    })
    findComponent(tree, Checkbox).props.onCheckedChange?.(false)
    findComponent(tree, RadioGroup).props.onValueChange?.('standard')
    assert.deepEqual(changes, [false, 'standard'])
    inspect(tree, (document, text) => {
      assert.equal(document.querySelector('[role="checkbox"]')?.getAttribute('aria-checked'), 'true')
      assert.equal(document.querySelector('[role="radio"][data-state="checked"]')?.id, 'forever')
      assert.ok(text.includes('Standard First-Class Forever stamps ($0.73 each)'))
      assert.ok(text.includes('Discounted First-Class postage (requires 200+ pieces, ~$0.60 each)'))
      assert.ok(text.includes('Standard/Marketing Mail (bulk rates, 3-10 day delivery, ~$0.25 each)'))
    })
  })

  it('hides postage choices when postage is unchecked', () => {
    const tree = MailingPostageCard({
      mailingOptions: { ...mailingOptions, includePostage: false },
      onIncludePostageChange: () => undefined, onPostageTypeChange: () => undefined,
    })
    inspect(tree, document => assert.equal(document.querySelectorAll('[role="radio"]').length, 0))
  })

  it('preserves every address input, selected value, state limit, and callbacks', () => {
    const changes: unknown[] = []
    const tree = MailingShippingCard({
      mailingOptions, shippingAddress: address,
      onShippingAddressChange: (field, value) => changes.push([field, value]),
      onUseContactCardAddress: () => changes.push('copy'),
    })
    findComponent(tree, Input).props.onChange?.({ target: { value: 'updated' } } as React.ChangeEvent<HTMLInputElement>)
    findButtons(tree)[0].props.onClick?.({} as React.MouseEvent<HTMLButtonElement>)
    assert.deepEqual(changes, [['address_line_1', 'updated'], 'copy'])
    inspect(tree, (document, text) => {
      const values = Array.from(document.querySelectorAll('input'), input => [input.id, input.value])
      assert.deepEqual(values, [
        ['address1', address.address_line_1], ['address2', ''], ['city', address.city],
        ['state', address.state], ['zip', address.zip_code],
      ])
      assert.equal(document.querySelector('#state')?.getAttribute('maxLength'), '2')
      assert.ok(text.includes('Billing address for postage and shipping charges'))
    })
  })

  it('keeps the shipping question for processed mail', () => {
    inspect(MailingShippingCard({
      mailingOptions: { ...mailingOptions, serviceLevel: 'ship_processed' }, shippingAddress: address,
      onShippingAddressChange: () => undefined, onUseContactCardAddress: () => undefined,
    }), (_, text) => assert.ok(text.includes('Where should we ship your printed mail pieces?')))
  })

  it('preserves the price breakdown and per-piece rounding', () => {
    inspect(React.createElement(MailingPricingCard, {
      mailingOptions, pricingEstimate: price, isCalculatingPricing: false, deliverableRecords: 500,
    }), (_, text) => {
      for (const label of ['$225.00', '$365.00', '-$6.75', '$583.25', '$1.167 per piece', '5-7 business days']) {
        assert.ok(text.includes(label), label)
      }
      assert.ok(!text.includes('Shipping:'))
      assert.ok(text.includes('Estimated costs for 500 deliverable pieces'))
    })
  })

  it('keeps the estimate loading state', () => {
    inspect(React.createElement(MailingPricingCard, {
      mailingOptions, pricingEstimate: price, isCalculatingPricing: true, deliverableRecords: 500,
    }), (_, text) => {
      assert.ok(text.includes('Calculating pricing...'))
      assert.ok(!text.includes('Printing:'))
      assert.ok(!text.includes('Estimated delivery:'))
    })
  })

  for (const level of ['ship_processed', 'print_only'] as const) {
    it(`preserves the apostrophe in the ${level} notice`, () => {
      inspect(mailingFixture().render(order({ mailingOptions: { ...mailingOptions, serviceLevel: level } })), (_, text) => {
        assert.ok(text.includes(level === 'ship_processed'
          ? "You'll need to apply postage and mail locally."
          : "You'll receive print-ready PDF files optimized for commercial printing."))
      })
    })
  }
})
