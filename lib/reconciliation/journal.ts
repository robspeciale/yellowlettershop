import { createHash } from 'node:crypto'
import { closeSync, fsyncSync, lstatSync, mkdirSync, openSync, readFileSync, readdirSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename,dirname,join,resolve } from 'node:path'
import { auditSchema, type ReviewAudit } from './contract'

export class ReviewConflict extends Error {}
export const fingerprint = (s:string) => createHash('sha256').update(s).digest('hex')
export const reviewRoot = () => join(tmpdir(),'yls-review-'+fingerprint(process.cwd()).slice(0,24))

function exclusive(file:string, value:string) {
  let fd:number
  try { fd = openSync(file,'wx',0o600) }
  catch (error) {
    if ((error as NodeJS.ErrnoException).code==='EEXIST') throw new ReviewConflict()
    throw error
  }
  try { writeFileSync(fd,value); fsyncSync(fd) } finally { closeSync(fd) }
}
function read(file:string) {
  const stat = lstatSync(file)
  if (!stat.isFile() || stat.nlink!==1 || stat.size>2048) throw Error('Review unavailable')
  return readFileSync(file,'utf8')
}

/** Only fictional evidence. The preview and the authenticated app use distinct scratch roots. */
export function journal(root:string, source:string) {
  if (dirname(resolve(root))!==resolve(tmpdir()) || root!==resolve(root) ||
      !/^yls-review-[a-f0-9]{24}$/.test(basename(root))) throw Error('Invalid rehearsal')
  const seals = root+'.checkpoints'
  const anchor = join(seals,'000000.seal')
  const existing = lstatSync(root,{throwIfNoEntry:false})
  if (!existing) {
    // Reject a missing journal if there was a previous run at this location.
    mkdirSync(seals,{mode:0o700})
    exclusive(anchor,source)
    mkdirSync(root,{mode:0o700})
  }
  if (!lstatSync(root).isDirectory() || !lstatSync(seals).isDirectory() || read(anchor)!==source) {
    throw Error('Review evidence changed')
  }

  const names = readdirSync(root).sort()
  const checkpoints = readdirSync(seals).sort()
  if (checkpoints.length!==names.length+1) throw Error('Incomplete review')
  let previous = source
  const records:ReviewAudit[] = []
  const slot = (n:number) => String(n).padStart(6,'0')
  for (let i=0;i<names.length;i++) {
    const key = slot(i+1)
    if (names[i]!==key+'.event' || checkpoints[i+1]!==key+'.seal') throw Error('Incomplete review')
    const text = read(join(root,key+'.event'))
    const seal = fingerprint(previous+text)
    if (read(join(seals,key+'.seal'))!==seal) throw Error('Unverified review')
    records.push(auditSchema.parse(JSON.parse(text)))
    previous = seal
  }
  function append(record:ReviewAudit) {
    const next = slot(records.length+1)
    const text = JSON.stringify(auditSchema.parse(record))
    // Competing reviewers cannot both acquire this slot. An interrupted pair stops replay.
    exclusive(join(seals,next+'.seal'),fingerprint(previous+text))
    exclusive(join(root,next+'.event'),text)
  }
  return {records,append}
}
