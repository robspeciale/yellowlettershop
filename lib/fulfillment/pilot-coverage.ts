import { currentTarget, type Action, type ShadowState, type ShadowTarget } from './shadow-contract'

export function canManageIncident(action:Action) {
  return action.type==='hold' || action.type==='acknowledge' || action.type==='note' || action.type==='escalate'
}

export type BackupView = {
  version:number
  evidence:string
  cases:(ShadowTarget & {
    label:string; jobId:string; payment:string; status:string; incidentAt:string
    acknowledgedAt?:string; escalatedAt?:string; held:boolean
    history:{at:string; summary:string}[]
  })[]
}

// The incident desk must not receive the general admin payload, artwork, drafts,
// reviewer notes or the private account that owns the backup assignment.
export function backupView(state:ShadowState):BackupView {
  return {version:state.version,evidence:state.evidence,cases:state.cases.flatMap(item=>{
    if (!item.incidentAt) return []
    const status=item.eligibility==='unmatched'?'Order link unverified':
      item.eligibility==='payment'?'Check the original payment':
      item.status==='failed'?'Comparison failed':'Receipt needs verification'
    return [{...currentTarget(item),label:item.label,jobId:item.jobId,status,
      payment:item.eligibility==='verified'?'Simulated capture confirmed':'Capture unconfirmed',
      incidentAt:item.incidentAt,acknowledgedAt:item.acknowledgedAt,escalatedAt:item.escalatedAt,held:!!item.hold,
      history:state.events.filter(entry=>entry.job===item.id).map(({at,summary})=>({at,summary})),
    }]
  })}
}
