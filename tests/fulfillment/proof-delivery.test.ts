import { strict as assert } from 'node:assert'
import { createHash } from 'node:crypto'
import { describe, it } from 'mocha'
import { parseFictionalProofDelivery } from '@/lib/fulfillment/proof-delivery'
import { SimulatedProofRequests } from '@/lib/fulfillment/proof-review-simulation'

const origin = 'https://files.proof.test'
const first = origin + '/print/front.pdf'
const second = origin + '/print/back.pdf'
const data = origin + '/print/list.csv'
const key = 'fictional-request-17'
const callback = (body: string) => ({ method: 'POST', contentType: 'application/x-www-form-urlencoded', body })
const single = 'Proofs[key]=' + key + '&Proofs[urls][]=' + first
const hash = (input: Uint8Array | string) => createHash('sha256').update(input).digest('hex')

describe('Redstone fictional proof delivery', () => {
  it('parses assumed bracket notation without exposing the request key, notes or full URLs', () => {
    const body = new URLSearchParams([
      ['Proofs[key]', key], ['Proofs[urls][]', first], ['Proofs[urls][]', second],
      ['Proofs[notes]', 'Fictional note + details'], ['Proofs[data_print_file][]', data],
    ]).toString()
    const input = callback(body)
    input.contentType += '; charset=UTF-8'
    const delivery = parseFictionalProofDelivery(input, origin)
    assert.deepEqual(delivery, {
      status: 'unassociated', requestDigest: hash(key), notesPresent: true,
      proofPaths: ['/print/front.pdf', '/print/back.pdf'], dataPrintPaths: ['/print/list.csv'],
    })
    assert.equal(Object.isFrozen(delivery), true)
    assert.equal(Object.isFrozen(delivery.proofPaths), true)
  })

  it('respects contiguous explicit indices, even out of order, and keeps optional fields separate', () => {
    const body = 'Proofs[urls][1]=' + second + '&Proofs[key]=' + key + '&Proofs[urls][0]=' + first
    const delivery = parseFictionalProofDelivery(callback(body), origin)
    assert.deepEqual(delivery.proofPaths, ['/print/front.pdf', '/print/back.pdf'])
    assert.deepEqual(delivery.dataPrintPaths, [])
    assert.equal(delivery.notesPresent, false)
  })

  it('requires a form POST and a configured fictional HTTPS origin', () => {
    for (const badOrigin of [
      '', 'https://example.org', 'http://files.proof.test', origin + '/path', origin + ':443',
      'https://files.proof.test.example.org', 'https://name@files.proof.test', 'https://proof.test',
    ]) assert.throws(() => parseFictionalProofDelivery(callback(single), badOrigin))
    for (const changes of [
      { method: 'GET' }, { contentType: 'application/json' },
      { contentType: 'application/x-www-form-urlencoded; charset=latin1' },
      { contentType: 'application/x-www-form-urlencoded; charset=utf-8; charset=utf-8' },
    ]) assert.throws(() => parseFictionalProofDelivery({ ...callback(single), ...changes }, origin))
  })

  it('rejects missing, duplicated, unknown, mixed or malformed fields without echoing input', () => {
    for (const body of [
      '', 'Proofs[key]=' + key, 'Proofs[urls][]=' + first, single.replace(key, ''), single.replace(key, 'untrusted'),
      single.replace('[]', ''), single.replace('[]', '[01]'), single.replace('[]', '[1]'),
      single.replace('[]', '[0]') + '&Proofs[urls][0]=' + second,
      single + '&Proofs[urls][1]=' + second, single + '&Proofs[data_print_file][0]=' + data,
      single + '&Proofs[urls][]=' + first, single + '&Proofs[data_print_file][]=' + first,
      single + '&Proofs[notes]=one&Proofs[notes]=two', single + '&Proofs%5Bkey%5D=' + key,
      single + '&Proofs[revision]=1', single + '&Proofs[job]=123', single + '&Proofs[notes]=%C0%AF',
      single + '&Proofs[notes]=%0', single + '&Proofs[notes]=%00', single + '&',
      single + '&Proofs[notes]=' + 'a'.repeat(66000),
    ]) {
      assert.throws(() => parseFictionalProofDelivery(callback(body), origin), {
        message: 'Invalid fictional proof delivery',
      })
    }
  })

  it('rejects unexpected origins and noncanonical paths in both arrays', () => {
    for (const url of [
      '', origin, '//files.proof.test/front.pdf', 'http://files.proof.test/front.pdf',
      'https://files.proof.test@other.test/front.pdf', origin + '.other.test/front.pdf',
      origin + '//front.pdf', origin + '/folder/../front.pdf', origin + '/dir\\file.pdf',
      origin + '/print/%252e%252e/back.pdf', second + '?auth=fictional', second + '#fragment',
    ]) {
      assert.throws(() => parseFictionalProofDelivery(callback(single.replace(first, url)), origin))
      assert.throws(() => parseFictionalProofDelivery(callback(single + '&Proofs[data_print_file][]=' + url), origin))
    }
  })

  it('requires an independent job record even after a local file matches the fictional proof digest', () => {
    const delivery = parseFictionalProofDelivery(callback(single), origin)
    const files = new Map([['/print/front.pdf', Buffer.from('fictional sample bytes')]])
    const bytes = files.get(delivery.proofPaths[0])
    assert.ok(bytes)
    const proof = {
      ownerId: 'user', orderId: 'order', productId: 'product', jobId: 'job',
      listRevision: 'list', approvalRevision: 'approval', originalSha256: hash('original'),
      revision: 1, proofSha256: hash(bytes),
    }
    const requests = new SimulatedProofRequests()
    assert.equal(requests.matches(proof, key), false)
    requests.register(key, proof)
    assert.equal(requests.matches(proof, key), true)
    assert.equal(requests.matches({ ...proof, proofSha256: hash('different') }, key), false)
    assert.equal(delivery.status, 'unassociated')
  })
})
