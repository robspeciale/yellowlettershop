import { join } from 'node:path'
import { lstat, mkdir, readFile, readdir, writeFile } from 'node:fs/promises'
import { z } from 'zod'
import { commandSchema, type Command, type Reviewer } from './shadow-contract'
import type { VerifiedEvidence } from './shadow-evidence'
import { digest, ShadowConflict, startShadow, updateShadow } from './shadow-review'

const entrySchema=z.object({
  previous:z.string().length(64),startedAt:z.string().datetime(),at:z.string().datetime(),
  reviewer:z.object({role:z.enum(['admin','super_admin','backup']),actor:z.string().regex(/^staff-[a-f0-9]{12}$/)}).strict(),
  command:commandSchema,
}).strict()
const filename=(n:number)=>String(n).padStart(8,'0')+'.json'
const hasCode=(error:unknown,code:string)=>error instanceof Error && 'code' in error && error.code===code

async function entries(root:string,create:boolean):Promise<string[]> {
  try {
    if (!(await lstat(root)).isDirectory()) throw Error('Invalid history directory')
    return (await readdir(root)).sort()
  } catch(error) {
    if (!hasCode(error,'ENOENT')) throw error
    if (create) {
      await mkdir(root,{recursive:true,mode:0o700})
      if (!(await lstat(root)).isDirectory()) throw Error('Invalid history directory')
    }
    return []
  }
}

// Seal both the saved command and its result. This catches a lost final record
// or changed replay behavior. Production needs an independent durable audit sink.
const receiptFor=(entryHash:string,state:ReturnType<typeof startShadow>)=>
  digest(entryHash+JSON.stringify(state))

export async function shadowHistory(directory:string,evidence:VerifiedEvidence,edit?:{command:Command;reviewer:Reviewer}) {
  const root=join(directory,'yls-shadow-history')
  const receipts=join(directory,'yls-shadow-receipts')
  const names=await entries(root,!!edit)
  const seals=await entries(receipts,!!edit)
  if (names.some((name,i)=>name!==filename(i+1))) throw Error('Gap in review history')
  if (seals.length!==names.length || names.some((name,i)=>name!==seals[i])) {
    throw new ShadowConflict('Incomplete review history. Reload and check the original records.')
  }
  let previous=evidence.fingerprint
  let startedAt=evidence.startedAt
  let state=startShadow(evidence.data,previous,startedAt)
  for (const [index,name] of names.entries()) {
    const path=join(root,name)
    const meta=await lstat(path)
    if (!meta.isFile() || meta.nlink!==1 || meta.size>50000) throw Error('Invalid history file')
    const text=await readFile(path,'utf8')
    const stored=JSON.parse(text)
    const entry=entrySchema.parse(stored.entry)
    if (entry.previous!==previous || stored.digest!==digest(JSON.stringify(entry))) throw Error('History mismatch')
    if (index===0) {
      startedAt=entry.startedAt
      state=startShadow(evidence.data,previous,startedAt)
    }
    if (entry.startedAt!==startedAt) throw Error('Review period changed')
    state=updateShadow(state,evidence.data,entry.command,entry.reviewer,entry.at)
    previous=stored.digest
    const receipt=join(receipts,name)
    const seal=await lstat(receipt)
    if (!seal.isFile() || seal.nlink!==1 || seal.size!==64 || await readFile(receipt,'utf8')!==receiptFor(previous,state)) {
      throw Error('Review receipt mismatch')
    }
  }
  if (!edit) return state
  const entry=entrySchema.parse({previous,startedAt,at:new Date().toISOString(),...edit})
  const next=updateShadow(state,evidence.data,entry.command,entry.reviewer,entry.at)
  try {
    const hash=digest(JSON.stringify(entry))
    const name=filename(next.version)
    const exclusive={flag:'wx',mode:0o600}
    await writeFile(join(root,name),JSON.stringify({entry,digest:hash}),exclusive)
    await writeFile(join(receipts,name),receiptFor(hash,next),exclusive)
  } catch(error) {
    if (hasCode(error,'EEXIST')) throw new ShadowConflict('Another reviewer saved first.')
    throw error
  }
  return next
}
