import { estimateValidationCents,simulatePilotValidation,type PilotValidationEvent } from '@/lib/orders/pilot-validation'
import { scenarioTitles,type Scenario,type ShadowState } from './shadow-contract'

const sizes = {small:198,threshold:199,revised:200,normal:250,large:999,maximum:1000,extra:250,reuse:1,lost:250,loss:4}
const reference = (scenario:Scenario) => 'pilot-'+scenario

// No user-provided list, outcome, price or draft ID may control these examples.
function example(scenario:Scenario):PilotValidationEvent {
  const id=reference(scenario)
  if (scenario==='receipt') return {type:'resolve',id,checkId:reference('lost'),costCents:400}
  const submitted=sizes[scenario]
  return {type:'check',id,draftId:scenario==='revised'?reference('threshold'):id,
    revision:scenario==='revised'?2:1,submitted,genuine:true,
    eligibleReuse:scenario==='reuse',costCents:scenario==='reuse'?0:estimateValidationCents(submitted),
    outcome:scenario==='lost'?'uncertain':'completed',
    mailed:scenario==='lost'?0:scenario==='loss'?1:submitted,
  }
}

export function simulateBatch(state:ShadowState,scenario:Scenario) {
  const events=[...state.validation??[],example(scenario)]
  const result=simulatePilotValidation(events).results.at(-1)!
  // A blocked exercise is logged, but cannot consume an ID or suppress a later valid attempt.
  if (result.status!=='blocked' && result.status!=='replay') state.validation=events
  return {...result,id:scenarioTitles[scenario]}
}

export function budgetView(state:ShadowState) {
  return simulatePilotValidation(state.validation??[])
}
