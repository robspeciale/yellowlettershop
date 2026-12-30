import { strict as assert } from 'node:assert'
import { describe, it } from 'mocha'
import { defaultBatchPolicy, type BatchSelection } from '@/lib/orders/batch-policy'
import { demoBatchOrder } from '@/lib/orders/batch-planner'
import { fictionalBatchCalendar } from '@/lib/orders/batch-deadline'
import {
  applyEconomyAction, economyReview, initialEconomy,
  type EconomyAction, type EconomyInput, type EconomyState,
} from '@/lib/orders/economy-choices'

const selection:BatchSelection = {
  format:'letter',stock:'Canary on ivory A6',finishing:'Quarter fold',method:'indicia',
  tracking:'none',mailClass:'first_class',quantity:199,service:'economy',
}
const order = demoBatchOrder('SIM-ECONOMY',selection)
const input:EconomyInput = {
  order,policy:defaultBatchPolicy,calendar:fictionalBatchCalendar,
  proofApprovedAt:'2026-12-24T14:00:00Z',captureConfirmedAt:'2026-12-24T15:00:00Z',
  holdExpiresAt:'2026-12-29T15:00:00Z',now:'2027-01-05T16:00:00Z',matched:false,
  revenueCents:19313,individualCostCents:17310,
}
const customer = {tenant:order.tenant,customer:order.customer,verified:true}
const admin = {id:'SIM-STAFF',role:'admin',verified:true}
const at = (now:string) => ({...input,now:now+'T16:00:00Z'})
const day4 = at('2026-12-30')

function keyFor(scenario:EconomyInput,state=initialEconomy) {
  const {decisionKey} = economyReview(scenario,state)
  assert.ok(decisionKey)
  return decisionKey
}

function choose(type:'cancel'|'continue'|'priority',scenario=input,state=initialEconomy) {
  return applyEconomyAction(scenario,state,{type,key:keyFor(scenario,state),actor:customer})
}

function confirmation(state:EconomyState,scenario=input):Extract<EconomyAction,{type:'confirm'}> {
  return {type:'confirm',key:keyFor(scenario,state),receipt:'SIM-FEE-1',amountCents:scenario.policy.feeCents,
    expiresAt:'2027-01-06T17:30:00Z'}
}

function record(scenario:EconomyInput,state=initialEconomy) {
  const key = economyReview(scenario,state).noticeKey
  assert.ok(key)
  const action = {type:'record' as const,key}
  const recorded = applyEconomyAction(scenario,state,action)
  assert.equal(recorded.history.length,state.history.length+1)
  assert.equal(applyEconomyAction(scenario,recorded,action),recorded)
  assert.equal(economyReview(scenario,recorded).noticeKey,null)
  return recorded
}

describe('Fictional Economy decisions',()=>{
  it('records one day 4–5 preview, alerts Rob on day 6 and keeps matching during silence',()=>{
    for (const date of ['2026-12-24','2026-12-28','2026-12-29']) {
      const result = economyReview(at(date),initialEconomy)
      assert.equal(result.status,'waiting')
      assert.equal(result.notification,null)
      assert.equal(result.alert,null)
    }
    const notice = economyReview(day4,initialEconomy)
    assert.match(notice.notification??'',/compatible batch.*2027-01-05/)
    assert.equal(notice.notification,economyReview(at('2026-12-31'),initialEconomy).notification)
    assert.equal(notice.alert,null)
    const early = record(day4)
    assert.equal(economyReview(at('2026-12-31'),early).noticeKey,null)
    const day6 = at('2027-01-04')
    const staff = economyReview(day6,early)
    assert.match(staff.alert??'',/Rob/)
    assert.equal(staff.notification,null)
    assert.equal(staff.status,'waiting')
    assert.ok(staff.deadline.mayWait)
    const alerted = record(day6,early)
    const checked = record(input,alerted)
    assert.deepEqual(checked.history.map(event=>event.kind),['early','staff','check-in'])
    for (const now of [input.now,'2027-01-25T16:00:00Z','2032-01-25T16:00:00Z']) {
      const decision = economyReview({...input,now},checked)
      assert.equal(decision.deadline.mayWait,true)
      assert.equal(decision.status,'decision')
      assert.ok(decision.decisionKey)
      assert.match(decision.notification??'',/indefinitely.*don’t reply/)
      assert.match(decision.notification??'',/Continue waiting.*\$50\.00.*Priority.*cancel.*full refund.*\$193\.13/)
      assert.doesNotMatch(decision.notification??'',/SIM-|Rob|17310|20\.03/)
      assert.equal(decision.alert,null)
      assert.equal(decision.feeCents,0)
      assert.equal(decision.refundCents,0)
      assert.equal(decision.liveRelease,false)
    }
  })

  it('records only the current weekly reminder after a jump and rejects stale callbacks',()=>{
    const checked = record(input)
    const checkIn = economyReview(input,checked)
    assert.match(checkIn.notification??'',/^Economy check-in/)
    assert.equal(checkIn.nextReminderAt,'2027-01-12T05:00:00.000Z')
    const before = {...input,now:'2027-01-12T04:59:59.999Z'}
    assert.equal(economyReview(before,checked).noticeKey,null)
    const due = {...input,now:'2027-01-12T05:00:00Z'}
    const key = economyReview(due,checked).noticeKey
    assert.ok(key)
    const first = record(due,checked)
    const tomorrow = economyReview(at('2027-01-13'),first)
    assert.equal(tomorrow.noticeKey,null)
    assert.match(tomorrow.notification??'',/^Weekly Economy reminder/)
    assert.equal(tomorrow.notification,first.history[1].text)
    assert.equal(tomorrow.nextReminderAt,'2027-01-19T05:00:00.000Z')
    assert.notEqual(tomorrow.priority?.mailBy,economyReview(due,first).priority?.mailBy)
    const jump = at('2027-02-02')
    assert.equal(applyEconomyAction(jump,first,{type:'record',key}),first)
    const latest = record(jump,first)
    assert.deepEqual(latest.history.map(event=>event.dueAt),[
      '2027-01-05T05:00:00.000Z','2027-01-12T05:00:00.000Z','2027-02-02T05:00:00.000Z',
    ])
    assert.equal(economyReview(jump,latest).nextReminderAt,'2027-02-09T05:00:00.000Z')
    assert.equal(applyEconomyAction(due,latest,{type:'record',key}),latest)
    assert.equal(economyReview(due,latest).status,'held')
    const jumpFromStart = record(jump)
    assert.deepEqual(jumpFromStart.history.map(event=>event.kind),['weekly'])
  })

  it('lets a verified match close waiting at any stage and rejects all later stale actions',()=>{
    for (const scenario of [day4,at('2027-01-04'),input,at('2027-01-12'),at('2028-01-15')]) {
      const matched = {...scenario,matched:true}
      const waiting = economyReview(scenario,initialEconomy)
      const result = economyReview(matched,initialEconomy)
      assert.equal(result.status,'matched')
      assert.equal(result.notification,null)
      assert.equal(result.canWaive,false)
      assert.equal(result.decisionKey,null)
      assert.ok(result.matchKey)
      const match = {type:'match' as const,key:result.matchKey}
      const closed = applyEconomyAction(matched,initialEconomy,match)
      assert.equal(closed.matchedAt,scenario.now)
      assert.equal(applyEconomyAction(matched,closed,match),closed)
      assert.equal(economyReview(at('2029-01-05'),closed).status,'matched')
      assert.equal(economyReview(at('2029-01-05'),closed).nextReminderAt,null)
      assert.ok(waiting.noticeKey)
      assert.equal(applyEconomyAction(scenario,closed,{type:'record',key:waiting.noticeKey}),closed)
      for (const type of ['priority','continue','cancel'] as const) {
        const action = {type,key:keyFor(scenario),actor:customer}
        assert.equal(applyEconomyAction(matched,initialEconomy,action),initialEconomy)
        assert.equal(applyEconomyAction(scenario,closed,action),closed)
      }
      assert.equal(applyEconomyAction(scenario,closed,{type:'waive',key:keyFor(scenario),actor:admin}),closed)
    }
    for (const type of ['priority','continue','cancel'] as const) {
      assert.equal(choose(type,day4),initialEconomy)
    }
  })

  it('records continued waiting once without resetting the clock or removing later options',()=>{
    const checked = record(input)
    const state = choose('continue',input,checked)
    const waiting = economyReview(input,state)
    assert.equal(waiting.status,'decision')
    assert.equal(waiting.deadline.decisionOn,'2027-01-05')
    assert.equal(waiting.nextReminderAt,'2027-01-12T05:00:00.000Z')
    assert.equal(waiting.continuedAt,input.now)
    assert.equal(waiting.feeCents,0)
    assert.equal(waiting.noticeKey,null)
    assert.equal(economyReview({...input,matched:true},state).status,'matched')
    const later = at('2027-01-14')
    const reminded = record(later,state)
    assert.equal(economyReview(later,reminded).status,'decision')
    const repeated = {type:'continue' as const,key:keyFor(input),actor:customer}
    assert.equal(applyEconomyAction(input,state,repeated),state)
    assert.equal(applyEconomyAction(later,reminded,repeated),reminded)
    assert.equal(choose('continue',later,reminded),reminded)
    assert.equal(choose('cancel',later,reminded).cancellation?.refundCents,input.revenueCents)
    assert.equal(choose('priority',later,reminded).consent?.feeCents,input.policy.feeCents)
  })

  it('uses configured timing and the exact fee with the matching order quote',()=>{
    const policy = {...defaultBatchPolicy,feeCents:3221,economyDays:1}
    const scenario = {...input,policy,order:demoBatchOrder(order.id,selection,policy),now:'2026-12-24T16:00:00Z'}
    const status = economyReview(scenario,initialEconomy)
    assert.equal(status.status,'decision')
    assert.match(status.notification??'',/\$32\.21/)
    const next = economyReview(scenario,choose('continue',scenario))
    assert.equal(next.status,'decision')
    assert.equal(next.deadline.decisionOn,'2026-12-24')
    assert.equal(next.nextReminderAt,'2026-12-31T15:00:00.000Z')
    assert.equal(economyReview({...input,policy},initialEconomy).status,'held')
  })

  it('serializes competing choices and rejects stale callbacks once a result is recorded',()=>{
    const state = record(input)
    const key = keyFor(input,state)
    const matched = {...input,matched:true}
    const matchKey = economyReview(matched,state).matchKey
    assert.ok(matchKey)
    const actions:EconomyAction[] = [
      {type:'cancel',key,actor:customer},{type:'priority',key,actor:customer},
      {type:'waive',key,actor:admin},{type:'continue',key,actor:customer},
    ]
    const nextWeek = at('2027-01-12')
    const staleReminder = economyReview(nextWeek,state).noticeKey
    assert.ok(staleReminder)
    for (const first of actions) {
      const result = applyEconomyAction(input,state,first)
      assert.notEqual(result,state)
      for (const second of actions) assert.equal(applyEconomyAction(input,result,second),result)
      if (first.type==='continue') continue
      assert.equal(applyEconomyAction(matched,result,{type:'match',key:matchKey}),result)
      assert.equal(applyEconomyAction(nextWeek,result,{type:'record',key:staleReminder}),result)
      const later = economyReview(nextWeek,result)
      assert.equal(later.noticeKey,null)
      assert.equal(later.notification,null)
      assert.equal(later.nextReminderAt,null)
      assert.equal(later.liveRelease,false)
      assert.equal(result.history.length,1)
      assert.deepEqual(later.history,result.history)
    }
  })

  it('binds reminder history and match callbacks to one current, paid order',()=>{
    const state = record(input)
    const later = at('2027-01-12')
    const key = economyReview(later,state).noticeKey
    const matchKey = economyReview({...later,matched:true},state).matchKey
    assert.ok(key && matchKey)
    for (const change of [{id:'SIM-B'},{tenant:'SIM-X'},{customer:'SIM-FOREIGN'},
      {revision:2,approvedRevision:2},{proofApproved:false},{captureConfirmed:false}]) {
      const foreign = {...later,order:{...order,...change}}
      const preview = economyReview(foreign,state)
      assert.equal(preview.status,'held')
      assert.equal(preview.notification,null)
      assert.deepEqual(preview.history,[])
      assert.equal(applyEconomyAction(foreign,initialEconomy,{type:'record',key}),initialEconomy)
      assert.equal(applyEconomyAction({...foreign,matched:true},initialEconomy,
        {type:'match',key:matchKey}),initialEconomy)
    }
    const expired = {...later,captureConfirmedAt:input.holdExpiresAt}
    assert.equal(economyReview(expired,initialEconomy).noticeKey,null)
    assert.equal(economyReview({...expired,matched:true},initialEconomy).matchKey,null)
    assert.equal(economyReview(later,state).status,'decision')
  })

  it('refunds the entire original amount once and blocks later charges or changes',()=>{
    const state = choose('cancel')
    const result = economyReview(input,state)
    assert.equal(result.status,'cancelled')
    assert.equal(result.refundCents,input.revenueCents)
    assert.equal(result.feeCents,0)
    assert.equal(result.decisionKey,null)
    for (const type of ['cancel','priority','continue'] as const) {
      assert.equal(applyEconomyAction(input,state,{type,key:keyFor(input),actor:customer}),state)
    }
    assert.equal(economyReview(at('2027-02-10'),state).refundCents,19313)
  })

  it('displays a feasible Priority date, separates consent from payment and counts one fee',()=>{
    const offer = economyReview(input,initialEconomy)
    assert.equal(offer.priority?.mailBy,'2027-01-07')
    assert.match(offer.notification??'',/Review a new mailing date/)
    const state = choose('priority')
    assert.equal(state.consent?.feeCents,5000)
    const pending = economyReview(input,state)
    assert.equal(pending.status,'payment')
    assert.notEqual(pending.decisionKey,offer.decisionKey)
    assert.equal(pending.feeCents,0)
    assert.equal(pending.canWaive,false)
    const confirm = confirmation(state)
    const later = {...input,now:'2027-01-05T17:00:00Z'}
    const paid = applyEconomyAction(later,state,confirm)
    assert.equal(paid.payment?.at,later.now)
    assert.equal(applyEconomyAction(later,paid,confirm),paid)
    const result = economyReview(later,paid)
    assert.equal(result.status,'priority')
    assert.equal(result.feeCents,5000)
    assert.equal(result.priority?.latestReleaseAt,'2027-01-06T19:00:00.000Z')
    assert.equal(result.refundCents,0)
    assert.equal(result.liveRelease,false)
    const late = at('2027-01-07')
    const missed = economyReview(late,paid)
    assert.equal(missed.feeCents,5000)
    assert.equal(missed.priority?.status,'missed')
    assert.match(missed.alert??'',/Rob/)
    assert.equal(applyEconomyAction(late,paid,{...confirm,receipt:''}),paid)
    assert.equal(applyEconomyAction(late,paid,confirm),paid)
    assert.equal(paid.payment?.receipt,'SIM-FEE-1')
    const changed = economyReview({...late,order:{...order,proofApproved:false}},paid)
    assert.equal(changed.status,'held')
    assert.equal(changed.feeCents,5000)
    assert.equal(changed.decisionKey,null)
    assert.equal(economyReview({...late,order:{...order,tenant:'SIM-OTHER'}},paid).feeCents,0)
  })

  it('pauses an uncertain result for reconciliation instead of attempting another charge',()=>{
    const state = choose('priority',input,record(input))
    const confirm = confirmation(state)
    for (const change of [{receipt:''},{receipt:'not-fictional'},{expiresAt:'bad'},
      {expiresAt:input.now},{expiresAt:'2027-01-04T16:00:00Z'},
      {amountCents:4999},{amountCents:5001},{amountCents:0}]) {
      const uncertain = applyEconomyAction(input,state,{...confirm,...change})
      const preview = economyReview(input,uncertain)
      assert.equal(preview.status,'held')
      assert.match(preview.alert??'',/Do not attempt another charge/)
      assert.equal(preview.decisionKey,null)
      assert.equal(preview.feeCents,0)
      assert.deepEqual(preview.history,state.history)
      assert.equal(preview.noticeKey,null)
      assert.equal(uncertain.payment,null)
      assert.equal(applyEconomyAction(input,uncertain,confirm),uncertain)
    }
  })

  it('refuses duplicate consent, old keys, shifted dates and infeasible schedules',()=>{
    const state = choose('priority')
    const confirm = confirmation(state)
    assert.equal(applyEconomyAction(input,initialEconomy,confirm),initialEconomy)
    assert.equal(choose('priority',input,state),state)
    assert.equal(applyEconomyAction(input,state,{...confirm,key:keyFor(input)}),state)
    const changed = {...input,now:'2027-01-05T20:00:00Z'}
    assert.equal(economyReview(changed,state).status,'held')
    assert.equal(applyEconomyAction(changed,state,confirm),state)
    assert.equal(applyEconomyAction(changed,initialEconomy,{
      type:'priority',key:keyFor(input),actor:customer,
    }),initialEconomy)
    const full = {...input,calendar:{...input.calendar,leadBusinessDays:3}}
    assert.equal(economyReview(full,initialEconomy).priority,null)
    assert.equal(choose('priority',full),initialEconomy)
    assert.ok(choose('cancel',full).cancellation)
  })

  it('blocks stale proofs, missed original payment deadlines, existing approvals and ineligible orders',()=>{
    const invalid:EconomyInput[] = [
      {...input,holdExpiresAt:'2026-12-24T18:00:00Z'},
      {...input,holdExpiresAt:''},
      {...input,captureConfirmedAt:input.holdExpiresAt},
      {...input,proofApprovedAt:null},{...input,captureConfirmedAt:null},
      {...input,captureConfirmedAt:'2026-12-24T13:59:59Z'},
      {...input,order:demoBatchOrder(order.id,{...selection,method:'forever'})},
      {...input,order:demoBatchOrder(order.id,{...selection,quantity:250})},
      {...input,order:demoBatchOrder(order.id,{...selection,service:'guaranteed'})},
      ...[{stage:'printing' as const},{approvedRevision:2},{captureConfirmed:false},{proofApproved:false},
        {portalApproved:true},{mappingVerified:false},{writtenApproved:true},{quoteSignature:'stale'}]
        .map(change=>({...input,order:{...order,...change}})),
    ]
    const consent = choose('priority')
    for (const scenario of invalid) {
      const result = economyReview(scenario,initialEconomy)
      assert.equal(result.status,'held')
      assert.equal(result.canWaive,false)
      assert.equal(result.decisionKey,null)
      assert.equal(applyEconomyAction(scenario,consent,confirmation(consent)),consent)
    }
    // An already confirmed capture stays valid after the original hold expires.
    assert.equal(economyReview({...input,holdExpiresAt:'2026-12-24T18:00:01Z'},initialEconomy).status,'decision')
  })

  it('binds actions and results to the verified customer, tenant, order and revision',()=>{
    for (const actor of [{...customer,verified:false},{...customer,tenant:'SIM-X'},{...customer,customer:'SIM-Y'}]) {
      assert.equal(applyEconomyAction(input,initialEconomy,{type:'cancel',actor,key:keyFor(input)}),initialEconomy)
    }
    const consent = choose('priority')
    const cancelled = choose('cancel')
    const extended = choose('continue')
    assert.equal(economyReview(input,{...initialEconomy,cancellation:cancelled.cancellation}).status,'held')
    for (const change of [{id:'SIM-ALSO'},{tenant:'SIM-X'},{customer:'SIM-Y'},
      {product:'SIM-OTHER'},{revision:2,approvedRevision:2}]) {
      const scenario = {...input,order:{...order,...change}}
      assert.equal(applyEconomyAction(scenario,initialEconomy,{type:'cancel',key:keyFor(input),actor:customer}),initialEconomy)
      assert.equal(economyReview(scenario,cancelled).refundCents,0)
      assert.equal(economyReview(scenario,consent).decisionKey,null)
      assert.equal(economyReview(scenario,extended).deadline.decisionOn,'2027-01-05')
      assert.equal(applyEconomyAction(scenario,consent,confirmation(consent)),consent)
    }
  })

  it('requires positive individual profit and a verified administrator for the recorded exception',()=>{
    const key = keyFor(day4)
    const waive = {type:'waive' as const,key,actor:admin}
    for (const change of [{verified:false},{id:''},{role:'owner'},{role:'member'}]) {
      assert.equal(applyEconomyAction(day4,initialEconomy,{...waive,actor:{...admin,...change}}),initialEconomy)
    }
    for (const individualCostCents of [null,-1,0.5,19313,20000,NaN]) {
      const scenario = {...day4,individualCostCents}
      assert.equal(economyReview(scenario,initialEconomy).canWaive,false)
      assert.equal(applyEconomyAction(scenario,initialEconomy,waive),initialEconomy)
    }
    assert.equal(applyEconomyAction({...day4,individualCostCents:18000},initialEconomy,waive),initialEconomy)
    for (const role of ['admin','super_admin']) {
      const result = applyEconomyAction(day4,initialEconomy,{...waive,actor:{...admin,role}})
      const preview = economyReview(input,result)
      assert.equal(preview.status,'waived')
      assert.equal(preview.feeCents,0)
      assert.equal(preview.liveRelease,false)
      assert.match(preview.alert??'',/individual processing.*Written proof.*portal approval/)
      assert.deepEqual(preview.waiver,{by:admin.id,at:day4.now,profitCents:2003,feeCents:5000})
      assert.equal(applyEconomyAction(day4,result,waive),result)
      assert.equal(economyReview({...input,individualCostCents:21000},result).status,'held')
    }
  })
})
