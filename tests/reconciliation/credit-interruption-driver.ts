import { strict as assert } from 'node:assert'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { ReviewConflict } from '@/lib/reconciliation/journal'
import { CreditReviewRequired, staffPath } from './credit-register'
import { secondReviewer, stopAfterSpend } from './credit-recovery'
import { reviewer, read } from './credit-resolution'
import { exerciseSupplierCredit, reviewCreditHold } from './supplier-credit-review'
import original from './credit-evidence.json'
import recheck from './credit-recheck.json'

const stage = process.argv[2]
const id = process.env.ROLLOVER_CASE
assert(process.env.NODE_ENV==='test' && process.env.ROLLOVER_FIXTURE==='synthetic-only')
assert(id && /^yls-rollover-[a-f0-9]{24}$/.test(id) && process.argv.length===3)
const root = join(tmpdir(),id)
const review = reviewCreditHold(root)
const staff = staffPath(root)

function rehearse() {
  if (stage==='--worker') {
    const approval = review.issue(reviewer,original)
    review.confirm(reviewer,original,approval,()=>process.exit(stopAfterSpend))
    throw Error('Expected the interruption checkpoint')
  }
  if (stage==='interrupt') return review.interrupt()
  if (stage==='recover') {
    const response = review.recheck(recheck)
    const approval = review.issueAgain(secondReviewer,response)
    return review.recover(secondReviewer,response,approval)
  }
  if (stage==='same-reviewer') {
    const response = review.recheck(recheck)
    assert.throws(()=>review.issueAgain(reviewer,response),ReviewConflict)
  } else if (stage==='stale-evidence') {
    assert.throws(()=>review.recheck(original),ReviewConflict)
  } else if (stage==='reuse-first') {
    const first = read(staff,'issued')
    assert.throws(()=>review.confirm(reviewer,original,first),ReviewConflict)
  } else if (stage==='reuse-second') {
    const {evidence,approval} = read(staff+'.second','issued') as Record<string,unknown>
    assert.throws(()=>review.recover(secondReviewer,evidence,approval),ReviewConflict)
    assert.equal(exerciseSupplierCredit(root,'credit').recorded,false)
  } else throw Error('Unknown operation')
  if (stage==='stale-evidence' || stage==='same-reviewer') {
    assert.throws(()=>exerciseSupplierCredit(root,'credit'),CreditReviewRequired)
  }
  return 'blocked'
}

process.stdout.write(JSON.stringify({stage,outcome:rehearse()})+'\n')
