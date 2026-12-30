import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { describe, it } from 'mocha'
import { PDFDocument, PDFName, rgb } from 'pdf-lib'
import { register } from 'tsconfig-paths'
import type { CombinedDelivery } from '@/lib/fulfillment/combined-proof'
import type { PageProblem } from '@/lib/fulfillment/combined-pages'

if (require.main === module) {
  void exercise().catch(error => { console.error(error); process.exitCode = 1 })
} else {
  describe('P0.5 · Combined fictional printer PDF', () => {
    it('requires a fresh complete letter and postcard comparison before any simulated approval', function () {
      this.timeout(90000)
      const report = execFileSync(process.execPath, ['-r', './tests/setup/register.js', __filename],
        { stdio: 'pipe', encoding: 'utf8', timeout: 80000, windowsHide: true })
      assert.match(report, /letter: 9 pages rechecked/)
      assert.match(report, /postcard: 6 pages rechecked/)
      assert.match(report, /No release or external requests/)
    })
  })
}

const read = { updateMetadata: false }
async function reorder(bytes: Uint8Array, order: number[]) {
  const original = await PDFDocument.load(bytes, read)
  const copy = await PDFDocument.create(read)
  for (const page of await copy.copyPages(original, order)) copy.addPage(page)
  return copy.save()
}

async function exercise() {
  let requests = 0
  global.fetch = async () => { requests++; throw Error('Offline only') }
  register({ baseUrl: process.cwd(), paths: {
    '@/*': ['./*'], 'server-only': ['node_modules/next/dist/compiled/server-only/empty.js'],
  } })
  const { fictionalRun } = await import('./personalized-fixture')
  const { assembleFictionalBatch, batchDigest } = await import('@/lib/fulfillment/combined-pages')
  const { pinCombinedProof } = await import('@/lib/fulfillment/combined-proof')
  const { approvedProducts } = await import('@/lib/orders/production-check')
  const { proofPreparationVerified } = await import('@/lib/fulfillment/proof-preparation')

  for (const kind of ['letter', 'postcard'] as const) {
    const { source, output } = await fictionalRun(kind)
    const batch = await assembleFictionalBatch(output)
    const review = await pinCombinedProof(source)
    assert.equal(review.status, 'ready')
    const letter = kind === 'letter'
    const stride = letter ? 3 : 2
    const count = stride * 3
    const indexes = Array.from({ length: count }, (_, i) => i)
    assert.equal(batch.pages.length, count)
    const key = (n: number) => 'fictional-' + kind + '-' + n
    let revision = 0
    let blocked = 0

    const incoming = (pdf = batch.pdf): CombinedDelivery => {
      revision++
      const pdfSha256 = batchDigest(pdf)
      const registration = review.register(revision, key(revision), pdfSha256)
      assert.equal(registration.status, 'registered')
      assert.equal(registration.release, false)
      return { pdf, manifest: { revision, pdfSha256, mailingRevision: output.revision,
        csv: output.csv, pages: structuredClone(batch.pages) } }
    }
    const compare = (data: CombinedDelivery) => review.compare(source, revision, key(revision), data)
    const decide = (id: string) => review.simulateApproval(source, revision, key(revision), id)
    const first = incoming()
    assert.equal(decide('made-up').status, 'held')
    const initial = await compare(first)
    assert.equal(initial.status, 'matched', JSON.stringify(initial))
    assert.equal(initial.compared, count)
    assert.equal(initial.release, false)
    const prior = initial.comparisonId
    const denied = async (data: CombinedDelivery, reason: string, issue?: PageProblem['issue']) => {
      assert.equal(decide(prior).status, 'held')
      const result = await compare(data)
      assert.equal(result.status, 'held', reason)
      assert.equal(result.reason, reason)
      if (issue) assert.ok(result.problems.some(p => p.issue === issue), JSON.stringify(result))
      assert.equal(result.release, false)
      assert.doesNotMatch(JSON.stringify(result), /Avery|TEST ST|02108|@|fictional-/)
      assert.equal(decide(prior).status, 'held')
      assert.equal(decide('made-up').status, 'held')
      blocked++
      return result
    }

    // Do not repair the order of a PDF or rely on the number of pages alone.
    const swapped = [...indexes]
    ;[swapped[0], swapped[1]] = [1, 0]
    await denied(incoming(await reorder(batch.pdf, swapped)), 'pdf', 'out-of-order')
    await denied(incoming(await reorder(batch.pdf, [...indexes, 0])), 'pdf', 'extra')
    const duplicate = [...indexes]
    // First and third have the same name. These two sides look identical.
    const repeatedSide = letter ? 1 : 0
    duplicate[2 * stride + repeatedSide] = repeatedSide
    const duplicateResult = await denied(incoming(await reorder(batch.pdf, duplicate)), 'pdf', 'duplicate')
    assert.ok(duplicateResult.problems.some(p => p.issue === 'missing'))
    assert.ok(!duplicateResult.problems.some(p => p.issue === 'content'))
    assert.equal(duplicateResult.compared, count)
    const shifted = [...indexes.slice(stride), ...indexes.slice(0, stride)]
    const shiftedPdf = await reorder(batch.pdf, shifted)
    await denied(incoming(shiftedPdf), 'pdf', 'out-of-order')
    const colluding = incoming(shiftedPdf)
    colluding.manifest.pages = shifted.map((i, j) => ({ ...batch.pages[i], page: j + 1 }))
    await denied(colluding, 'manifest')
    if (letter) {
      const crossed = [...indexes]
      ;[crossed[2], crossed[5]] = [5, 2]
      await denied(incoming(await reorder(batch.pdf, crossed)), 'pdf', 'out-of-order')
    }
    const untagged = await PDFDocument.load(batch.pdf, read)
    untagged.getPage(0).node.delete(PDFName.of('YLSFictionalPage'))
    await denied(incoming(await untagged.save()), 'pdf', 'unknown')
    const altered = await PDFDocument.load(batch.pdf, read)
    altered.setTitle('Changed document')
    const different = await denied(incoming(await altered.save()), 'pdf')
    assert.equal(different.compared, count)
    assert.equal(different.problems.length, 0)
    const transfer = incoming()
    transfer.pdf = shiftedPdf
    await denied(transfer, 'delivery')
    for (const field of ['revision', 'csv', 'pages', 'mailingRevision', 'pdfSha256'] as const) {
      const packet = incoming()
      if (field === 'revision') packet.manifest.revision--
      else if (field === 'pages') packet.manifest.pages.pop()
      else packet.manifest[field] += 'changed'
      await denied(packet, 'manifest')
    }

    // A newly registered version invalidates a decision immediately, even when
    // the bytes match. A late comparison must never certify the newer delivery.
    const retry = await compare(incoming())
    assert.equal(retry.status, 'matched')
    assert.notEqual(retry.comparisonId, prior)
    const pending = compare(incoming())
    const newer = incoming()
    assert.equal(decide(retry.comparisonId).status, 'held')
    assert.equal((await pending).status, 'held')
    const later = await compare(newer)
    assert.equal(later.status, 'matched')
    assert.equal(review.register(revision + 1, key(revision), batchDigest(batch.pdf)).status, 'held')
    assert.equal(decide(later.comparisonId).status, 'held')
    // A change in the frozen recipients during comparison invalidates the
    // result even if the first check and all pages were correct.
    const changed = structuredClone(source)
    const queued = incoming()
    const whileEditing = review.compare(changed, revision, key(revision), queued)
    changed.fulfillmentRecipients[0].last_name = 'New'
    assert.equal((await whileEditing).status, 'held')
    assert.equal((await compare(queued)).status, 'held')
    const wrongTenant = structuredClone(source)
    wrongTenant.identity.tenantId = source.identity.jobId
    const original = await compare(incoming())
    assert.equal(original.status, 'matched')
    assert.equal(review.simulateApproval(wrongTenant, revision, key(revision), original.comparisonId).status, 'held')
    assert.equal(decide(original.comparisonId).status, 'held')

    // Return the missing final page but damage a previously clean address.
    // The earlier comparison cannot be patched with just the corrected page.
    const missing = await denied(incoming(await reorder(batch.pdf, indexes.slice(0, -1))), 'pdf', 'missing')
    assert.equal(missing.compared, count - 1)
    // Replacing the attachment without a new revision and key cannot restore approval.
    assert.equal(review.register(revision, key(revision), batchDigest(batch.pdf)).status, 'held')
    assert.equal((await compare({ pdf: batch.pdf, manifest: { ...first.manifest, revision } })).status, 'held')
    assert.equal(decide(prior).status, 'held')
    const masked = await PDFDocument.load(batch.pdf, read)
    masked.getPage(stride - 1).drawRectangle({
      x: letter ? 88 : 210, y: 144, width: 40, height: 12, color: rgb(1, 1, 1),
    })
    const partial = await denied(incoming(await masked.save()), 'pdf', 'content')
    assert.equal(partial.compared, count)
    assert.ok(partial.problems.some(p => p.page === stride))
    const fixed = incoming()
    const fullReview = compare(fixed)
    assert.equal(decide(prior).status, 'held')
    const complete = await fullReview
    assert.equal(complete.status, 'matched')
    assert.equal(complete.compared, count)
    assert.equal(complete.release, false)
    assert.notEqual(complete.comparisonId, prior)
    assert.equal(decide(prior).status, 'held')
    assert.equal(review.simulateApproval(source, revision, key(1), complete.comparisonId).status, 'held')
    assert.equal(review.simulateApproval(source, 1, key(1), prior).status, 'held')
    assert.deepEqual(decide(complete.comparisonId), { status: 'simulated-approval', revision, release: false })
    assert.equal(decide(complete.comparisonId).status, 'held')
    assert.equal((await compare(fixed)).status, 'held')
    console.log(kind + ':', count, 'pages rechecked.', blocked, 'faulty deliveries held. One simulated approval.')
  }
  assert.equal(requests, 0)
  assert.equal(approvedProducts.length, 0)
  assert.equal(proofPreparationVerified(), false)
  console.log('No release or external requests.')
}
