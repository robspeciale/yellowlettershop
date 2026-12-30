import { strict as assert } from 'node:assert'
import { createHash } from 'node:crypto'
import { describe, it } from 'mocha'
import type { ProofComparison } from '@/lib/fulfillment/proof-comparison'
import {
  ProofReviewSimulation, SimulatedProofRequests, type SimulatedEligibility, type SimulatedProof,
} from '@/lib/fulfillment/proof-review-simulation'

const hash = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')
const original = Buffer.from('synthetic customer reference')
const reviewer = 'fictional-reviewer'
const identity = {
  ownerId: 'fictional-customer', orderId: 'order-1', productId: '4x6-v2', jobId: 'redstone-1',
  listRevision: 'list-v4', approvalRevision: 'approval-v3', originalSha256: hash(original),
}
const approval = { ...identity, approvedAt: '2026-12-16T00:00:00Z', reviewerId: reviewer }
const pdf = (revision: number) => Buffer.from('synthetic supplier revision ' + revision)
const key = (revision: number) => 'fictional-request-' + revision
const proof = (revision: number) => ({ ...identity, revision, proofSha256: hash(pdf(revision)) })
function eligible(latest = proof(1)): SimulatedEligibility {
  return { latest, customerApprovalValid: true, paymentCaptured: true, productionEligible: true,
    cancelled: false, productionHold: false }
}
const minor = { page: 1, location: 'logo', expected: '0 pt', actual: '0.01 pt', severity: 'B' } as const
const position = { ...minor, actual: '2 pt', severity: 'C' } as const
const text = { page: 2, location: 'offer', expected: '10% off', actual: '20% off', severity: 'D' } as const
const missing = { page: 2, location: 'back', expected: 'page', actual: 'missing', severity: 'D' } as const

function report(n: number, grade: ProofComparison['grade'], ...issues: ProofComparison['issues'][number][]): ProofComparison {
  return { grade, issues, originalSha256: hash(original), proofSha256: hash(pdf(n)), listRevision:identity.listRevision,
    engineVersion: 'v1', ruleVersion: 'v2' }
}
function simulation(...results: ProofComparison[]) {
  const requests = new SimulatedProofRequests()
  const run = new ProofReviewSimulation(approval, original, (reference, received) => {
    assert.equal(hash(reference), hash(original))
    const next = results.shift()
    assert.ok(next)
    assert.equal(hash(received), next.proofSha256)
    return next
  }, requests)
  const receive = (n: number) => {
    requests.register(key(n), proof(n))
    return run.receive(proof(n), pdf(n), key(n))
  }
  return { run, requests, receive }
}

describe('Redstone proof review simulation', () => {
  it('separates a returning issue from a new one and skips unverifiable comparisons', async () => {
    const {receive} = simulation(report(1,'C',position), report(2,'A'), report(3,'E'), report(4,'D',position,text))
    await receive(1)
    assert.deepEqual((await receive(2)).resolved,[position])
    assert.equal((await receive(3)).disposition,'manual-review')
    const current = await receive(4)
    assert.deepEqual(current.reintroduced,[position])
    assert.deepEqual(current.introduced,[text])
    assert.deepEqual(current.remaining,[])
  })
  it('never calls a missing page a correction of the issue on that page',async()=>{
    const {receive} = simulation(report(1,'D',text), report(2,'D',{...missing,location:'Page count'}),report(3,'D',text))
    await receive(1)
    const incomplete = await receive(2)
    assert.equal(incomplete.disposition,'manual-review')
    assert.deepEqual(incomplete.resolved,[])
    assert.deepEqual((await receive(3)).remaining,[text])
  })

  it('checks the emergency stop again after a successful match',async()=>{
    const { run,receive,requests }=simulation(report(1,'A'))
    await receive(1)
    requests.stopApprovals()
    assert.throws(()=>run.simulateApproval(eligible()),/ineligible/)
    assert.equal(run.snapshot().communications.length,0)
  })

  it('keeps one review history per job across new requests and lost receipts',async()=>{
    const { run,receive,requests }=simulation(report(1,'A'),report(2,'A'))
    await receive(1)
    const sent=run.simulateApproval(eligible())
    const duplicate=()=>new ProofReviewSimulation(approval,original,()=>report(2,'A'),requests)
    assert.throws(duplicate,/already under review/)
    await receive(2)
    assert.throws(()=>run.simulateApproval(eligible(proof(2))))
    run.confirmSimulatedReceipt(proof(1),sent.communicationId,'original-receipt')
    assert.equal(run.state,'held')
    assert.throws(duplicate,/already under review/)
    assert.throws(()=>run.simulateApproval(eligible(proof(2))))
    assert.equal(run.snapshot().communications.length,1)
  })
  it('stops displaying an earlier approval when a replacement is registered but has not arrived',async()=>{
    const {run,requests,receive} = simulation(report(1,'A'))
    await receive(1)
    const written = run.simulateApproval(eligible())
    run.confirmSimulatedReceipt(proof(1),written.communicationId,'fictional-receipt')
    assert.equal(run.state,'simulated-approval-recorded')
    requests.register(key(2),proof(2))
    assert.equal(run.state,'held')
    assert.equal(run.snapshot().communications.length,1)
  })

  it('checks both eligible grades against current approval, payment, production and the exact latest revision', async () => {
    for (const result of [report(1, 'A'), report(1, 'B', minor)]) {
      const { run, receive } = simulation(result)
      await receive(1)
      for (const invalid of [
        { customerApprovalValid: false }, { paymentCaptured: false }, { productionEligible: false },
        { cancelled: true }, { productionHold: true }, { latest: proof(2) },
        { latest: { ...proof(1), listRevision: 'changed' } },
      ]) assert.throws(() => run.simulateApproval({ ...eligible(), ...invalid }))
      assert.equal(run.snapshot().communications.length, 0)
      const action = run.simulateApproval(eligible())
      assert.equal(action.kind, 'would-approve')
      assert.match(action.body, /Simulation only.*redstone-1.*revision 1/)
      assert.ok(action.body.includes(proof(1).proofSha256))
      assert.throws(() => run.simulateApproval(eligible()))
    }
  })

  it('requires the same owner, order, product, supplier job, list, approval and actual bytes', async () => {
    assert.throws(() => new ProofReviewSimulation(approval, pdf(1), () => report(1, 'A'), new SimulatedProofRequests()))
    for (const key of Object.keys(identity)) {
      const { run, requests } = simulation(report(1, 'A'))
      const wrong = key === 'originalSha256' ? 'a'.repeat(64) : 'wrong'
      const other = { ...proof(1), [key]: wrong }
      requests.register('unrelated', other)
      await assert.rejects(run.receive(other, pdf(1), 'unrelated'), /Cannot match/)
      assert.deepEqual(run.snapshot().holds, ['unverified-association'])
      assert.equal(run.snapshot().reviews.length, 0)
    }
    const { run, requests } = simulation()
    requests.register(key(1), proof(1))
    await assert.rejects(run.receive(proof(1), pdf(2), key(1)), /Cannot match/)
  })

  it('holds an unverifiable proof, missing versions, conflicting checksums or an edited grade for manual review', async () => {
    for (const result of [
      report(1, 'E'), report(1, 'A', text), report(1, 'B', minor, missing),
      { ...report(1, 'A'), listRevision:'unrelated-list' },
      { ...report(1, 'A'), engineVersion: '' }, { ...report(1, 'A'), ruleVersion: ' ' },
      { ...report(1, 'A'), originalSha256: hash(pdf(1)) }, { ...report(1, 'A'), proofSha256: hash(pdf(2)) },
    ]) {
      const requests = new SimulatedProofRequests()
      requests.register(key(1), proof(1))
      const run = new ProofReviewSimulation(approval, original, () => result, requests)
      const review = await run.receive(proof(1), pdf(1), key(1))
      assert.equal(review.disposition, 'manual-review')
      assert.equal(review.draft, undefined)
      assert.throws(() => run.simulateApproval(eligible()))
    }
    const requests = new SimulatedProofRequests()
    requests.register(key(1), proof(1))
    const failed = new ProofReviewSimulation(approval, original, () => { throw Error('Synthetic failure') }, requests)
    assert.equal((await failed.receive(proof(1), pdf(1), key(1))).disposition, 'manual-review')
    assert.ok(failed.snapshot().events.some(event => event.action === 'comparison-failed'))
  })

  it('drafts numbered corrections for C and D and requires owner review of the exact edited version', async () => {
    for (const result of [report(1, 'C', position), report(1, 'D', position, text, missing)]) {
      const { run, requests, receive } = simulation(result)
      const review = await receive(1)
      assert.equal(review.disposition, 'needs-corrections')
      assert.ok(review.draft)
      const draft = review.draft
      assert.match(draft.body, /1\. Page 1, logo \(severity C\).*Expected "0 pt".*Found "2 pt"/)
      if (result.grade === 'D') {
        assert.match(draft.body, /2\. Page 2, offer \(severity D\).*10% off.*20% off/)
        assert.match(draft.body, /3\. Page 2, back.*missing/)
      }
      assert.throws(() => run.simulateApproval(eligible()))
      const approve = (actor: string, digest: string) =>
        run.simulateOwnerApprovedCorrection(actor, proof(1), digest, 'Incorrect position')
      assert.throws(() => approve('another-user', draft.sha256))
      assert.throws(() => run.simulateOwnerApprovedCorrection(reviewer, proof(1), draft.sha256, ' '), /denial/)
      const edited = run.editCorrection(reviewer, proof(1), draft.sha256, draft.body + '\nPlease verify both sides.', false)
      assert.throws(() => approve(reviewer, draft.sha256))
      assert.deepEqual(run.snapshot().communications, [])
      const action = approve(reviewer, edited.sha256)
      assert.equal(action.kind, 'would-request-correction')
      assert.equal(action.reviewerId, reviewer)
      assert.equal(action.body, edited.body)
      assert.equal(action.reason, 'Incorrect position')
      assert.equal(run.state, 'awaiting-receipt')
      assert.equal(requests.matches(proof(1), key(1)), false)
      assert.throws(() => approve(reviewer, edited.sha256))
      run.confirmSimulatedReceipt(proof(1), action.communicationId, 'accepted-denial')
      assert.equal(run.state, 'pre-print')
      assert.throws(() => requests.register(key(1), proof(2)), /already used/)
      assert.ok(!JSON.stringify(run.snapshot()).includes(key(1)))
    }
  })

  it('keeps original and supplier files immutable and distinguishes resolved, repeated and new discrepancies', async () => {
    const input = Buffer.from(original)
    const source = { ...approval }
    const reports = [report(1, 'D', position, text), report(2, 'D', text, missing), report(3, 'A')]
    const seen: string[] = []
    const requests = new SimulatedProofRequests()
    const run = new ProofReviewSimulation(source, input, (reference) => {
      seen.push(hash(reference))
      reference.fill(0)
      return reports[seen.length - 1]
    }, requests)
    input.fill(0)
    source.jobId = 'changed'
    const firstPdf = pdf(1)
    requests.register(key(1), proof(1))
    const first = await run.receive(proof(1), firstPdf, key(1))
    firstPdf.fill(0)
    first.pdf.fill(0)
    first.disposition = 'check-eligibility'
    Object.assign(reports[0], { grade: 'A' })
    assert.throws(() => run.simulateApproval(eligible()))
    requests.register(key(2), proof(2))
    const next = await run.receive(proof(2), pdf(2), key(2))
    assert.deepEqual(next.resolved, [position])
    assert.deepEqual(next.remaining, [text])
    assert.deepEqual(next.introduced, [missing])
    assert.throws(() => run.simulateOwnerApprovedCorrection(reviewer, proof(1), first.draft!.sha256, 'Stale'))
    requests.register(key(3), proof(3))
    const fixed = await run.receive(proof(3), pdf(3), key(3))
    assert.deepEqual(fixed.resolved, [text, missing])
    assert.equal(run.simulateApproval(eligible(proof(3))).kind, 'would-approve')
    assert.deepEqual(seen, Array(3).fill(identity.originalSha256))
    const snapshot = run.snapshot()
    assert.equal(snapshot.approval.jobId, identity.jobId)
    assert.equal(hash(snapshot.originalPdf), identity.originalSha256)
    assert.equal(hash(snapshot.reviews[0].pdf), proof(1).proofSha256)
    assert.equal(snapshot.reviews[0].comparison?.grade, 'D')
    assert.equal(snapshot.reviews[0].comparison?.engineVersion, 'v1')
    assert.equal(snapshot.reviews[1].comparison?.ruleVersion, 'v2')
    assert.ok(snapshot.events.every(event => Number.isFinite(Date.parse(event.at))))
  })

  it('keeps owner holds and changed customer content blocked even after a matching revision', async () => {
    for (const change of [true, false]) {
      const { run, receive } = simulation(report(1, 'C', position), report(2, 'A'))
      const { draft } = await receive(1)
      assert.ok(draft)
      assert.throws(() => run.hold('another-user', 'Investigate'))
      assert.throws(() => run.hold(reviewer, ' '))
      if (change) run.editCorrection(reviewer, proof(1), draft.sha256, 'Change the approved offer.', true)
      else run.hold(reviewer, 'Check with customer')
      await receive(2)
      assert.throws(() => run.simulateApproval(eligible(proof(2))))
      assert.deepEqual(run.snapshot().holds, [change ? 'new-customer-approval-required' : 'owner-hold'])
    }
  })

  it('reconciles a lost reply on the original communication without a second request', async () => {
    const { run, receive } = simulation(report(1, 'D', text), report(2, 'A'), report(3, 'A'))
    const { draft } = await receive(1)
    const correction = run.simulateOwnerApprovedCorrection(reviewer, proof(1), draft!.sha256, 'Wrong offer')
    await receive(2)
    assert.throws(() => run.simulateApproval(eligible(proof(2))))
    const receipt = (p: SimulatedProof, key: string, value: string) => run.confirmSimulatedReceipt(p, key, value)
    assert.throws(() => receipt(proof(2), correction.communicationId, 'r1'))
    receipt(proof(1), correction.communicationId, 'r1')
    receipt(proof(1), correction.communicationId, 'r1')
    const approval = run.simulateApproval(eligible(proof(2)))
    assert.throws(() => run.simulateApproval(eligible(proof(2))))
    assert.throws(() => receipt(proof(2), approval.communicationId, 'r1'))
    receipt(proof(2), approval.communicationId, 'r2')
    await receive(3)
    assert.throws(() => run.simulateApproval(eligible(proof(3))))
    const { communications, events } = run.snapshot()
    assert.deepEqual(communications.map(item => item.receiptId), ['r1', 'r2'])
    assert.equal(events.filter(item => item.action === 'receipt-confirmed').length, 2)
  })

  it('holds the order when two conflicting receipts claim the same decision', async () => {
    const { run, receive } = simulation(report(1, 'D', text), report(2, 'A'))
    const { draft } = await receive(1)
    const correction = run.simulateOwnerApprovedCorrection(reviewer, proof(1), draft!.sha256, 'Wrong offer')
    run.confirmSimulatedReceipt(proof(1), correction.communicationId, 'first')
    assert.throws(() => run.confirmSimulatedReceipt(proof(1), correction.communicationId, 'second'))
    await receive(2)
    assert.throws(() => run.simulateApproval(eligible(proof(2))))
    assert.deepEqual(run.snapshot().holds, ['receipt-conflict'])
    assert.equal(run.snapshot().communications[0].receiptId, 'first')
  })

  it('deduplicates the latest proof and blocks stale revisions and untrusted callbacks', async () => {
    const { run, receive, requests } = simulation(report(2, 'A'))
    await receive(2)
    await run.receive(proof(2), pdf(2), key(2))
    assert.throws(() => requests.register(key(1), proof(1)), /newer/)
    assert.throws(() => requests.register('other', { ...proof(1), revision: 2 }), /newer/)
    assert.throws(() => run.simulateApproval(eligible(proof(1))))
    assert.equal(run.snapshot().reviews.length, 1)
    await assert.rejects(run.receive({ ...proof(1), revision: 2 }, pdf(1), key(2)), /Cannot match/)
    assert.throws(() => run.simulateApproval(eligible(proof(2))))
  })

  it('reserves a newer proof immediately while finishing comparisons in revision order', async () => {
    let finish!: (result: ProofComparison) => void
    const delayed = new Promise<ProofComparison>(resolve => { finish = resolve })
    const requests = new SimulatedProofRequests()
    const run = new ProofReviewSimulation(approval, original, (_, bytes) =>
      hash(bytes) === hash(pdf(1)) ? delayed : report(2, 'D', text), requests)
    requests.register(key(1), proof(1))
    const first = run.receive(proof(1), pdf(1), key(1))
    requests.register(key(2), proof(2))
    const second = run.receive(proof(2), pdf(2), key(2))
    assert.equal(run.snapshot().reviews.at(-1)?.proof.revision, 2)
    assert.throws(() => run.simulateApproval(eligible(proof(1))))
    assert.throws(() => run.simulateApproval(eligible(proof(2))))
    finish(report(1, 'C', position))
    await first
    const review = await second
    assert.equal(review.disposition, 'needs-corrections')
    assert.deepEqual(review.resolved, [position])
    assert.deepEqual(review.introduced, [text])
  })

  it('blocks unmatched, reused and superseded request keys before a decision', async () => {
    for (const variant of ['unregistered', 'mismatched', 'unknown']) {
      const { run, requests } = simulation(report(1, 'A'))
      if (variant !== 'unregistered') requests.register(key(1), variant === 'mismatched' ? proof(2) : proof(1))
      await assert.rejects(run.receive(proof(1), pdf(1), variant === 'unknown' ? 'unknown' : key(1)))
      assert.deepEqual(run.snapshot().reviews, [])
    }
    for (const variant of ['reused', 'superseded']) {
      const { run, requests, receive } = simulation(report(1, 'A'))
      await receive(1)
      if (variant === 'reused') {
        assert.throws(() => requests.register(key(1), { ...proof(1), jobId: 'another-job' }))
      } else requests.register(key(2), proof(2))
      assert.throws(() => run.simulateApproval(eligible()), /unverified|superseded/i)
      assert.equal(run.snapshot().communications.length, 0)
      assert.ok(!JSON.stringify(run.snapshot()).includes(key(1)))
    }
  })
})
