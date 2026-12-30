import { lstat, readFile } from 'node:fs/promises'
import { join } from 'node:path'
import { z } from 'zod'
import { digest } from './shadow-review'
import type { Evidence, Variant } from './shadow-contract'

const checksum=z.string().regex(/^[a-f0-9]{64}$/)
const png=z.string().max(800000).regex(/^data:image\/png;base64,iVBORw0KGgo[A-Za-z0-9+/]+=*$/)
const pages=z.array(png).length(2)
const report=z.object({
  originalSha256:checksum,proofSha256:checksum,listRevision:checksum,engineVersion:z.literal('postcard-1'),
  ruleVersion:z.literal('4x6-1-4-1'),grade:z.enum(['A','B','C','D','E']),
  pixelEvidence:z.object({total:z.number().int().nonnegative(),peak:z.number().int().min(0).max(255),critical:z.boolean()}).optional(),
  issues:z.array(z.object({page:z.number().int().min(1).max(2),location:z.string().max(200),
    expected:z.string().max(500),actual:z.string().max(500),severity:z.enum(['B','C','D','E'])})).max(50),
}).strict()
const proof=z.object({pages,comparison:report}).strict()
const bundle=z.object({
  version:z.literal(1),original:pages,expected:pages,
  variants:z.object({zip:proof,match:proof,minor:proof,noise:proof,offer:proof,
    failed:proof.extend({pages:z.array(png).length(0)})}).strict(),
}).strict()
const source=z.object({
  version:z.literal(1),original:z.string(),expected:z.string(),approvedCsv:z.string(),
  variants:z.record(z.string()),fixturesSha256:checksum,
}).strict()
const grades={zip:'D',match:'A',minor:'B',noise:'C',offer:'D',failed:'E'} as const

export type VerifiedEvidence={data:Evidence; fingerprint:string; startedAt:string}
export function validateEvidence(json:string,bytes:string,startedAt:string):VerifiedEvidence {
  const privateInput=source.parse(JSON.parse(bytes))
  const data=bundle.parse(JSON.parse(json))
  const original=digest(Buffer.from(privateInput.original,'base64'))
  const list=digest(privateInput.approvedCsv)
  // The exact-match control is generated from the same fictional merge.
  if (privateInput.fixturesSha256!==digest(json) || !privateInput.expected || !privateInput.original || !privateInput.approvedCsv ||
      privateInput.expected!==privateInput.variants.match || data.expected.some((page,i)=>page!==data.variants.match.pages[i])) {
    throw Error('Incomplete fictional proof set')
  }
  const seen=new Set<string>()
  for (const name of Object.keys(grades) as Variant[]) {
    const {comparison:c}=data.variants[name]
    const file=privateInput.variants[name]
    if (!file || digest(Buffer.from(file,'base64'))!==c.proofSha256 || c.listRevision!==list ||
        c.originalSha256!==original || seen.has(c.proofSha256) || c.grade!==grades[name] ||
        c.issues.some(issue=>/Infinity|NaN/.test(issue.location)) ||
        c.issues.reduce<typeof c.grade>((worst,issue)=>issue.severity>worst?issue.severity:worst,'A')!==c.grade ||
        (c.grade!=='E' && !c.pixelEvidence)) throw Error('Inconsistent proof evidence')
    seen.add(c.proofSha256)
  }
  return {data,fingerprint:digest(bytes),startedAt}
}

export async function loadEvidence(directory:string):Promise<VerifiedEvidence> {
  if (!(await lstat(directory)).isDirectory()) throw Error('Invalid local evidence directory')
  const get=async(name:string)=>{
    const path=join(directory,'yls-shadow-'+name+'.json')
    const file=await lstat(path)
    if (!file.isFile() || file.nlink!==1 || file.size>8_000_000) throw Error('Invalid proof bundle')
    return {body:await readFile(path,'utf8'),at:file.mtime.toISOString()}
  }
  const [fixtures,reference]=await Promise.all([get('fixtures'),get('reference')])
  return validateEvidence(fixtures.body,reference.body,fixtures.at)
}
