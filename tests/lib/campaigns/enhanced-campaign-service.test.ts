import assert from 'node:assert/strict'
import { campaignFixture, campaignOperation as op, campaignQuery as query, CAMPAIGN_NOW } from '../../helpers/enhanced-campaign-fakes'

describe('enhanced campaign public service compatibility', () => {
  it('creates campaign records and records the creation event', async () => {
    const request = { name: 'Fake campaign', contactCardId: 'card', mailingListIds: ['list-1'] }
    const campaign = { id: 'generated-2', name: request.name, record_count: 0 }
    const fixture = campaignFixture([
      query('campaigns', [op('insert', {
        id: 'generated-2', user_id: 'fake-user', name: request.name, description: undefined,
        contact_card_id: 'card', design_id: undefined, status: 'draft', split_config: undefined,
        recurring_config: undefined, dependencies: undefined, scheduled_date: undefined, notes: undefined,
        created_at: CAMPAIGN_NOW, updated_at: CAMPAIGN_NOW,
      }), op('select'), op('single')], campaign),
      query('mailing_list_records', [op('select', '*'), op('in', 'mailing_list_id', ['list-1']),
        op('eq', 'user_id', 'fake-user')], [{ id: 'record-1' }]),
      query('campaign_records', [op('insert', [{ id: 'generated-3', campaign_id: campaign.id,
        mailing_list_record_id: 'record-1', user_id: 'fake-user', status: 'pending',
        created_at: CAMPAIGN_NOW, updated_at: CAMPAIGN_NOW }])], null),
      query('campaigns', [op('update', { record_count: 1, updated_at: CAMPAIGN_NOW }), op('eq', 'id', campaign.id)], null),
    ])
    const result = await fixture.service.createCampaign(request)
    assert.ok('record_count' in result)
    assert.equal(result.record_count, 1)
    assert.deepEqual(structuredClone(fixture.events), [['campaign', campaign.id, 'create', {
      batchId: 'generated-1', newValue: campaign, description: 'Created campaign "Fake campaign"',
    }]])
    fixture.assertComplete()
  })

  it('keeps update ownership filters and changed-field history', async () => {
    const fixture = campaignFixture([
      query('campaigns', [op('select', '*'), op('eq', 'id', 'campaign'), op('eq', 'user_id', 'fake-user'), op('single')],
        { id: 'campaign', name: 'Original' }),
      query('campaigns', [op('update', { name: 'Updated', updated_at: CAMPAIGN_NOW }), op('eq', 'id', 'campaign'),
        op('eq', 'user_id', 'fake-user'), op('select'), op('single')], { id: 'campaign', name: 'Updated' }),
    ])
    const result = await fixture.service.updateCampaign('campaign', { name: 'Updated' })
    assert.equal(result.name, 'Updated')
    assert.deepEqual(structuredClone(fixture.events), [['campaign', 'campaign', 'update', {
      fieldName: 'name', oldValue: 'Original', newValue: 'Updated', description: 'Updated campaign name',
    }]])
    fixture.assertComplete()
  })

  it('preserves owned execution history order and scheduled-only cancellation', async () => {
    const fixture = campaignFixture([
      query('campaign_executions', [op('select', '*'), op('eq', 'campaign_id', 'campaign'),
        op('eq', 'user_id', 'fake-user'), op('order', 'execution_number', { ascending: true })], []),
      query('campaign_executions', [op('update', { status: 'cancelled', updated_at: CAMPAIGN_NOW }),
        op('eq', 'id', 'execution'), op('eq', 'user_id', 'fake-user'), op('eq', 'status', 'scheduled')], null),
    ])
    assert.deepEqual(await fixture.service.getCampaignExecutions('campaign'), [])
    await fixture.service.cancelExecution('execution')
    assert.equal(fixture.events.length, 1)
    assert.equal((fixture.events[0][3] as { newValue: string }).newValue, 'cancelled')
    fixture.assertComplete()
  })

  it('keeps execution, recipient status, completion, and audit calls connected', async () => {
    const fixture = campaignFixture([
      query('campaigns', [op('select', '*'), op('eq', 'id', 'campaign'), op('eq', 'user_id', 'fake-user'), op('single')],
        { id: 'campaign' }),
      query('campaigns', [op('select', 'dependencies'), op('eq', 'id', 'campaign'), op('single')], { dependencies: [] }),
      query('campaign_executions', [op('select', '*'), op('eq', 'id', 'execution'), op('single')], {
        id: 'execution', campaignId: 'campaign', executionNumber: 2, status: 'scheduled',
        scheduledDate: CAMPAIGN_NOW, recordCount: 1,
      }),
      query('campaign_executions', [op('update', {
        status: 'processing', executed_date: CAMPAIGN_NOW, updated_at: CAMPAIGN_NOW,
      }), op('eq', 'id', 'execution')], null),
      query('campaign_records', [op('select', '\n        *,\n        mailing_list_records (*)\n      '),
        op('eq', 'campaign_id', 'campaign'), op('eq', 'status', 'pending'), op('limit', 1)], [{ id: 'record-1' }]),
      query('campaign_records', [op('update', {
        status: 'sent', sent_date: CAMPAIGN_NOW, updated_at: CAMPAIGN_NOW,
      }), op('in', 'id', ['record-1'])], null),
      query('campaign_executions', [op('update', { status: 'completed', updated_at: CAMPAIGN_NOW }), op('eq', 'id', 'execution')], null),
      query('campaign_executions', [op('select', 'status'), op('eq', 'campaign_id', 'campaign')], [{ status: 'completed' }]),
      query('campaigns', [op('update', { status: 'completed', updated_at: CAMPAIGN_NOW }), op('eq', 'id', 'campaign')], null),
    ])
    await fixture.service.executeCampaign('campaign', 'execution')
    assert.deepEqual(structuredClone(fixture.events), [['campaign_execution', 'execution', 'update', {
      fieldName: 'status', newValue: 'completed', description: 'Completed campaign execution 2',
    }]])
    fixture.assertComplete()
  })
})
