// The local supervisor must observe this exact worker exit after a durable spend.
import { strict as assert } from 'node:assert'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { reviewRedstoneHold } from './redstone-credit'
import { redstoneReviewer } from './redstone-credit-resolution'
import { stoppedAfterApproval } from './redstone-credit-recovery'

const id=process.env.REDSTONE_CASE
assert(process.env.NODE_ENV==='test' && process.env.REDSTONE_FIXTURE==='synthetic-only')
assert(id && /^yls-redstone-[a-f0-9]{24}$/.test(id) && process.argv.length===2)
const review=reviewRedstoneHold(join(tmpdir(),id))
const evidence=review.evidence(redstoneReviewer)
const approval=review.issue(redstoneReviewer,evidence)
review.confirm(redstoneReviewer,evidence,approval,()=>process.exit(stoppedAfterApproval))
throw Error('The simulated interruption did not occur.')
