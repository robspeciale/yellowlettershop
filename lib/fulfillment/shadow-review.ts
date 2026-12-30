import { createHash } from 'node:crypto'
import { pixelSeverity, type ProofComparison } from './proof-comparison'
import { canManageIncident } from './pilot-coverage'
import { simulateBatch } from './shadow-validation'
import { currentTarget, reviewBlock, type Case, type Command, type Evidence, type Reviewer, type Revision,
  type Rules, type ShadowState, type Variant } from './shadow-contract'

export class ShadowConflict extends Error {}
export class ShadowDenied extends Error {}
export const digest = (input:string|Uint8Array) => createHash('sha256').update(input).digest('hex')
const initialRules:Rules = { maxSpecks:4,maxChannelDelta:1,recommendMinor:true,adminEditing:true,
  showReminders:true,previewEmail:false }

function requireState(ok: unknown): asserts ok {
  if (!ok) throw new ShadowConflict('Check the current proof, hold and review history.')
}

function applyRules(input:ProofComparison,rules:Rules):ProofComparison {
  const result=structuredClone(input)
  // Only measured, noncritical outside-bleed noise can change class.
  if (result.grade==='B'||result.grade==='C') {
    const metrics=result.pixelEvidence
    requireState(metrics && metrics.total>0 && !metrics.critical && result.issues.length &&
      result.issues.every(issue=>issue.severity===result.grade && issue.location.startsWith('Pixels ')))
    const severity=pixelSeverity(metrics,rules)
    result.grade=severity
    result.issues=result.issues.map(issue=>({ ...issue,severity }))
  }
  result.ruleVersion='4x6-1-'+rules.maxSpecks+'-'+rules.maxChannelDelta
  return result
}

function draftFor(item:Case,number:number,report:ProofComparison) {
  if (report.grade!=='C' && report.grade!=='D') return ''
  return [
    'Hello Marquis,', '',
    'Please hold job '+item.jobId+' for corrections to proof revision '+number+'.',
    ...report.issues.map((issue,i)=>(i+1)+'. Page '+issue.page+', '+issue.location+' (grade '+issue.severity+'). '+
      'Expected '+issue.expected+'. Found '+issue.actual+'.'),
    '', 'Please provide a revised proof. This request does not authorize printing or mailing.',
  ].join('\n')
}

function issueChanges(comparison:ProofComparison,old?:ProofComparison) {
  if (old) requireState(old.originalSha256===comparison.originalSha256 && old.listRevision===comparison.listRevision)
  const corrections=(value?:ProofComparison)=>value?.issues.filter(issue=>['C','D'].includes(issue.severity)) ?? []
  const before=corrections(old), after=corrections(comparison)
  const remaining=before.filter(a=>after.some(b=>a.location===b.location && a.page===b.page && a.expected===b.expected)).length
  return {remaining,resolved:comparison.grade==='E'?0:before.length-remaining,introduced:Math.max(0,after.length-remaining)}
}

function recordRevision(item:Case, variant:Variant, evidence:Evidence, state:ShadowState, at:string) {
  const report=evidence.variants[variant].comparison
  const comparison=applyRules(report,state.rules)
  const old=item.revisions.at(-1)?.comparison
  const draft=draftFor(item,item.revisions.length+1,comparison)
  item.revisions.push({ variant,comparison,originalGrade:report.grade,draft,draftHash:digest(draft),
    receivedAt:at,rulesVersion:state.rulesVersion,...issueChanges(comparison,old) })
  item.status=comparison.grade==='E'?'failed':draft?'correction':'ready'
  if (item.status==='failed') item.incidentAt=at
}

// One private, fictional operations queue. These states never represent actual customer orders.
export function startShadow(input:Evidence, evidence:string, startedAt:string):ShadowState {
  const state:ShadowState={rules:{...initialRules},paused:false,cases:[],events:[],evidence,version:0,rulesVersion:1}
  const time=(minutes:number)=>new Date(Date.parse(startedAt)+minutes*60000).toISOString()
  function add(number:number,label:string,variant?:Variant,eligibility:Case['eligibility']='verified') {
    const item:Case={id:'YLS-'+number,jobId:'DEMO-'+number,label,revisions:[],eligibility,status:'waiting',dueAt:time(180)}
    state.cases.push(item)
    if (variant) recordRevision(item,variant,input,state,time(-10))
    return item
  }
  add(1048,'Address check','zip')
  add(1047,'Offer review','offer')
  const corrected=add(1046,'Revised offer','offer')
  recordRevision(corrected,'match',input,state,time(-4))
  add(1045,'Minor variation','minor')
  add(1044,'Background marks','noise')
  add(1043,'Unreadable file','failed')
  add(1042,'Proof outstanding').dueAt=time(-45)
  add(1041,'Ready to compare').status='comparing'
  const uncertain=add(1040,'Receipt missing','zip')
  uncertain.status='uncertain'
  uncertain.incidentAt=time(-9)
  add(1039,'Payment check','match','payment').incidentAt=time(-35)
  add(1038,'Canceled order','match','cancelled')
  add(1037,'Unknown revision',undefined,'unmatched').incidentAt=time(-16)
  return state
}

function recheckOpen(item:Case, input:Evidence,state:ShadowState) {
  const last=item.revisions.at(-1)
  if (!last || !['correction','ready','edited'].includes(item.status)) return
  const checked=applyRules(input.variants[last.variant].comparison,state.rules)
  if (checked.grade!==last.comparison.grade) {
    // A draft written by a reviewer must never be discarded by a rule change.
    if (item.status==='edited') throw new ShadowConflict('Resolve the edited correction before changing its grade.')
    last.draft=draftFor(item,item.revisions.length,checked)
    last.draftHash=digest(last.draft)
    item.status=last.draft?'correction':'ready'
    Object.assign(last,issueChanges(checked,item.revisions.at(-2)?.comparison))
  }
  last.comparison=checked
  last.rulesVersion=state.rulesVersion
}

function canEdit(reviewer:Reviewer,state:ShadowState) {
  return reviewer.role==='super_admin' || (reviewer.role==='admin' && state.rules.adminEditing)
}

function requireLead(reviewer:Reviewer) {
  if (reviewer.role!=='super_admin') throw new ShadowDenied()
}

export function updateShadow(previous:ShadowState,input:Evidence,command:Command,reviewer:Reviewer,at:string):ShadowState {
  const {action}=command
  requireState(command.evidence===previous.evidence && command.version===previous.version)
  const backup=reviewer.role==='backup'
  if (backup && !canManageIncident(action)) throw new ShadowDenied()
  const state=structuredClone(previous)
  const version=++state.version
  const log=(summary:string,details?:string,item?:Case)=>{
    state.events.push({version,at,actor:reviewer.actor,summary,details,job:item?.id,revision:item?.revisions.length,
      rulesVersion:state.rulesVersion})
    return state
  }
  if (action.type==='simulateValidation') {
    requireLead(reviewer)
    const result=simulateBatch(state,action.scenario)
    return log(result.reason,'Fictional check · '+result.id+' · '+result.status)
  }
  if (action.type==='pause') {
    requireState(!state.paused)
    state.paused=true
    return log('Shadow recommendations paused',action.reason)
  }
  if (action.type==='resume') {
    requireLead(reviewer)
    requireState(state.paused)
    state.paused=false
    return log('Shadow recommendations resumed',action.reason)
  }
  if (action.type==='rules') {
    requireLead(reviewer)
    state.rules={...action.rules}
    state.rulesVersion++
    const changes:string[]=[]
    for (const item of state.cases) {
      const prior=item.revisions.at(-1)?.comparison.grade
      recheckOpen(item,input,state)
      const next=item.revisions.at(-1)?.comparison.grade
      if (prior!==next) changes.push(item.id+' revision '+item.revisions.length+' · '+prior+' → '+next)
    }
    return log('Review rules updated',[action.reason,JSON.stringify(state.rules),...changes].join('\n'))
  }
  if (!backup && !canEdit(reviewer,state)) throw new ShadowDenied()
  const item=state.cases.find(row=>row.id===action.job)
  requireState(item && item.revisions.length===action.revision && currentTarget(item).proof===action.proof)
  const last=item.revisions.at(-1)
  if (backup && !item.incidentAt) throw new ShadowDenied()
  if (action.type==='escalate') {
    requireState(item.incidentAt && !item.escalatedAt)
    item.escalatedAt=at
    return log('Escalation recorded. No message sent.',action.reason,item)
  }
  if (action.type==='note') {
    requireState(item.incidentAt)
    return log('Incident note added',action.reason,item)
  }
  if (action.type==='acknowledge') {
    requireState(item.incidentAt && !item.acknowledgedAt)
    item.acknowledgedAt=at
    return log('Incident acknowledged. Production remains blocked.',action.reason,item)
  }
  if (action.type==='hold') {
    requireState(!item.hold)
    item.hold=action.reason
    return log('Review placed on hold',action.reason,item)
  }
  if (action.type==='clearHold') {
    requireLead(reviewer)
    requireState(item.hold && !item.newApproval)
    delete item.hold
    return log('Review hold cleared',action.reason,item)
  }
  requireState(!item.hold && !item.newApproval && item.eligibility==='verified')
  if (action.type==='reconcile') {
    requireLead(reviewer)
    requireState(item.status==='uncertain')
    item.status='revised'
    delete item.incidentAt
    return log('Fictional receipt matched to the original correction',action.reason,item)
  }
  if (action.type==='receive' || action.type==='compare') {
    requireState(action.type==='receive'?['waiting','revised'].includes(item.status):item.status==='comparing')
    // Scripted incoming revisions are server-selected. A repeat ZIP error is followed
    // by a corrected address with a new price error, then a clean revised proof.
    const next:Variant=item.id==='YLS-1048' && item.revisions.length===1?'zip':
      item.id==='YLS-1048' && item.revisions.length===2?'offer':item.id==='YLS-1041'?'noise':'match'
    recordRevision(item,next,input,state,at)
    return log('Fictional comparison completed','Compared to the original approval and the frozen list.',item)
  }
  requireState(last)
  if (action.type==='review') {
    requireLead(reviewer)
    requireState(!reviewBlock(item,state) && last.rulesVersion===state.rulesVersion)
    item.status='reviewed'
    return log(last.comparison.grade==='B'?'Minor difference accepted in shadow review':'Acceptable in shadow review',
      action.reason,item)
  }
  requireState(['correction','edited'].includes(item.status) && ['C','D'].includes(last.comparison.grade))
  if (action.type==='edit') {
    last.draft=action.draft
    last.draftHash=digest(last.draft)
    item.status='edited'
    if (action.changesContent) {
      item.hold='Customer-approved content changed'
      item.newApproval=true
    }
    return log(action.changesContent?'New customer approval required':'Correction draft saved',last.draft,item)
  }
  requireLead(reviewer)
  requireState(!state.paused && action.draftHash===last.draftHash && last.draftHash===digest(last.draft))
  item.status='revised'
  return log('Correction reviewed locally. Nothing sent.',action.reason+'\n'+last.draft,item)
}

export function imagesFor(input:Evidence) {
  return {original:input.original,expected:input.expected,
    ...Object.fromEntries(Object.entries(input.variants).map(([key,value])=>[key,value.pages]))} as
    Record<Revision['variant']|'original'|'expected',string[]>
}
