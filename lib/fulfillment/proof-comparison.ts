// Stage 1. Fictional 4 x 6 proofs only. No transport and no approval authority.
import { createHash } from 'node:crypto'
import { PDFDocument, PDFName } from 'pdf-lib'
import { z } from 'zod'

type Issue = { page: number; location: string; expected: string; actual: string; severity: 'B' | 'C' | 'D' | 'E' }
export type ProofComparison = {
  grade: 'A' | Issue['severity']
  issues: readonly Issue[]
  originalSha256: string
  proofSha256: string
  listRevision: string
  engineVersion: string
  ruleVersion: string
  pixelEvidence?: { total:number; peak:number; critical:boolean }
}

type Run = { value: string; font: string; x: number; y: number; width: number; height: number }
export type ProofPage = { width: number; height: number; pixels: Uint8Array; text: Run[]; images: number }
const tolerances = z.object({
  maxSpecks: z.number().int().min(0).max(8).default(4),
  maxChannelDelta: z.number().int().min(0).max(2).default(1),
}).strict()

// Optional labels on the approved layout. The boxes identify discrepancies
// between revisions. They never suppress pixels or affect tolerance limits.
const pixelRegion = z.object({
  page:z.union([z.literal(1), z.literal(2)]),
  name:z.string().trim().min(1).max(64).regex(/^[A-Za-z0-9 -]+$/),
  x:z.number().nonnegative(), y:z.number().nonnegative(),
  width:z.number().min(0.5), height:z.number().min(0.5),
}).strict()
type PixelRegion = z.infer<typeof pixelRegion>
const layout = z.array(pixelRegion).max(24).refine(regions => regions.every((a,i) =>
  a.x + a.width <= 504 && a.y + a.height <= 360 && regions.slice(0,i).every(b =>
    a.page !== b.page || (a.name !== b.name && (a.x >= b.x+b.width || b.x >= a.x+a.width ||
      a.y >= b.y+b.height || b.y >= a.y+a.height)))))

type Options = {
  decode: (bytes: Uint8Array) => Promise<ProofPage[]>
  // Generated independently from the approved static PDF and fictional list record.
  // Incoming proof bytes must never be used to generate this reference.
  expectedMergedPdf?: Uint8Array
  approvedCsv?: string
  tolerances?: z.input<typeof tolerances>
  pixelRegions?: readonly PixelRegion[]
}

const hash = (bytes: Uint8Array) => createHash('sha256').update(bytes).digest('hex')
const maxBytes = 10 * 1024 * 1024
const geometry = { media:[0,0,504,360], crop:[0,0,504,360], trim:[36,36,432,288], bleed:[27,27,450,306] }
const point = (x:number, y:number) => '(' + x.toFixed(2) + ', ' + y.toFixed(2) + ' pt)'
const box = ({x,y,width,height}: Run | {x:number;y:number;width:number;height:number}) => [x,y,width,height].join(', ')
const sameRun = (a:Run, b:Run) => a.value === b.value && a.font === b.font && box(a) === box(b)

// PDF points, origin at the bottom left of the 5 x 7 sheet. Include the full labeled two inches.
function zone(x:number, y:number) {
  if (x >= 180 && x <= 468 && y >= 36 && y <= 180) return 'delivery'
  if (x >= 392.4 && x <= 450 && y >= 245.52 && y <= 306) return 'postage'
  return 'fixed'
}

async function structure(bytes:Uint8Array): Promise<Issue[]> {
  const doc = await PDFDocument.load(bytes, { updateMetadata:false, throwOnInvalidObject:true })
  const issues:Issue[] = []
  const total = doc.getPageCount()
  if (total !== 2) return [{ page:Math.min(3,total+1), location:'Page count', expected:'2', actual:String(total), severity:'D' }]
  for (const [index, page] of doc.getPages().entries()) {
    const boxes = { media:page.getMediaBox(), crop:page.getCropBox(), trim:page.getTrimBox(), bleed:page.getBleedBox() }
    for (const key of Object.keys(geometry) as (keyof typeof geometry)[]) {
      const expected = geometry[key].join(', ')
      const actual = box(boxes[key])
      if (actual !== expected) issues.push({ page:index+1, location:key+' box (pt)', expected, actual, severity:'D' })
    }
    const rotation = page.getRotation().angle
    if (rotation !== 0) issues.push({ page:index+1, location:'Orientation', expected:'0', actual:String(rotation), severity:'D' })
    if (page.node.Annots()?.size() || page.node.has(PDFName.of('UserUnit'))) {
      issues.push({ page:index+1, location:'PDF features', expected:'Static page', actual:'Annotations or custom units', severity:'E' })
    }
  }
  return issues
}

function valid(page:ProofPage) {
  return page.width === 1008 && page.height === 720 && page.pixels instanceof Uint8Array &&
    page.pixels.length === page.width * page.height * 4 && Number.isSafeInteger(page.images) && page.images >= 0 &&
    page.text.length > 0 && page.text.length <= 1000 && page.text.every(t =>
      !!t.font && !!t.value && !t.value.includes('\uFFFD') && [t.x,t.y,t.width,t.height].every(Number.isFinite))
}

// Prove that the expected overlay preserves ALL fixed pixels and runs. Added runs
// must fit the two reserved areas. No area is masked during the proof comparison.
function validMerge(original:ProofPage, expected:ProofPage, back:boolean, lines:string[]) {
  if (original.images !== expected.images) return false
  const fixed: Run[] = []
  let postage = false
  let addressLines = 0
  let lowest = Infinity
  for (const t of expected.text) {
    const area = back ? zone(t.x,t.y) : 'fixed'
    if (area === 'fixed') { fixed.push(t); continue }
    if (zone(t.x+t.width,t.y+t.height) !== area) return false
    if (area === 'postage') {
      if (postage || t.value !== 'POSTAGE') return false
      postage = true
    } else {
      if (t.value !== lines[addressLines] || t.y >= lowest) return false
      addressLines++
      lowest = t.y
    }
  }
  if (original.text.length !== fixed.length || !fixed.every((t,i) => sameRun(t,original.text[i]))) return false
  let postageInk = false
  let addressInk = false
  let barcodeInk = false
  const a = original.pixels, b = expected.pixels
  for (let i=0; i<a.length; i+=4) {
    if (a[i] === b[i] && a[i+1] === b[i+1] && a[i+2] === b[i+2] && a[i+3] === b[i+3]) continue
    if (!back) return false
    const y = 360 - (Math.floor(i/4/original.width)+0.5)/2
    const area = zone(((i/4)%original.width+0.5)/2,y)
    if (area === 'fixed' || a[i] !== 255 || a[i+1] !== 255 || a[i+2] !== 255) return false
    if (area === 'postage') postageInk = true
    else if (y < lowest-8) barcodeInk = true
    else addressInk = true
  }
  return !back || (postage && postageInk && addressInk && addressLines === lines.length && barcodeInk)
}

// One fictional proof record only. The approved Redstone CSV builder rejects
// quoting, commas and line breaks. Never extrapolate a sample to a whole batch.
function recipientLines(csv:string) {
  const [header,row,end,...extra] = csv.split('\n')
  if (header !== 'First,Last,address,address2,City,State,zip,Company' || !row || end !== '' || extra.length ||
      !/^[ -~]+$/.test(row) || row.includes('"')) return null
  const cells=row.split(',')
  const [first,last,street,unit,city,state,zip,company]=cells
  if (cells.length !== 8 || cells.some(cell=>cell.trim()!==cell) || !first || !last || !street || !city ||
      !/^[A-Z]{2}$/.test(state) || !/^\d{5}(-\d{4})?$/.test(zip)) return null
  return [first+' '+last, company, [street,unit].filter(Boolean).join(' '), [city,state,zip].join(' ')].filter(Boolean)
}

function comparePage(page:number, expected:ProofPage, actual:ProofPage, regions:PixelRegion[]) {
  const issues:Issue[] = []
  const mismatch = (location:string, before:string, after:string, severity:Issue['severity']='D') =>
    issues.push({ page, location, expected:before, actual:after, severity })
  if (expected.images !== actual.images) mismatch('Image count',String(expected.images),String(actual.images))
  for (let i=0; i<Math.max(expected.text.length,actual.text.length); i++) {
    const a = expected.text[i], b = actual.text[i]
    const {x,y} = a ?? b
    const at = point(x,y)
    if (!a || !b || a.value !== b.value) mismatch('Text '+at, a?.value ?? '(absent)', b?.value ?? '(absent)')
    if (!a || !b) continue
    if (a.font !== b.font) mismatch('Font '+at,a.font,b.font)
    if (box(a) !== box(b)) mismatch('Placement '+at,box(a),box(b))
  }
  const a = expected.pixels, b = actual.pixels
  let count=0, delta=0, critical=false
  const changes = (region?:PixelRegion) => ({
    region, count:0, delta:0, left:Infinity, right:-1, top:-1, bottom:Infinity,
  })
  const groups = regions.filter(r=>r.page===page).map(changes)
  const outside = changes()
  for (let i=0; i<a.length; i+=4) {
    const difference = Math.max(Math.abs(a[i]-b[i]), Math.abs(a[i+1]-b[i+1]),
      Math.abs(a[i+2]-b[i+2]), Math.abs(a[i+3]-b[i+3]))
    if (!difference) continue
    const x = ((i/4)%expected.width+0.5)/2
    const y = 360 - (Math.floor(i/4/expected.width)+0.5)/2
    count++
    delta=Math.max(delta,difference)
    const group = groups.find(({region:r}) => r && x >= r.x && x < r.x+r.width &&
      y >= r.y && y < r.y+r.height) ?? outside
    group.count++
    group.delta=Math.max(group.delta,difference)
    group.left=Math.min(group.left,x); group.right=Math.max(group.right,x)
    group.top=Math.max(group.top,y); group.bottom=Math.min(group.bottom,y)
    // Only near-white specks outside the bleed can qualify as a minor rendering difference.
    if ((x >= 27 && x <= 477 && y >= 27 && y <= 333) ||
        Math.min(a[i],a[i+1],a[i+2],a[i+3]) < 253 || a[i+3] !== b[i+3]) critical=true
  }
  return { page, issues, count, delta, critical, groups:[...groups,outside].filter(g=>g.count) }
}

export function pixelSeverity({total, peak, critical}: NonNullable<ProofComparison['pixelEvidence']>,
  rules:z.output<typeof tolerances>): 'B'|'C'|'D' {
  if (critical || total > 32 || peak > 4) return 'D'
  return total <= rules.maxSpecks && peak <= rules.maxChannelDelta ? 'B' : 'C'
}

// Take private copies before the first fictional delivery. A subsequent proof
// must never become the next revision's expected merge or customer approval.
export function pinProofComparison(original:Uint8Array, {decode, ...options}:Options) {
  const approved = Uint8Array.from(original)
  const pinned = { decode, ...structuredClone(options) }
  return (source:Uint8Array, proof:Uint8Array) => compare(approved, proof, pinned, source)
}

export function compareProofs(original:Uint8Array, proof:Uint8Array, options:Options) {
  return compare(original, proof, options, original)
}

async function compare(original:Uint8Array, proof:Uint8Array, options:Options, supplied:Uint8Array):Promise<ProofComparison> {
  const csv=options.approvedCsv ?? ''
  const ids = { originalSha256:hash(original), proofSha256:hash(proof), engineVersion:'postcard-1',
    listRevision:hash(Buffer.from(csv)) }
  const rules = tolerances.safeParse(options.tolerances ?? {})
  const ruleVersion = rules.success ? '4x6-1-'+rules.data.maxSpecks+'-'+rules.data.maxChannelDelta : 'invalid'
  const unable = (actual:string):ProofComparison => ({ ...ids, ruleVersion, grade:'E',
    issues:[{ page:1, location:'Verification', expected:'Complete independent evidence', actual, severity:'E' }] })
  if (!(supplied instanceof Uint8Array) || Buffer.compare(original, supplied) !== 0) {
    return unable('Source differs from the original customer approval')
  }
  const regions = layout.safeParse(options.pixelRegions === undefined ? [] : options.pixelRegions)
  if (!regions.success) return unable('Invalid or overlapping proof regions')
  const merged = options.expectedMergedPdf
  const lines=recipientLines(csv)
  if (!lines || !merged || !rules.success || [original,merged,proof].some(bytes => !bytes.length || bytes.length > maxBytes)) {
    return unable('Missing reference, invalid rules or unsupported file size')
  }
  const [source, expected, received] = [original,merged,proof].map(bytes => Uint8Array.from(bytes))
  try {
    if ((await structure(source)).length || (await structure(expected)).length) return unable('Invalid reference geometry')
    const issues = await structure(received)
    let pixelEvidence: ProofComparison['pixelEvidence']
    if (!issues.length) {
      const originals = await options.decode(source)
      const targets = await options.decode(expected)
      const pages = await options.decode(received)
      if (![originals,targets,pages].every(pair => pair.length === 2 && pair.every(valid))) {
        return unable('Missing text, unresolved font or incomplete rendering. Manual review required.')
      }
      const sides = []
      for (const i of [0,1]) {
        if (!validMerge(originals[i],targets[i],i === 1,lines)) return unable('Unverified merge or changed fixed artwork')
        sides.push(comparePage(i+1,targets[i],pages[i],regions.data))
      }
      const total = sides.reduce((n,side)=>n+side.count,0)
      const peak = Math.max(...sides.map(side=>side.delta))
      pixelEvidence = { total, peak, critical:sides.some(side=>side.critical) }
      const severity = pixelSeverity(pixelEvidence,rules.data)
      for (const side of sides) {
        issues.push(...side.issues)
        for (const {region:r, count, delta, left, top, right, bottom} of side.groups) {
          const bounds = point(left,top)+' to '+point(right,bottom)
          issues.push({
            page:side.page, severity, expected:r ? 'Unchanged '+r.name : 'Unchanged',
            location:'Pixels '+(r ? point(r.x,r.y+r.height)+' to '+point(r.x+r.width,r.y) : bounds),
            actual:count+' changed, maximum channel difference '+delta+(r ? ' at '+bounds : ''),
          })
        }
      }
    }
    const grade = (['E','D','C','B'] as const).find(s => issues.some(issue => issue.severity === s)) ?? 'A'
    return { ...ids, ruleVersion, issues, grade, pixelEvidence }
  } catch {
    return unable('PDF parsing or rendering failed. Manual review required.')
  }
}
