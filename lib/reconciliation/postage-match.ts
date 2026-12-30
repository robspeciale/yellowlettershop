import { estimatePostage } from '@/lib/orders/postage-estimate'
import { postageBatch, type ApprovedMailing, type PostageDocument } from './postage-contract'

type Statement = Extract<PostageDocument,{kind:'statement'}>
const format = (value:string)=>value==='4.25x6'?'4x6':value

function verifyStatement(statement:Statement, flag:(reason:string)=>void) {
  const { bands, fullServicePieces, discountPerPieceTenThousandths, quantity, preparation } = statement
  const pieces = bands.reduce((n,band)=>n+band.pieces,0)
  const gross = bands.reduce((sum,band)=>sum+band.pieces*band.unitTenThousandths,0)
  const discount = fullServicePieces*discountPerPieceTenThousandths
  // The statement supplies the discount. Never apply it again to a billed amount.
  const calculatedCents = Math.floor((gross-discount+50)/100)
  if (pieces!==quantity) flag('Rate band counts do not sum to the statement count.')
  // This rehearsal recognizes one fictional discount. Other terms need review.
  if (fullServicePieces>quantity || (fullServicePieces>0 ? discountPerPieceTenThousandths!==50 : discountPerPieceTenThousandths!==0) ||
      (discount>0 && preparation!=='automation') || discount>=gross) {
    flag('Check the Full-Service discount and eligible pieces.')
  }
  if (calculatedCents!==statement.postageCents) flag('Rate bands less discounts do not equal statement postage.')
  return {gross,discount,calculatedCents}
}

function prebilling(order:ApprovedMailing) {
  const {format,mailClass,eligibility,preparedAs,ratePeriod,estimatedOn,mailDate} = order
  const result = estimatePostage(order.quantity,{format,mailClass,eligibility})
  if (result.status!=='estimate' || result.sourceDate!==ratePeriod ||
      estimatedOn<ratePeriod || estimatedOn>=mailDate || eligibility==='unknown' ||
      preparedAs==='unknown' || (eligibility!=='letter_cap' &&
        (eligibility==='full_rate')!==(preparedAs==='full_rate'))) return null
  return result.postage
}

function match(order:ApprovedMailing, records:PostageDocument[], conflicts:Set<string>, disputed:boolean) {
  const problems = new Set<string>()
  const flag = (reason:string)=>{problems.add(reason)}
  if (disputed) flag('Another job claims this order. Check the document references.')
  const budget = prebilling(order)
  if (!budget) flag('Verify prebilling eligibility, date and rate period.')
  const applicable = records.filter(doc=>{
    if (conflicts.has(doc.id)) {
      flag('The same document reference contains conflicting evidence.')
      return false
    }
    if (doc.order!==order.order || doc.revision!==order.revision) {
      flag('Order or revision mismatch. Obtain the current documents.')
      return false
    }
    if (doc.mailDate!==order.mailDate || doc.ratePeriod!==order.ratePeriod) flag('Mail date or rate period differs.')
    if (format(doc.format)!==format(order.format) || doc.mailClass!==order.mailClass) flag('Product or mail class differs.')
    if (doc.quantity!==order.quantity) flag('Piece count differs from the approved mailing.')
    return true
  })
  const statements = applicable.filter((d):d is Statement=>d.kind==='statement')
  const invoices = applicable.filter((d):d is Extract<PostageDocument,{kind:'invoice'}>=>d.kind==='invoice')
  const receipts = applicable.filter((d):d is Extract<PostageDocument,{kind:'receipt'}>=>d.kind==='receipt')
  const statement = statements.length===1 ? statements[0] : null
  const receipt = receipts.length===1 ? receipts[0] : null
  // Versions must be for the same invoice. Two different invoices cannot supersede each other.
  const invoice = new Set(invoices.map(d=>d.id)).size===1 ?
    invoices.sort((a,b)=>b.version-a.version)[0] : null
  if (statements.length>1) flag('Multiple statements. Confirm the authoritative statement.')
  if (receipts.length>1) flag('Multiple receipts. Verify which acceptance applies.')
  if (invoices.length && !invoice) flag('Multiple invoices. Check for a duplicate charge.')

  const totals = statement ? verifyStatement(statement,flag) : null
  // An average can hide an incorrect band. Compare the quoted gross rates
  // before deducting documented discounts. Letter caps apply to net cost only.
  if (statement && budget && budget.minUnitTenThousandths!==null) {
    const low = budget.minUnitTenThousandths
    if (statement.bands.some(b=>b.unitTenThousandths<low || b.unitTenThousandths>budget.maxUnitTenThousandths)) {
      flag('Check a gross rate outside the approved postage range.')
    }
  }
  if (statement && (statement.preparation==='unknown' || statement.preparation!==order.preparedAs)) {
    flag('Preparation lacks matching qualification evidence.')
  }
  if (invoice && (!invoice.final || invoice.postageCreditCents>=invoice.postageCents)) {
    flag('Verify the final invoice and postage credits.')
  }
  const net = invoice ? invoice.postageCents-invoice.postageCreditCents : null
  const difference = statement && net!==null ? net-statement.postageCents : null
  if (difference!==null && difference!==0) flag('Net invoiced postage differs from the statement.')
  if (receipt && (!receipt.accepted || receipt.affixedCents>receipt.totalAdjustedCents ||
      !statement || receipt.statementId!==statement.id || receipt.totalAdjustedCents!==statement.postageCents)) {
    flag('Check acceptance, statement reference and total adjusted postage.')
  }
  if (budget && net!==null && net>budget.maxCents) flag('Net postage exceeds the prebilling budget.')
  const status:'review'|'waiting'|'matched' = problems.size ? 'review' : !statement || !invoice || !receipt ? 'waiting' : 'matched'
  if (!statement && !statements.length) flag('Obtain the mailing statement.')
  if (!invoice && !invoices.length) flag('Obtain the final invoice.')
  if (!receipt && !receipts.length) flag('Obtain the USPS acceptance receipt.')
  return {
    order,statement,invoice,receipt,totals,budget,net,difference,status,
    superseded: invoice ? invoices.length-1 : 0, issues:[...problems],
  }
}

export type PostageMatch = ReturnType<typeof match>

export function reconcilePostage(input:unknown) {
  const {orders,documents} = postageBatch.parse(input)
  const jobs = new Map(orders.map(order=>[order.job,[] as PostageDocument[]]))
  const orderJobs = new Map(orders.map(order=>[order.order,order.job]))
  const accepted = new Set<string>()
  const conflicts = new Set<string>()
  const owners = new Map<string,string>()
  const versions = new Set<string>()
  const unassigned:PostageDocument[] = []
  const disputedJobs = new Set<string>()
  for (const doc of documents) {
    // Strict parsing gives a stable field order independent of JSON property order.
    const serialized = JSON.stringify(doc)
    if (accepted.has(serialized)) continue
    accepted.add(serialized)
    const version = doc.id+'-'+(doc.kind==='invoice'?doc.version:1)
    if (versions.has(version) || (owners.has(doc.id) && owners.get(doc.id)!==doc.job)) conflicts.add(doc.id)
    versions.add(version)
    owners.set(doc.id,doc.job)
    const expectedJob = orderJobs.get(doc.order)
    if (expectedJob && doc.job!==expectedJob) disputedJobs.add(expectedJob)
    const group = jobs.get(doc.job)
    if (group) group.push(doc)
    else unassigned.push(doc)
  }
  // A misfiled receipt can dispute an otherwise complete mailing. Check all
  // claims after indexing the entire batch, even if the receipt arrived first.
  for (const doc of documents) {
    if (doc.kind!=='receipt') continue
    const owner = owners.get(doc.statementId)
    if (owner && owner!==doc.job) {
      conflicts.add(doc.statementId)
      conflicts.add(doc.id)
    }
  }
  const rows = orders.map(order=>match(order,jobs.get(order.job)!,conflicts,disputedJobs.has(order.job)))
  const matched = rows.filter(r=>r.status==='matched')
  return {
    rows,unassigned,replays:documents.length-accepted.size,matched:matched.length,
    pieces:matched.reduce((n,r)=>n+r.order.quantity,0),
    cents:matched.reduce((n,r)=>n+(r.net??0),0),
  }
}
