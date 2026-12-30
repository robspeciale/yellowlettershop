import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { createHash, randomUUID } from 'node:crypto'
import { createServerClient } from '@supabase/ssr'
import { createClient } from '@supabase/supabase-js'
import { register } from 'tsconfig-paths'
import type { OrderState } from '@/types/orders'

if (typeof describe === 'function') describe('Fictional preview browser service', () => {
  it('isolates the regular sign-in, preview, approval and restart exercise without a provider', function () {
    this.timeout(45000)
    const result = execFileSync(process.execPath, ['-r','./tests/setup/register.js','-e',
      "import('./tests/orders/preview-loopback-services.mjs').then(require('./tests/orders/preview-loopback.test.ts').exercise)",
    ], { encoding:'utf8', timeout:40000, windowsHide:true, stdio:'pipe' })
    assert.match(result, /Checked both fictional profiles/)
  })
})

export async function exercise(module: typeof import('./preview-loopback-services.mjs')) {
  global.fetch = async () => { throw Error('External transport disabled') }
  register({ baseUrl:process.cwd(), paths:{ '@/*':['./*'], 'server-only':['node_modules/next/dist/compiled/server-only/empty.js'] } })
  const { currentCheckoutDownload } = await import('@/lib/orders/checkout-review')
  const { draftPayload } = await import('@/lib/orders/wizard-state')
  const { validationInput, wizardReceipt } = await import('@/lib/orders/wizard-validation')
  const { origin, anon, inputPlaceholder, localAccounts } = module
  const local = localAccounts()
  const service = createClient(origin,'fictional-service',{
    auth:{ autoRefreshToken:false, persistSession:false }, global:{ fetch: local.service },
  })
  const [first, second] = local.accounts
  const cookies = new Map<string,string>()
  const cookie = () => Array.from(cookies, ([k,v]) => k + '=' + v).join('; ')
  const client = createServerClient(origin, anon, {
    cookies:{
      getAll:() => Array.from(cookies, ([name,value]) => ({ name,value })),
      setAll:items => { for (const {name,value} of items) if (value) cookies.set(name,value); else cookies.delete(name) },
    },
    global:{ fetch:async (target,init) => {
      const request = new Request(target,init)
      request.headers.set('origin', origin)
      return local.handle(request)
    } },
  })
  const send = (owner: string, path: string, body?: unknown) => local.handle(new Request(origin+path,{
    headers:{ cookie:cookie(), origin, 'X-YLS-Viewer':owner },
    ...(body === undefined ? {} : { method:'POST', body:JSON.stringify(body) }),
  }))
  const draft = '/api/orders/drafts/'
  const designer = '/api/design/preview', checkout = '/api/orders/proof'
  assert.equal((await local.handle(new Request('https://example.invalid/auth/v1/user'))).status,403)
  assert.equal((await local.service(new Request('https://example.invalid/storage/v1/object'))).status,403)
  assert.equal((await local.handle(new Request(origin + '/auth/v1/token', { method:'POST' }))).status,403)
  assert.equal((await send(first.owner,draft + first.draft)).status,401)

  let priorSample = ''
  for (const account of [first,second]) {
    const other = account === first ? second : first
    const { owner } = account
    const { error, data } = await client.auth.signInWithPassword({ email:account.email, password:inputPlaceholder })
    assert.equal(error,null)
    assert.equal(data.user?.id,owner)
    assert.equal((await local.current(cookie()))?.owner,owner)
    assert.equal((await localAccounts().current(cookie()))?.owner,undefined)
    assert.equal((await send(other.owner,draft + other.draft)).status,409)
    assert.equal((await send(owner,draft + other.draft)).status,404)
    if (priorSample) assert.equal((await send(owner,priorSample)).status,404)
    for (const path of ['/api/accuzip/upload','/api/payments/setup-intent','/api/payments/intent',
      '/api/payments/authorize','/api/orders/submit','/api/orders/drafts','/api/design/save']) {
      assert.equal((await send(owner,path,{})).status,404)
    }
    const post = (path:string, body?:string) => local.handle(new Request(origin+path,{
      method:'POST', headers:{ cookie:cookie(), origin, 'X-YLS-Viewer':owner }, body,
    }))
    assert.equal((await post('/api/payments/setup-intent')).status,404)
    assert.equal((await post(checkout, '{')).status,400)
    const catalog = await local.handle(new Request(origin + '/api/orders/catalog', { headers:{ cookie:cookie() } }))
    assert.deepEqual(await catalog.json(), { product:{ format:'postcard_4x6',orientation:'landscape' } })
    assert.equal((await post('/api/orders/catalog')).status,404)
    const open = await send(owner, draft + account.draft)
    assert.equal(open.headers.get('X-YLS-Viewer'),'matched')
    const { orderState, updatedAt } = await open.json()
    const state = draftPayload(orderState as OrderState)
    assert.equal(state.step,5)
    const job = wizardReceipt(state)
    assert.ok(job)
    const selection = validationInput(state)
    assert.ok(selection)
    const summary = await send(owner,'/api/accuzip/results/' + job.jobId,{ selection,view:'summary' })
    assert.equal(summary.status,200)
    assert.equal((await summary.json()).validationMode,'skipped_dev')
    const query = { kind:'order', draftId:account.draft, revision:updatedAt, jobId:job.jobId, search:'' }
    const recipients = '/api/designer/recipients'
    assert.equal((await send(owner,recipients,{ ...query,jobId:randomUUID() })).status,409)
    const { records } = await (await send(owner,recipients,query)).json()
    assert.equal(records.length,2)
    for (const search of [records[1].addressLine1, records[1].city, records[1].zipCode]) {
      const result = await (await send(owner,recipients,{ ...query,search })).json()
      assert.deepEqual(result.records.find((r:{ addressLine1:string })=>r.addressLine1===records[1].addressLine1),records[1])
    }
    const prepare = { designState:state.design?.designJson, recipient:records[1].recipient,
      draft:{draftId:account.draft,revision:updatedAt,senderId:state.contactCard?.contactCardId} }
    const { pdfUrl } = await (await send(owner,designer,prepare)).json()
    assert.ok(pdfUrl?.startsWith(designer+'?id='))
    priorSample = pdfUrl
    const blank = await send(owner,designer,{ ...prepare, recipient:undefined })
    assert.equal(blank.status,200)
    assert.notEqual((await blank.json()).pdfUrl,pdfUrl)
    const file = await send(owner,pdfUrl)
    assert.equal(file.headers.get('Content-Type'),'application/pdf')
    assert.equal(Buffer.from(await file.arrayBuffer()).subarray(0,5).toString(),'%PDF-')
    assert.equal((await send(owner,designer,{ ...prepare,recipient:records[1] })).status,409)
    const proof = () => send(owner,checkout,{ orderState:{ ...state, orderId:account.draft } })
    const old = await (await proof()).json()
    const current = await (await proof()).json()
    assert.notEqual(old.proofId,current.proofId)
    const latest = account.last
    assert.ok(latest && latest.id === current.proofId)
    const bytes = latest.bytes
    const canRead = (viewer = owner, id = latest.id) => currentCheckoutDownload(service,viewer,id,bytes)
    assert.equal(await canRead(),true)
    assert.equal(await canRead(other.owner),false)
    assert.equal(await canRead(owner,old.proofId),false)
    const storage = service.storage.from('design-previews')
    const path = owner + '/proofs/' + latest.id + '.pdf'
    assert.equal((await storage.info(path)).data?.name,path)
    const result = (await storage.download(path)).data
    assert.ok(result)
    const pdfHash = createHash('sha256').update(Buffer.from(await result.arrayBuffer())).digest('hex')
    const decision = { orderId:account.draft, previewId:latest.id, quoteRevision:current.pricing.quoteRevision,
      totalPrice:3.30, pdfHash, pages:[1,2], designLocked:true, termsAccepted:true }
    const approve = (patch = {}) => send(owner,checkout + '/approve',{ ...decision,...patch })
    for (const invalid of [{pages:[1]},{termsAccepted:false},{previewId:old.proofId},{totalPrice:2},{pdfHash:'x'}]) {
      assert.equal((await approve(invalid)).status,409)
    }
    const receipt = await (await approve()).json()
    assert.ok(receipt.approvalId)
    assert.deepEqual(await (await approve()).json(),receipt)
    latest.expired = true
    assert.equal(await canRead(),false)
    assert.equal((await approve()).status,409)
    account.updatedAt = new Date(0).toISOString()
    assert.equal((await send(owner,pdfUrl)).status,404)
    account.updatedAt = updatedAt
    const snapshot = cookie()
    assert.equal((await client.auth.signOut()).error,null)
    assert.equal(await local.current(snapshot),undefined)
    assert.equal((await send(owner,pdfUrl)).status,401)
  }
  console.log('Checked both fictional profiles')
}
