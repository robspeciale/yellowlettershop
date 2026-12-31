import assert from 'node:assert/strict'
import type { CampaignExecution, SplitCampaignConfig } from '../../../lib/campaigns/enhanced-campaign-service'
import { campaignFixture, campaignOperation as op, campaignQuery as query, CAMPAIGN_NOW } from '../../helpers/enhanced-campaign-fakes'

function execution(count = 0): CampaignExecution {
  return { id: 'execution', campaignId: 'campaign', executionNumber: 1, status: 'scheduled',
    scheduledDate: CAMPAIGN_NOW, recordCount: count }
}

describe('enhanced campaign operations split', () => {
  for (const [interval, dates] of [
    ['days', ['2026-08-20T12:00:00.000Z', '2026-08-22T12:00:00.000Z', '2026-08-24T12:00:00.000Z']],
    ['weeks', ['2026-08-20T12:00:00.000Z', '2026-09-03T12:00:00.000Z', '2026-09-17T12:00:00.000Z']],
    ['months', ['2026-06-20T12:00:00.000Z', '2026-08-20T12:00:00.000Z', '2026-10-20T12:00:00.000Z']],
  ] as const) {
    it(`keeps ${interval} dates and the last split remainder`, async () => {
      const fixture = campaignFixture()
      const calls: unknown[][] = []
      fixture.operations.createCampaignExecution = async (...args) => { calls.push(args); return execution() }
      await fixture.operations.createSplitExecutions('campaign', {
        enabled: true, splitCount: 3, interval, intervalCount: 2, startDate: dates[0],
      }, 5)
      assert.deepEqual(calls, dates.map((date, index) => ['campaign', index + 1, date, index === 2 ? 1 : 2]))
      fixture.assertComplete()
    })
  }

  it('honors explicit split sizes and stops when execution creation fails', async () => {
    const fixture = campaignFixture()
    const counts: number[] = []
    fixture.operations.createCampaignExecution = async (_id, number, _date, count) => {
      counts.push(count!)
      if (number === 2) throw new Error('fake execution insert failed')
      return execution()
    }
    const config: SplitCampaignConfig = {
      enabled: true, splitCount: 3, splitSize: 3, interval: 'days', intervalCount: 1, startDate: CAMPAIGN_NOW,
    }
    await assert.rejects(fixture.operations.createSplitExecutions('campaign', config, 8), /fake execution insert failed/)
    assert.deepEqual(counts, [3, 3])
    fixture.assertComplete()
  })

  for (const selected of [undefined, ['record-1']]) {
    it(`keeps ownership filters when loading ${selected ? 'selected records' : 'whole lists'}`, async () => {
      const fixture = campaignFixture([query('mailing_list_records', [
        op('select', '*'), op('in', selected ? 'id' : 'mailing_list_id', selected ?? ['list-1']),
        op('eq', 'user_id', 'fake-user'),
      ], [{ id: 'record-1' }])])
      assert.deepEqual(await fixture.operations.getRecordsForCampaign(['list-1'], selected), [{ id: 'record-1' }])
      fixture.assertComplete()
    })
  }

  it('checks dependency ownership and rejects missing dependency campaigns', async () => {
    const fixture = campaignFixture([query('campaigns', [
      op('select', 'id'), op('eq', 'id', 'dependency'), op('eq', 'user_id', 'fake-user'), op('single'),
    ], null)])
    await assert.rejects(fixture.operations.validateDependencies([
      { dependsOnCampaignId: 'dependency', dependencyType: 'completion' },
    ]), /Dependency campaign dependency not found/)
    fixture.assertComplete()
  })

  it('keeps execution insert fields and propagates insert errors', async () => {
    const error = { message: 'fake insert failed' }
    const fixture = campaignFixture([query('campaign_executions', [
      op('insert', { id: 'generated-1', campaign_id: 'campaign', user_id: 'fake-user', execution_number: 2,
        status: 'scheduled', scheduled_date: CAMPAIGN_NOW, record_count: 4,
        created_at: CAMPAIGN_NOW, updated_at: CAMPAIGN_NOW }), op('select'), op('single'),
    ], null, error)])
    await assert.rejects(fixture.operations.createCampaignExecution('campaign', 2, CAMPAIGN_NOW, 4),
      (failure: unknown) => (failure as { message: string }).message === error.message)
    fixture.assertComplete()
  })

  it('rejects missing auth before database queries', async () => {
    const fixture = campaignFixture([], null)
    await assert.rejects(fixture.operations.getRecordsForCampaign(['list']), /User not authenticated/)
    await assert.rejects(fixture.service.getCampaignExecutions('campaign'), /User not authenticated/)
    await assert.rejects(fixture.service.executeCampaign('campaign'), /User not authenticated/)
    fixture.assertComplete()
  })
})
