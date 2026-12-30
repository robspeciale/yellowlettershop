// Isolated UI doubles. Intentionally distinct from server approval tests.
// All drafts, PDFs, workflow results and acknowledgments die with the process.
import { randomUUID, createHash } from 'node:crypto'
import { isDeepStrictEqual as same } from 'node:util'
import { PDFDocument, rgb } from 'pdf-lib'
import { browserCards, currentPreview, previewDraft, previewReceipt, senderRecord } from './preview-records.mjs'

const digest = value => createHash('sha256').update(value).digest('hex')
const hold = () => Response.json({ error:'Reopen your current draft.' }, { status:409 })
const missing = () => Response.json({ error:'Draft unavailable.' }, { status:404 })
const methods = '/api/payments/methods'
const proof = '/api/orders/proof'
const designer = '/api/design/preview'

export function fictionalDraft(label) {
  if (!['ALPHA','BRAVO'].includes(label)) throw Error('Unknown test profile')
  const account = { label, email:label.toLowerCase()+'@example.invalid',
    owner:randomUUID(), draft:randomUUID(), updatedAt:'', files:new Map(),
    last:/** @type {{id:string, bytes:Buffer, expired?:boolean}|null} */ (null) }
  const text = (side) => ({
    id: side, type: 'text', content: label + ' DESIGNER ' + side, x: 25, y: 90, width: 493, height: 60,
    fontFamily: 'arial', fontSize: 26, fontWeight: 'bold', color: '#153C50', zIndex: 1,
  })
  const art = {
    templateId: 'blank', templateName: label + ' Fictional card', formatId: 'postcard_4x6',
    orientation: 'landscape', updatedAt: new Date().toISOString(),
    pages: { front: [text('FRONT')], back: [text('BACK')] },
  }
  const first = label, last = 'Example', street = '100 Test St', city = 'Boston', state = 'MA', zip = '02108'
  const cardId = randomUUID()
  account.state = {
    step: 5, totalSteps: 6, isDraft: true, entryPoint: 'quick_order', validationErrors: {},
    design: { designId: randomUUID(), designJson: art, variablesUsed: [], isCustomDesign: true },
    listData: { useMailingData: true, dataSource: 'manual_entry', totalRecords: 2, manualRecords: [
      { first: label, last:'Sample', street:'101 Example Ct', city, state, zip },
      { first: label, last:'Alternate', street:'202 Example Ct', city, state, zip },
    ] },
    columnMapping: { recordCount:2, isComplete:true, mappedFields: {
      first_name: 'first', last_name: 'last', address_line_1: 'street', city: 'city', state: 'state', zip_code: 'zip',
    } },
    contactCard: { contactCardId:cardId, contactCardData: { id:cardId, userId:account.owner,
      firstName:first, lastName:last, company:'Example', email:label.toLowerCase()+'@example.invalid',
      phone:'202-555-0109', address: { address_line_1:street, address_line_2:'', city, state, zip_code:zip } } },
    accuzipValidation: { orderId: randomUUID(), deliverableRecords: 2, validationMode: 'skipped_dev',
      totalRecords: 2, undeliverableRecords: 0, validatedAt: art.updatedAt, validationReport: [] },
    mailingOptions: { serviceLevel: 'full_service', includePostage: true, mailPieceFormat: 'postcard_4x6',
      postageType: 'first_class_forever', paperStock: 'standard_14pt', finish: 'matte',
      shippingAddress: { address_line_1: street, city, state, zip_code: zip } },
    campaignOptions: { isSplitCampaign:false, isRepeating:false },
  }
  account.version = 1
  account.updatedAt = art.updatedAt
  account.expiresAt = new Date(Date.now() + 3600000).toISOString()
  account.card = senderRecord(account.state.contactCard, account.updatedAt)
  return account
}

export function mockSelection(account) {
  const { state } = account
  return {
    columnMapping:{ firstName:'first', lastName:'last', address:'street', city:'city', state:'state', zipCode:'zip' },
    listData:{ source:'list_builder', records:state.listData.manualRecords },
  }
}

function candidates(account) {
  const { state, draft, updatedAt: revision, owner } = account
  return state.listData.manualRecords.map((item, index) => ({
    firstName:item.first, lastName:item.last, addressLine1:item.street, addressLine2:'',
    city:item.city, state:item.state, zipCode:item.zip,
    recipient:{ kind:'order', draftId:draft, revision, jobId:state.accuzipValidation.orderId,
      index, fingerprint:digest(JSON.stringify([owner,draft,revision,index,item])) },
  }))
}

async function issue(account, kind, sample) {
  const pdf = await PDFDocument.create()
  for (const side of ['FRONT', 'BACK']) {
    const page = pdf.addPage([504, 360])
    page.drawText(account.label + ' ' + kind.toUpperCase(), { x:28, y:252, size:33, color:rgb(0.1,0.3,0.45) })
    page.drawText(side + '   /   FICTIONAL ONLY', { x:28, y:199, size:21 })
    const recipient = sample ? sample.firstName + ' ' + sample.lastName + '    ' + sample.addressLine1 : 'No recipient selected'
    page.drawText(recipient, { x:28, y:114, size:17 })
    page.drawText('LOCAL TEST - DO NOT MAIL', { x:28, y:43, size:14 })
  }
  const bytes = Buffer.from(await pdf.save())
  const issuedAt = new Date().toISOString(), id = randomUUID()
  const file = { id, bytes, hash:digest(bytes), issuedAt, revision:account.updatedAt, kind,
    url:(kind === 'checkout' ? proof : designer) + '?id=' + id }
  if (kind === 'checkout') {
    file.review = previewReceipt(previewDraft(account), id, bytes, issuedAt)
    file.review.amount_cents = 330
    file.review.quote_revision = digest('synthetic-330-' + file.review.draft_hash)
    account.last = file
  }
  account.files.set(id, file)
  return file
}

const fresh = (a, f) => f && !f.expired && !a.missing && f.revision === a.updatedAt &&
  Date.parse(a.expiresAt) > Date.now() && Date.parse(f.issuedAt) <= Date.now() &&
  Date.now() < Date.parse(f.issuedAt) + 1_800_000 && digest(f.bytes) === f.hash

export function fixtureFile(account, url) {
  const id = new URLSearchParams(url.split('?')[1]).get('id')
  const file = account.files.get(id)
  if (!fresh(account,file) || file.url !== url) return null
  if (file.kind === 'checkout' && !currentPreview(account, file)) return null
  return file
}

export async function previewAction(account, path, body) {
  if (!account || account.missing || Date.parse(account.expiresAt) <= Date.now()) return missing()
  const { state, draft, updatedAt } = account
  const { orderId:jobId, validatedAt } = state.accuzipValidation
  if (body === undefined) {
    if (path === '/api/orders/drafts/' + draft) return Response.json({ orderState:state, updatedAt })
    if (path === '/api/contact-cards') return Response.json(browserCards(account))
    if (path === '/api/designer/fonts') return Response.json({ fonts:[] })
    if (path === '/api/assets') return Response.json([])
    if (path === methods && account.last?.receipt && currentPreview(account,account.last)) {
      return Response.json([{ id:'pm_fictional', last4:'4242', brand:'visa', expMonth:12, expYear:2035, isDefault:true }])
    }
    return missing()
  }
  if (!body || typeof body !== 'object') return hold()
  if (path === '/api/accuzip/results/' + jobId) {
    if (!same(body, { selection:mockSelection(account), view:'summary' })) return hold()
    return Response.json({ jobId, status:'completed', validationMode:'skipped_dev',
      totalRecords:2, deliverableRecords:2, undeliverableRecords:0, reused:false, validatedAt })
  }
  const recipients = candidates(account)
  if (path === '/api/designer/recipients') {
    if (typeof body.search !== 'string' || !same(body, { kind:'order', draftId:draft,
      revision:updatedAt, jobId, search:body.search })) return hold()
    const records = recipients.filter(r => [r.firstName,r.lastName,r.addressLine1,r.addressLine2,r.city,r.state,r.zipCode]
      .filter(Boolean).join(' ').toLowerCase().includes(body.search.trim().toLowerCase()))
    return Response.json({ records })
  }
  if (path === designer) {
    const selected = recipients.find(x => same(x.recipient, body.recipient))
    if ((!selected && body.recipient !== undefined) || body.designState?.templateName !== state.design.designJson.templateName ||
        !same(body.draft, { draftId:draft, revision:updatedAt, senderId:state.contactCard.contactCardId })) return hold()
    const file = await issue(account, 'designer', selected)
    return Response.json({ pdfUrl:file.url, previewId:file.id, widthIn:6.25, heightIn:4.25, dpi:300 })
  }
  if (path === proof) {
    const input = body.orderState
    if (input?.orderId !== draft || !same(input.design,state.design) || !same(input.contactCard,state.contactCard) ||
        !same(input.listData, state.listData) || !same(input.mailingOptions,state.mailingOptions)) return hold()
    const file = await issue(account, 'checkout', recipients[0])
    return Response.json({ proofId:file.id, proofUrl:file.url, generatedAt:file.issuedAt,
      pricing:{ quoteRevision:file.review.quote_revision, recordCount:2, basePrice:2, pricePerPiece:1.65,
        totalPrice:3.30, addOnServices:[], shippingCharges:0, postageCharges:1.30, taxAmount:0 } })
  }
  if (path === proof + '/approve') {
    const f = account.last
    if (!fresh(account,f) || !currentPreview(account,f) || !same(body, {
      orderId:draft, previewId:f.id, quoteRevision:f.review.quote_revision, totalPrice:3.30,
      pdfHash:f.hash, pages:[1,2], designLocked:true, termsAccepted:true,
    })) return hold()
    f.receipt ??= { approvalId:randomUUID(), approvedAt:new Date().toISOString() }
    return Response.json(f.receipt)
  }
  // No write-through. In particular, this excludes new account setup,
  // provider validation, authorization, payment, submission and dispatch.
  return missing()
}
