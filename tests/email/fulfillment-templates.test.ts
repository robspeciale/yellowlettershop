import { describe, it } from 'mocha'
import { strict as assert } from 'assert'
import { vendorDispatchEmail, orderShippedEmail } from '../../lib/email/templates'

describe('vendorDispatchEmail', () => {
  const base = {
    shortId: 'AB12CD34',
    vendorName: 'PrintCo',
    printerInstructions: 'Sample cover & finish\n<test only>',
    recordCount: 250,
    mailClass: 'first_class',
    postageType: 'stamp',
    proofUrl: 'https://x/proof',
    csvUrl: 'https://x/csv',
  }

  it('includes the order facts and both download links', () => {
    const c = vendorDispatchEmail(base)
    assert.ok(c.html.includes('Sample cover &amp; finish<br>&lt;test only&gt;'))
    assert.ok(c.text.includes(base.printerInstructions))
    assert.throws(() => vendorDispatchEmail({ ...base, printerInstructions: '  ' }), /Missing approved/)
    assert.ok(c.subject.includes('AB12CD34'))
    assert.ok(c.html.includes('https://x/proof'))
    assert.ok(c.html.includes('https://x/csv'))
    assert.ok(c.html.includes('250'))
    assert.ok(c.text.includes('https://x/proof'))
  })

  it('requires a separate written release in every version of the proof request', () => {
    const { subject, text, html } = vendorDispatchEmail(base)
    for (const part of [subject, text, html]) {
      assert.match(part, /proof (?:preparation )?only/i)
      assert.match(part, /production hold/i)
      assert.match(part, /do not print or mail/i)
      assert.match(part, /separate explicit written release/i)
      assert.doesNotMatch(part, /new print job|ready for production/i)
    }
    for (const body of [text, html]) {
      assert.match(body, /customer approved/i)
      assert.match(body, /captured the payment/i)
      assert.match(body, /First Class/)
      assert.match(body, /Stamp/)
      assert.match(body, /expire in 7 days/)
      assert.ok(body.includes(base.proofUrl) && body.includes(base.csvUrl))
      assert.ok(body.search(/do not print or mail/i) < body.indexOf(base.proofUrl))
    }
  })

  it('escapes vendor-controlled fields', () => {
    const c = vendorDispatchEmail({ ...base, vendorName: '<img src=x onerror=alert(1)>' })
    assert.ok(!c.html.includes('<img src=x'))
  })

  it('renders cleanly when mail class and postage are unknown', () => {
    const c = vendorDispatchEmail({ ...base, mailClass: null, postageType: null })
    assert.ok(!c.html.includes('undefined'))
    assert.ok(!c.html.includes('null'))
  })
})

describe('orderShippedEmail', () => {
  it('shows tracking when present', () => {
    const c = orderShippedEmail({
      orderId: 'order-uuid',
      shortId: 'S1',
      trackingNumber: '9400111899',
      trackingCarrier: 'USPS',
      appUrl: 'https://app.example.com',
    })
    assert.ok(c.html.includes('9400111899'))
    assert.ok(c.html.includes('USPS'))
    assert.ok(c.html.includes('https://app.example.com/orders/order-uuid'))
  })

  it('omits tracking cleanly when absent', () => {
    const c = orderShippedEmail({
      orderId: 'order-uuid',
      shortId: 'S1',
      appUrl: 'https://app.example.com',
    })
    assert.ok(!c.html.includes('undefined'))
    assert.ok(!c.html.includes('null'))
    assert.ok(c.subject.includes('S1'))
  })

  it('escapes tracking fields', () => {
    const c = orderShippedEmail({
      orderId: 'order-uuid',
      shortId: 'S1',
      trackingNumber: '<script>alert(1)</script>',
      trackingCarrier: 'USPS',
      appUrl: 'https://app.example.com',
    })
    assert.ok(!c.html.includes('<script>'))
  })
})
