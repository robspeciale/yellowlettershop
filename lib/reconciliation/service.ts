import { auditSchema, commandSchema, holdReasons, queueSchema, type ReviewAudit, type ReviewCommand,
  type ReviewItem, type ReviewQueue } from './contract'
import { jobs, prepare, statement } from './fixtures'
import { estimateValidationCents } from '@/lib/orders/pilot-validation'
import { fingerprint, journal, ReviewConflict, reviewRoot } from './journal'

export { ReviewConflict } from './journal'
const rates = jobs.map(job=>job[3]===null?null:estimateValidationCents(job[3]))
const source = fingerprint(JSON.stringify(['review-v1',jobs,rates,statement]))
const explanations:Record<ReviewItem['issue'],string> = {
  variance:'The receipt matches. Review the documented adjustment before accepting the statement cost.',
  exact:'The job, owner, receipt, address count and amount agree. Only the processing cost can be recorded.',
  missing:'Wait for the original receipt. A missing response does not prove that processing failed.',
  duplicate:'Two lines use this receipt. Keep both on hold until the supplier identifies the correct entry.',
  scope:'The statement owner or job details differ. Do not assign this cost to another account.',
  incomplete:'A statement cannot establish that all address results arrived. Keep this case on hold.',
  orphan:'No reservation matches this statement line. Do not create a job to explain a charge.',
}

function identify(job:ReturnType<typeof prepare>, lines:typeof statement):ReviewItem['issue'] {
  if (!job.book) return 'orphan'
  const [line] = lines
  if (!line || !job.receipt) return 'missing'
  if (lines.length!==1 || statement.filter(item=>item.receipt===line.receipt).length!==1 ||
      jobs.filter(row=>row[4]===job.receipt).length!==1) return 'duplicate'
  if (line.receipt!==job.receipt || line.owner!==job.owner || line.rows!==job.rows || line.job!==job.id) return 'scope'
  if (job.state==='partial') return 'incomplete'
  return job.expected===line.cents ? 'exact' : 'variance'
}

const initial:ReviewAudit = {actor:'staff-sample',at:'2026-12-17T17:12:00.000Z',
  command:{caseId:'YLS-1041',version:1,lineId:'SL-401',action:'match',reason:'receipt_verified'}}

function replay(records:ReviewAudit[]):ReviewItem[] {
  if (new Set(statement.map(line=>line.id)).size!==statement.length ||
      new Set(jobs.map(job=>job[0])).size!==jobs.length) throw Error('Duplicate source identifiers')
  const cases = jobs.map(prepare)
  const items:ReviewItem[] = cases.map(job=>{
    const lines = statement.filter(line=>line.job===job.id || line.receipt===job.receipt)
    const issue = identify(job,lines)
    return {id:job.id,title:job.title,owner:job.owner,rows:job.rows,expected:job.expected,receipt:job.receipt,
      version:1,stage:job.stage,incident:job.incident,issue,explanation:explanations[issue],status:'open',
      lineIds:lines.map(line=>line.id),occurredAt:job.occurredAt,audit:[],recorded:null,retained:job.expected}
  })
  const consumed = new Set<string>()
  for (const event of [initial,...records]) {
    const {caseId,version,action,lineId,reason} = event.command
    const i = items.findIndex(row=>row.id===caseId)
    const row = items[i]
    if (!row || version!==row.version || row.status==='resolved') throw new ReviewConflict()
    if (action==='flag') {
      if (lineId!==null || row.status==='held' || reason!==holdReasons[row.issue]) {
        throw new ReviewConflict()
      }
      row.status = 'held'
    } else {
      const line = statement.find(entry=>entry.id===lineId)
      const allowed = (row.issue==='exact' && action==='match' && reason==='receipt_verified') ||
        (row.issue==='variance' && action==='accept' && reason==='variance_verified')
      const apply = cases[i].resolve
      if (!allowed || !apply || !line || row.lineIds.length!==1 || row.lineIds[0]!==line.id ||
          consumed.has(line.receipt)) throw new ReviewConflict()
      row.retained = apply(line.cents)
      row.recorded = line.cents
      row.status = 'resolved'
      consumed.add(line.receipt)
    }
    row.version++
    row.audit.push(event)
  }
  return items
}

/** One durable audit entry is the decision. Replay derives the cost from the immutable source every time. */
export function review(actor:string,command?:ReviewCommand,root=reviewRoot()):ReviewQueue {
  if (process.env.NODE_ENV!=='development' && process.env.NODE_ENV!=='test') throw Error('Local review only')
  const reviewer = queueSchema.shape.actor.parse(actor)
  const {records,append} = journal(root,source)
  const record = command===undefined ? undefined : auditSchema.parse({
    actor:reviewer,at:new Date().toISOString(),command:commandSchema.parse(command),
  })
  const rows = replay(record ? [...records,record] : records)
  const result = queueSchema.parse({actor:reviewer,statement:'AZ-2026-12',period:'December 2026',rows,lines:statement})
  if (record) append(record)
  return result
}
