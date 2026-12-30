import { strict as assert } from 'node:assert'
import { describe, it } from 'mocha'
import { prepareDispatchPackage, verifiedCsv } from '@/lib/fulfillment/dispatch-package'
import { approvedProducts, type PrintProduct } from '@/lib/orders/production-check'
import { randomUUID } from 'node:crypto'
import { candidate, sampleArtwork, sampleCard } from '../orders/postcard-sample'

const recordId = (): string => randomUUID()

function input(provider: 'redstone' | 'email' = 'redstone') {
  const digest = 'a'.repeat(64)
  const records = [
    { first_name:'Jo', last_name:'Bell', company:'Test & Co', address_line_1:'1 MAIN ST',
      address_line_2:'UNIT 2', city:'BOSTON', state:'MA', zip_code:'02108-0005',
      id:recordId(), zip:'02108-0005', email:'private@example.test', phone:'202-555-0123' },
    { first_name:'Jo & Kim', last_name:'Lee', company:'Test', address_line_1:'2 MAIN ST',
      address_line_2:'', city:'BOSTON', state:'MA', zip_code:'02108-0006', zip:'02108-0006', id:recordId() },
  ]
  const state = {
    printColor:'4/4', designAndContent:{ design:{ designJson:sampleArtwork() }, contactCard:sampleCard(randomUUID(),randomUUID()) },
    approval: { quoteRevision:'b'.repeat(64) }, fulfillmentRecipients:records,
    mailingOptions: { serviceLevel:'full_service', includePostage:true,
      mailPieceFormat:'postcard_4x6', paperStock:'standard_14pt', finish:'matte', postageType:'first_class_forever' },
  }
  const order = { id:'order', created_by:'owner', payment_status:'captured', status:'processing',
    record_count:records.length, mail_class:'full_service', postage_type:'first_class_forever',
    metadata: { proof_sha256:digest, order_state:state } }
  return { order, records, provider, vendorId:'test', proofPath:'owner/proofs/order-order-' + digest + '.pdf' }
}

function simulatedProduct(channel: PrintProduct['channel'], test: (product: PrintProduct) => void) {
  const catalog = approvedProducts as PrintProduct[]
  const product = { ...candidate('test'), channel }
  catalog.push(product)
  try { test(product) } finally { assert.equal(catalog.pop(), product) }
}

describe('frozen dispatch package', () => {
  for (const channel of ['redstone','email'] as const) {
    it('binds the exact ' + channel + ' files, selected product and ordered rows without contact data', () => {
      simulatedProduct(channel, product => {
        const job = input(channel)
        const { csv, manifest } = prepareDispatchPackage(job)
        assert.ok(manifest.printerInstructions.includes(product.printerInstructions!))
        assert.equal(manifest.purpose,'proof_preparation')
        assert.equal(manifest.printColor,'4/4')
        assert.match(manifest.printerInstructions,/100# dull cover 4\/4/)
        assert.match(manifest.printerInstructions,/Hold for written approval/)
        assert.equal(manifest.recordCount, 2)
        assert.match(csv, /UNIT 2,BOSTON,MA,02108-0005,Test & Co/)
        assert.match(csv, /Jo & Kim,Lee/)
        assert.doesNotMatch(csv + JSON.stringify(manifest), /private@|202-555/)
        for (const row of job.records) assert.ok(!(csv + JSON.stringify(manifest)).includes(row.id))
        assert.equal(verifiedCsv(Buffer.from(csv), manifest.csvSha256), true)
        assert.equal(verifiedCsv(Buffer.from(csv + 'x'), manifest.csvSha256), false)
        assert.deepEqual(prepareDispatchPackage(job).manifest, manifest)
        job.records.reverse()
        assert.notEqual(prepareDispatchPackage(job).manifest.packageSha256, manifest.packageSha256)
        job.records.reverse()
        product.printerInstructions = 'Synthetic upgrade instructions'
        assert.notEqual(prepareDispatchPackage(job).manifest.packageSha256, manifest.packageSha256)
        product.printerInstructions = ''
        assert.throws(() => prepareDispatchPackage(job), /instructions/)
      })
    })

    it('does not package duplicate, excluded or incomplete rows for ' + channel, () => {
      simulatedProduct(channel, () => {
        const job = input(channel)
        const [first,second] = job.records
        for (const change of [{id:first.id},{id:''},{zip:'02108-1000'},{excluded:true},
          {address_line_1:'1 MAIN STREET APT 2'},{address_line_2:'UNIT'},{last_name:''}]) {
          job.records[1] = {...second,...change}
          assert.throws(() => prepareDispatchPackage(job), /unsupported/)
        }
      })
    })

    it('holds personalized samples even when the ' + channel + ' product is available', () => {
      simulatedProduct(channel, () => {
        const job = input(channel)
        const line = job.order.metadata.order_state.designAndContent.design.designJson.pages.front[0]
        assert.ok(line.type === 'text')
        line.content = 'Hello {{first_name}}'
        assert.throws(() => prepareDispatchPackage(job), /personalized sample/)
        job.records.pop()
        job.order.record_count = 1
        assert.throws(() => prepareDispatchPackage(job), /personalized sample/)
      })
    })

    it('holds mismatched ' + channel + ' records, options, proof, owner, vendor and count', () => {
      simulatedProduct(channel, () => {
        const job = input(channel)
        assert.throws(() => prepareDispatchPackage({ ...job, records:[...job.records].reverse() }))
        assert.throws(() => prepareDispatchPackage({ ...job, proofPath:'owner/proofs/order-order.pdf' }))
        assert.throws(() => prepareDispatchPackage({ ...job, vendorId:'other' }))
        for (const change of [{ postage_type:'standard' }, { created_by:'other' }, { record_count:1 }]) {
          assert.throws(() => prepareDispatchPackage({ ...job, order:{ ...job.order, ...change } }))
        }
        job.order.metadata.order_state.mailingOptions.finish = 'gloss'
        assert.throws(() => prepareDispatchPackage(job))
        for (const name of ['=1+1', ' +4', '＠A1', '\u200b =1+1', '\uFFFD', 'a\u2028b', 'a\u0000b', 'a\nb']) {
          const unsafe = input(channel)
          unsafe.records[0].first_name = name
          assert.throws(() => prepareDispatchPackage(unsafe), /unsupported/)
        }
      })
    })
  }

  it('preserves accented names and punctuation in email CSV but holds lossy Redstone conversions', () => {
    const email = input('email')
    email.records[0].first_name = 'Renée'
    email.records[0].last_name = "O'Hara"
    email.records[0].company = 'A, "B"'
    simulatedProduct('email', () => {
      const { csv } = prepareDispatchPackage(email)
      assert.match(csv, /Renée,O'Hara/)
      assert.match(csv, /"A, ""B"""/)
    })
    simulatedProduct('redstone', () => {
      assert.throws(() => prepareDispatchPackage(email), /review/)
    })
  })

  it('refuses options that would send the printer indistinguishable instructions', () => {
    const catalog = approvedProducts as PrintProduct[]
    simulatedProduct('redstone', product => {
      const premium: PrintProduct = { ...product, stock:'premium_16pt' }
      catalog.push(premium)
      try {
        assert.throws(() => prepareDispatchPackage(input()), /confirmed instructions/)
        premium.printerInstructions = 'Synthetic premium instructions'
        assert.ok(prepareDispatchPackage(input()).manifest.printerInstructions.includes(product.printerInstructions!))
      } finally {
        assert.equal(catalog.pop(), premium)
      }
    })
  })

  it('rejects a changed back color and binds the neutral back to one-color instructions', () => {
    simulatedProduct('redstone', product => {
      const job = input()
      const state = job.order.metadata.order_state
      const artwork = state.designAndContent.design.designJson
      const before = prepareDispatchPackage(job)
      Object.assign(artwork.pages.back[0],{ color:'#333333' })
      assert.throws(() => prepareDispatchPackage(job),/print color/)
      state.printColor = '4/1'
      const { manifest } = prepareDispatchPackage(job)
      assert.notEqual(before.manifest.packageSha256,manifest.packageSha256)
      assert.match(manifest.printerInstructions,/100# dull cover 4\/1/)
      product.printerInstructions = 'Test only. 4/4.'
      assert.throws(() => prepareDispatchPackage(job),/instructions/)
    })
  })
})
