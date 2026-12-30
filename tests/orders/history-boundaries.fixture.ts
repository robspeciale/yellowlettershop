// Isolated child. Substitute all transports before loading any handler.
import { strict as assert } from 'node:assert'
import { createHmac, randomUUID } from 'node:crypto'
import type { NextRequest } from 'next/server'

function stub(name: string, exports: object) {
  const id = require.resolve(name)
  require.cache[id] = { id, filename: id, exports, loaded: true } as NodeModule
}

async function run() {
  const marker = 'fictional-private-record'
  const id = randomUUID()
  const key = 'fixture-only-' + randomUUID()
  let inputs = 0
  let connections = 0
  let writes = 0
  let transports = 0
  let logged = false
  let headers = new Headers()
  const output = console.log
  const detect = (...args: unknown[]) => {
    if (args.some(arg => String(arg).includes(marker) || JSON.stringify(arg)?.includes(marker))) logged = true
  }
  console.log = console.warn = console.error = detect
  globalThis.fetch = async () => { transports++; throw Error('Unexpected transport') }
  const client = () => {
    connections++
    return {
      auth: { getUser: async () => ({ data: { user: { id } } }) },
      from(table: string) {
        return {
          data: table === 'campaign_executions' ? [{ id, status: 'completed' }] : [], error: null,
          eq() { return this }, in() { return this }, order() { return this }, select() { return this },
          update() { writes++; return this }, insert() { writes++; return this },
          single: async () => ({ data: { id }, error: null }),
        }
      },
    }
  }
  stub('@/utils/supabase/client', { createClient: client })
  stub('@/lib/supabase/server', { createSupabaseServerClient: client })
  stub('@/lib/version-history/change-tracker', { recordChange: async () => { writes++ } })
  stub('next/headers', { headers: async () => headers })
  const executions = await import('@/app/api/campaigns/[campaignId]/executions/route')
  const { EnhancedCampaignService } = await import('@/lib/campaigns/enhanced-campaign-service')
  const webhook = await import('@/app/api/webhooks/route')
  const request = { async json() { inputs++; return { executionId: id } } }
  const context = { get params() { inputs++; return { campaignId: id } } }
  const routes: Response[] = []
  for (const handler of [executions.GET, executions.DELETE]) {
    const action = handler as (...args: unknown[]) => Response | Promise<Response>
    routes.push(await action(request, context))
  }
  const service = new EnhancedCampaignService()
  const campaign = {
    get name() { inputs++; return marker },
    contactCardId: id, mailingListIds: [id],
    splitConfig: { enabled: true, splitCount: 2, interval: 'days' as const, intervalCount: 1, startDate: '2027-01-05' },
    recurringConfig: { enabled: true, frequency: 'weekly' as const, interval: 1, allowDesignChanges: false },
  }
  const actions = []
  for (const act of [
    () => service.createCampaign(campaign), () => service.updateCampaign(id, campaign),
    () => service.executeCampaign(id, id), () => service.getCampaignExecutions(id),
    () => service.cancelExecution(id),
  ]) {
    actions.push(await act().then(() => 'success', error => error instanceof Error ? error.message : 'unexpected'))
  }

  process.env.WEBHOOK_SECRET = key
  const sign = (raw: string) => 'sha256=' + createHmac('sha256', key).update(raw).digest('hex')
  const post = async (type: string, raw: string, signature = sign(raw)) => {
    headers = new Headers()
    if (type) headers.set('x-yls-event-type', type)
    if (signature) headers.set('x-yls-signature', signature)
    return webhook.POST({ headers, text: async () => raw } as NextRequest)
  }
  const body = JSON.stringify({
    campaign_id: marker, new_status: 'delivered', order_id: marker, amount_captured: 25,
    mailing_list_id: marker, changes: ['record_count'], new_record_count: 10, imported_count: 10,
  })
  const replies: Response[] = []
  for (const type of ['campaign.created', 'campaign.status_changed', 'order.payment_captured',
    'mailing_list.updated', 'records.imported']) {
    replies.push(await post(type, body))
    replies.push(await post(type, JSON.stringify({ id, type, data: JSON.parse(body), timestamp: '2027-01-01T00:00:00Z' })))
  }
  const results = {
    campaign: routes.map(r => r.status), directSuccesses: actions.filter(value => value === 'success').length,
    webhook: replies.map(r => r.status), inputs, writes, connections, transports, logged,
  }
  assert.deepEqual(results, { campaign: [503, 503], directSuccesses: 0, webhook: Array(10).fill(409),
    inputs: 0, writes: 0, connections: 0, transports: 0, logged: false })
  for (const message of actions) assert.match(message, /unavailable/i)
  async function rejected(response: Response, status: number) {
    assert.equal(response.status, status)
    assert.match(response.headers.get('cache-control') ?? '', /no-store/)
    const message = await response.json()
    assert.deepEqual(Object.keys(message), ['error'])
    assert.ok(typeof message.error === 'string' && message.error.length > 0)
    assert.ok(!message.error.includes(marker))
    return message.error
  }
  for (const route of routes) await rejected(route, 503)
  const reasons = new Set<string>()
  for (const reply of replies) reasons.add(await rejected(reply, 409))
  assert.equal(reasons.size, 1)
  const type = 'order.payment_captured'
  await rejected(await webhook.GET(), 503)
  await rejected(await post('', body), 400)
  await rejected(await post(type, body, ''), 400)
  await rejected(await post(type, body, sign(body + ' ')), 401)
  await rejected(await post(type, body, 'sha256=bad'), 401)
  await rejected(await post(type, body, sign(body) + '00'), 401)
  await rejected(await post(type, marker), 400)
  await rejected(await post(marker, body), 400)
  delete process.env.WEBHOOK_SECRET
  await rejected(await post(type, body), 503)
  assert.deepEqual({ writes, connections, transports, logged }, { writes: 0, connections: 0, transports: 0, logged: false })
  output('Verified legacy history safeguards')
}

void run().catch(error => {
  process.stderr.write(error instanceof assert.AssertionError ? error.message : 'Unexpected fixture failure')
  process.exitCode = 1
})
