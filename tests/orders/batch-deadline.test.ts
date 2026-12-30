import { strict as assert } from 'node:assert'
import { describe, it } from 'mocha'
import { economyReminder, fictionalBatchCalendar, projectBatchDeadline } from '@/lib/orders/batch-deadline'

const input = {
  service: 'guaranteed' as const,
  proofApprovedAt: '2026-12-24T14:00:00Z',
  captureConfirmedAt: '2026-12-24T15:00:00Z',
  now: '2026-12-24T16:00:00Z',
  calendar: fictionalBatchCalendar,
}
const economy = {...input,service:'economy' as const}

function projectionAt(now:string) {
  return projectBatchDeadline({ ...input, now })
}

describe('Fictional batch processing deadlines', () => {
  it('counts readiness as day one before cutoff and counts backward over a holiday and weekend', () => {
    const result = projectBatchDeadline(input)
    assert.equal(result.mailBy, '2026-12-29')
    assert.equal(result.latestReleaseAt, '2026-12-28T19:00:00.000Z')
    assert.equal(result.timeZone, 'America/New_York')
    assert.equal(result.status, 'approaching')
    assert.equal(result.mayWait, true)
    assert.match(result.alert ?? '', /Rob/)
    assert.equal(result.simulation, true)
    assert(!('release' in result))
  })

  it('uses successful capture for the start and rolls forward at the exact local intake cutoff', () => {
    const base = {...input, proofApprovedAt:'2026-12-23T14:00:00Z', now:'2026-12-24T21:00:00Z'}
    for (const [time, date] of [
      ['19:59:59.999Z','2026-12-29'], ['20:00:00Z','2026-12-30'], ['20:00:00.001Z','2026-12-30'],
    ]) {
      const projection = projectBatchDeadline({...base,captureConfirmedAt:'2026-12-24T'+time})
      assert.equal(projection.mailBy,date)
    }
    const weekend = projectBatchDeadline({...base,captureConfirmedAt:'2026-12-26T17:00:00Z',now:'2026-12-26T18:00:00Z'})
    assert.equal(weekend.mailBy,'2026-12-30')
    assert.equal(weekend.status,'waiting')
    assert.equal(weekend.alert,null)
  })

  it('stops waiting at the prior cutoff, includes the exact release instant and alerts immediately after a miss', () => {
    for (const [now,status] of [
      ['2026-12-24T19:00:00Z','approaching'],
      ['2026-12-27T14:00:00Z','approaching'],
      ['2026-12-28T05:00:00Z','due'],
      ['2026-12-28T18:30:00Z','due'],
      ['2026-12-28T19:00:00Z','due'],
      ['2026-12-28T19:00:00.001Z','missed'],
      ['2026-12-30T18:01:00Z','missed'],
    ]) {
      const result = projectionAt(now)
      assert.equal(result.status,status)
      assert.equal(result.mayWait,false)
      assert.match(result.alert ?? '',/Rob/)
    }
  })

  it('supports same-day action and flags infeasible lead time instead of moving the promise', () => {
    for (const [days,status] of [[0,'waiting'],[2,'due'],[3,'review']] as const) {
      const result = projectBatchDeadline({...input,calendar:{...input.calendar,leadBusinessDays:days}})
      assert.equal(result.status,status)
      assert.equal(result.mailBy,'2026-12-29')
      assert.equal(result.mayWait,status==='waiting')
      if (days===2) assert.equal(result.latestReleaseAt,'2026-12-24T19:00:00.000Z')
      if (days===3) assert.match(result.alert ?? '',/Rob/)
    }
  })

  it('projects across the year boundary and changes UTC offset across daylight saving weekends', () => {
    for (const [date,mailBy,latest] of [
      ['2026-12-31','2027-01-05','2027-01-04T19:00:00.000Z'],
      ['2027-03-12','2027-03-16','2027-03-15T18:00:00.000Z'],
      ['2027-11-05','2027-11-09','2027-11-08T19:00:00.000Z'],
    ]) {
      const time = date+'T15:00:00Z'
      const result = projectBatchDeadline({...input, proofApprovedAt:time,captureConfirmedAt:time,now:time})
      assert.equal(result.mailBy,mailBy)
      assert.equal(result.latestReleaseAt,latest)
    }
  })

  it('applies the supplied printer calendar instead of the host time zone', () => {
    const result = projectBatchDeadline({
      ...input, calendar: { ...input.calendar, timeZone:'America/Los_Angeles',
        holidays:[...input.calendar.holidays,'2026-12-28'], releaseCutoff:'11:30' },
    })
    assert.equal(result.mailBy,'2026-12-30')
    assert.equal(result.latestReleaseAt,'2026-12-29T19:30:00.000Z')
  })

  it('changes Economy phases at local midnight across weekends and holidays without a mailing deadline', () => {
    for (const [now,phase] of [
      ['2026-12-24T15:00:00Z','matching'],
      ['2026-12-30T04:59:59.999Z','matching'],
      ['2026-12-30T05:00:00Z','notice'],
      ['2026-12-31T20:00:00Z','notice'],
      ['2027-01-04T04:59:59.999Z','notice'],
      ['2027-01-04T05:00:00Z','staff'],
      ['2027-01-05T04:59:59.999Z','staff'],
      ['2027-01-05T05:00:00Z','decision'],
      ['2027-04-05T12:00:00Z','decision'],
    ] as const) {
      const result=projectBatchDeadline({...economy,now})
      const review=phase==='staff'
      assert.equal(result.economyPhase,phase)
      assert.equal(result.notifyAt,'2026-12-30T05:00:00.000Z')
      assert.equal(result.reviewOn,'2027-01-04')
      assert.equal(result.reviewAt,'2027-01-04T05:00:00.000Z')
      assert.equal(result.decisionOn,'2027-01-05')
      assert.equal(result.decisionAt,'2027-01-05T05:00:00.000Z')
      assert.equal(result.status,review?'review':'unscheduled')
      assert.equal(result.mailBy,null)
      assert.equal(result.latestReleaseAt,null)
      assert.equal(result.mayWait,true)
      if (review) assert.match(result.alert ?? '',/Rob.*unmatched Economy/)
      else assert.equal(result.alert,null)
      assert(!('fee' in result || 'release' in result))
    }
  })

  it('counts the next business day at cutoff and ends notices on any valid match', () => {
    const late={...economy,captureConfirmedAt:'2026-12-24T20:00:00Z',now:'2027-01-06T04:59:59.999Z'}
    const unmatched=projectBatchDeadline(late)
    assert.equal(unmatched.notifyAt,'2026-12-31T05:00:00.000Z')
    assert.equal(unmatched.reviewOn,'2027-01-05')
    assert.equal(unmatched.decisionOn,'2027-01-06')
    assert.equal(unmatched.status,'review')
    const matched=projectBatchDeadline({...late,matched:true})
    assert.equal(matched.economyPhase,null)
    assert.equal(matched.reviewOn,null)
    assert.equal(matched.reviewAt,null)
    assert.equal(matched.decisionAt,null)
    assert.equal(matched.alert,null)
    assert.equal(matched.mailBy,null)
    for (const now of ['2027-01-06T05:00:00Z','2027-01-07T05:00:00Z','2028-03-04T05:00:00Z']) {
      assert.deepEqual(projectBatchDeadline({...late,matched:true,now}),matched)
      const invalid=projectBatchDeadline({...late,matched:true,now,holdExpiresAt:late.captureConfirmedAt})
      assert.equal(invalid.status,'review')
      assert.equal(invalid.mayWait,false)
    }
    for (const request of [input,{...economy,captureConfirmedAt:null}]) {
      const result=projectBatchDeadline(request)
      assert.equal(result.reviewAt,null)
      assert.equal(result.decisionAt,null)
      assert.equal(result.notifyAt,null)
      assert.equal(result.economyPhase,null)
    }
  })

  it('uses the configured check-in, resolves coincident milestones and rejects invalid durations', () => {
    for (const [economyDays,phase,decisionOn] of [
      [1,'decision','2026-12-24'],[2,'staff','2026-12-28'],[3,'notice','2026-12-29'],
      [4,'notice','2026-12-30'],[5,'matching','2026-12-31'],[10,'matching','2027-01-08'],
      [30,'matching','2027-02-05'],
    ] as const) {
      const result=projectBatchDeadline({...economy,economyDays})
      assert.equal(result.economyPhase,phase)
      assert.equal(result.decisionOn,decisionOn)
      assert.equal(result.mayWait,true)
      if (economyDays<=4) assert.equal(result.notifyAt,'2026-12-24T15:00:00.000Z')
      if (economyDays<=2) assert.equal(result.reviewAt,result.notifyAt)
      if (economyDays===1) assert.equal(result.decisionAt,result.notifyAt)
    }
    for (const economyDays of [-1,0,1.5,31,NaN]) {
      const result=projectBatchDeadline({...economy,economyDays})
      assert.equal(result.status,'review')
      assert.equal(result.decisionAt,null)
      assert.equal(result.mayWait,false)
    }
  })

  it('uses the printer time zone even when the clock changes during the wait', () => {
    for (const [date,decision] of [
      ['2027-03-12','2027-03-22T04:00:00.000Z'],
      ['2027-11-05','2027-11-15T05:00:00.000Z'],
    ]) {
      const time=date+'T15:00:00Z'
      const result=projectBatchDeadline({...economy,proofApprovedAt:time,captureConfirmedAt:time,now:decision})
      assert.equal(result.decisionAt,decision)
      assert.equal(result.economyPhase,'decision')
    }
  })

  it('keeps the original check-in despite silence and rejects attempts to reset the wait', () => {
    const waitStartedAt='2027-01-05T10:00:00Z'
    const waiting={...economy,now:waitStartedAt,holdExpiresAt:'2026-12-24T19:00:00Z'}
    const result=projectBatchDeadline(waiting)
    assert.equal(result.economyPhase,'decision')
    assert.equal(result.mayWait,true)
    assert.equal(result.decisionOn,'2027-01-05')
    assert.equal(result.notifyAt,'2026-12-30T05:00:00.000Z')
    assert.deepEqual(projectBatchDeadline({...waiting,now:'2029-04-03T08:00:00Z'}),result)
    for (const request of [
      {...economy,waitStartedAt:'2026-12-24T14:59:59Z'},{...economy,waitStartedAt},
      {...input,waitStartedAt:input.now},{...waiting,waitStartedAt},
    ]) {
      const blocked=projectBatchDeadline(request)
      assert.equal(blocked.status,'review')
      assert.equal(blocked.mayWait,false)
      assert.equal(blocked.mailBy,null)
      assert.equal(blocked.decisionAt,null)
    }
  })

  it('anchors weekly reminders to the original local check-in and skips missed weeks', () => {
    const zone='America/New_York'
    const at='2027-01-05T05:00:00.000Z'
    const next='2027-01-12T05:00:00.000Z'
    const first={week:0,dueAt:at,nextAt:next}
    assert.equal(economyReminder(at,'2027-01-05T04:59:59.999Z',zone),null)
    assert.deepEqual(economyReminder(at,at,zone),first)
    assert.deepEqual(economyReminder(at,'2027-01-12T04:59:59.999Z',zone),first)
    assert.deepEqual(economyReminder(at,next,zone),{week:1,dueAt:next,nextAt:'2027-01-19T05:00:00.000Z'})
    const latest={week:4,dueAt:'2027-02-02T05:00:00.000Z',nextAt:'2027-02-09T05:00:00.000Z'}
    assert.deepEqual(economyReminder(at,'2027-02-02T05:01:00Z',zone),latest)
    assert.deepEqual(economyReminder(at,'2027-02-07T19:00:00Z',zone),latest)
  })

  it('keeps the local time, seconds and milliseconds across short and long daylight saving weeks', () => {
    const zone='America/New_York'
    for (const [at,next] of [
      ['2027-03-12T15:01:02.345Z','2027-03-19T14:01:02.345Z'],
      ['2027-11-05T14:01:02.345Z','2027-11-12T15:01:02.345Z'],
      ['2026-12-18T15:01:02.345Z','2026-12-25T15:01:02.345Z'],
    ]) {
      const before=new Date(Date.parse(next)-1).toISOString()
      assert.deepEqual(economyReminder(at,before,zone),{week:0,dueAt:at,nextAt:next})
      assert.equal(economyReminder(at,next,zone)?.week,1)
      assert.equal(economyReminder(at,next,zone)?.dueAt,next)
    }
  })

  it('declines invalid dates, unknown zones and nonexistent or repeated local reminders', () => {
    const at='2027-01-05T05:00:00Z'
    const zone='America/New_York'
    assert.equal(economyReminder(at,at,'No/Zone'),null)
    assert.equal(economyReminder(at,'2027-02-29T05:00:00Z',zone),null)
    assert.equal(economyReminder('invalid',at,zone),null)
    for (const start of ['2027-03-07T07:30:00Z','2027-10-31T05:30:00Z']) {
      assert.equal(economyReminder(start,start,zone),null)
    }
  })

  it('enforces the four-hour proof cutoff and capture expiry while retaining a timely completed capture', () => {
    for (const service of ['economy','guaranteed'] as const) {
      const hold={...input,service,holdExpiresAt:'2026-12-24T18:00:00Z',now:'2026-12-28T12:00:00Z'}
      const valid={...hold,proofApprovedAt:'2026-12-24T13:59:59.999Z',captureConfirmedAt:'2026-12-24T17:59:59.999Z'}
      const plan=projectBatchDeadline(valid)
      assert.equal(plan.status,service==='economy'?'unscheduled':'due')
      for (const request of [
        hold,{...hold,proofApprovedAt:'2026-12-24T14:00:00.001Z'},
        {...valid,captureConfirmedAt:hold.holdExpiresAt},{...valid,captureConfirmedAt:null},
        {...valid,proofApprovedAt:null,captureConfirmedAt:null,now:hold.proofApprovedAt},
      ]) {
        const blocked=projectBatchDeadline(request)
        assert.equal(blocked.status,'review')
        assert.equal(blocked.mayWait,false)
        assert.equal(blocked.mailBy,null)
        assert.equal(blocked.economyPhase,null)
        assert.match(blocked.alert ?? '',/payment hold/)
      }
      const pending=projectBatchDeadline({...valid,captureConfirmedAt:null,now:valid.captureConfirmedAt})
      assert.equal(pending.status,'unready')
    }
  })

  it('requires proof approval then successful capture and rejects invalid, premature or reversed events', () => {
    for (const service of ['guaranteed','economy'] as const) {
      const pending = projectBatchDeadline({...input,service,captureConfirmedAt:null})
      assert.equal(pending.status,'unready')
      assert.equal(pending.mailBy,null)
      assert.equal(pending.mayWait,false)
      for (const change of [
        {proofApprovedAt:null},{now:'2026-12-24T14:01:00Z'},
        {captureConfirmedAt:'2026-12-24T13:00:00Z'},
        {now:'2027-02-29T11:00:00Z'},{now:'2027-02-21T11:00:00'},
      ]) {
        const result = projectBatchDeadline({...input,service,...change})
        assert.equal(result.status,'review')
        assert.equal(result.mailBy,null)
        assert.equal(result.mayWait,false)
      }
    }
  })

  it('holds on invalid calendar details rather than silently using a default', () => {
    for (const change of [
      {timeZone:'No/Zone'},{holidays:['2026-02-30']},{leadBusinessDays:-1},
      {leadBusinessDays:1.5},{releaseCutoff:'24:01'},{intakeCutoff:'unspecified'},
    ]) {
      const result=projectBatchDeadline({...input,calendar:{...input.calendar,...change}})
      assert.equal(result.status,'review')
      assert.equal(result.latestReleaseAt,null)
      assert.equal(result.mayWait,false)
      assert.match(result.alert ?? '',/Rob/)
    }
  })
})
