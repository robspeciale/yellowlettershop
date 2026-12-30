// Tiny synthetic inputs exercise the evidence contract in CI without rendering or loading private PDFs.
import type { ProofComparison } from '@/lib/fulfillment/proof-comparison'
import { validateEvidence, type VerifiedEvidence } from '@/lib/fulfillment/shadow-evidence'
import { digest } from '@/lib/fulfillment/shadow-review'

const png = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNk+A8AAQUBAScY42YAAAAASUVORK5CYII='
const encode = (input:string) => Buffer.from(input).toString('base64')
const source = 'fictional static artwork'
const approvedCsv = 'name,zip\nSample Recipient,02108-0005\n'

export function fictionalBundle() {
  const variants = {
    zip:encode('wrong zip'), match:encode('correct merge'), offer:encode('wrong amount'),
    minor:encode('one speck'), noise:encode('six specks'), failed:encode('broken proof'),
  }
  function proof(name:keyof typeof variants, grade:ProofComparison['grade'], total:number, location = '',
    expected = 'Unchanged', actual = total + ' pixels changed') {
    const comparison:ProofComparison = {
      originalSha256:digest(source), proofSha256:digest(Buffer.from(variants[name], 'base64')),
      listRevision:digest(approvedCsv), ruleVersion:'4x6-1-4-1', engineVersion:'postcard-1', grade,
      issues:grade === 'A' ? [] : [{ page:name === 'zip' ? 2 : 1, location, expected, actual, severity:grade }],
    }
    if (grade !== 'E') comparison.pixelEvidence = {
      total, peak:grade === 'D' ? 255 : total ? 1 : 0, critical:grade === 'D',
    }
    return { pages:grade === 'E' ? [] : [png, png], comparison }
  }
  const data = {
    version:1, original:[png, png], expected:[png, png],
    variants:{
      zip:proof('zip', 'D', 131, 'Text (210.00, 111.00 pt)', 'Boston MA 02108-0005', 'Boston MA 02108-0006'),
      match:proof('match', 'A', 0),
      offer:proof('offer', 'D', 189, 'Text (59.00, 115.00 pt)', 'Save $10 on membership.', 'Save $15 on membership.'),
      minor:proof('minor', 'B', 1, 'Pixels (100.25, 345.25 pt) to (100.25, 345.25 pt)'),
      noise:proof('noise', 'C', 6, 'Pixels (100.25, 345.25 pt) to (110.25, 345.25 pt)'),
      failed:proof('failed', 'E', 0, 'Verification', 'Complete independent evidence', 'PDF parsing failed'),
    },
  }
  const reference = {
    version:1, original:encode(source), expected:variants.match, approvedCsv, variants,
    fixturesSha256:digest(JSON.stringify(data)),
  }
  return { data, reference, startedAt:'2026-12-17T12:00:00.000Z' }
}

export function fictionalEvidence():VerifiedEvidence {
  const { data, reference, startedAt } = fictionalBundle()
  return validateEvidence(JSON.stringify(data), JSON.stringify(reference), startedAt)
}
