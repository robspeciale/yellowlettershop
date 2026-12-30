import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ReviewConflict } from '@/lib/reconciliation/journal'
import { reviewer } from './credit-resolution'
import { staffPath } from './credit-register'
import { exerciseSupplierCredit, reviewCreditHold } from './supplier-credit-review'
import evidence from './credit-evidence.json'

const stage = process.argv[2]
const id = process.env.ROLLOVER_CASE
assert(process.env.NODE_ENV==='test' && process.env.ROLLOVER_FIXTURE==='synthetic-only')
assert(id && /^yls-rollover-[a-f0-9]{24}$/.test(id))
assert(process.argv.length===3 && ['incomplete','unauthorized','resolve','reuse'].includes(stage))
const root = join(tmpdir(),id)
const review = reviewCreditHold(root)
const supplied = stage==='incomplete' ? {...evidence,postingCount:undefined} : evidence
const session = stage==='unauthorized' ? Symbol('staff-demo') : reviewer

function rehearse() {
  // Reuse the actual consumed approval across process boundaries.
  const approval = stage==='reuse' ? JSON.parse(readFileSync(join(staffPath(root),'issued'),'utf8')) :
    stage==='resolve' ? review.issue(session,supplied) : undefined
  if (approval) {
    if (stage==='resolve') return review.confirm(session,supplied,approval)
    assert.throws(()=>review.confirm(session,supplied,approval),ReviewConflict)
    assert.equal(exerciseSupplierCredit(root,'credit').recorded,false)
  } else {
    assert.throws(()=>review.issue(session,supplied),ReviewConflict)
    assert.throws(()=>exerciseSupplierCredit(root,'credit'),
      (error:unknown)=>error instanceof Error && 'code' in error && error.code==='SUPPLIER_CREDIT_REVIEW_REQUIRED')
  }
  return 'blocked'
}

process.stdout.write(JSON.stringify({stage,outcome:rehearse()})+'\n')
