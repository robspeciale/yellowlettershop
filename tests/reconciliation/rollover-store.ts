// Two immutable month closes and one correction for the single excluded line.
import { randomBytes } from 'node:crypto'
import { closeSync, fsyncSync, lstatSync, mkdirSync, openSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { fingerprint, ReviewConflict } from '@/lib/reconciliation/journal'

export const newRoot = () => join(tmpdir(),'yls-rollover-'+randomBytes(12).toString('hex'))

function exclusive(path:string,text:string) {
  const fd=openSync(path,'wx',0o600)
  try {
    writeFileSync(fd,text)
    fsyncSync(fd)
  } finally { closeSync(fd) }
}

function read(path:string) {
  const file=lstatSync(path)
  if (!file.isFile() || file.nlink!==1 || file.size>8192) throw new ReviewConflict()
  return readFileSync(path,'utf8')
}

type Month = 'december'|'january'|'supplier-credit'

export function store(root:string,create=false) {
  if (process.env.NODE_ENV!=='test' || resolve(root)!==root || dirname(root)!==resolve(tmpdir()) ||
      !/^yls-rollover-[a-f0-9]{24}$/.test(basename(root))) throw new ReviewConflict()
  if (create) mkdirSync(root,{mode:0o700})
  if (!lstatSync(root).isDirectory()) throw new ReviewConflict()
  const history=join(tmpdir(),'yls-review-'+fingerprint(root).slice(0,24))
  const path=(month:Month)=>join(root,month+'.json')
  const seal=(month:Month)=>join(root,month+'.seal')
  const digest=(month:Month,text:string)=>fingerprint(JSON.stringify([root,month,text]))
  function save(month:Month,record:object) {
    const text=JSON.stringify(record)
    // The first exclusive write wins. A partial pair requires review, never an automatic retry.
    exclusive(seal(month),digest(month,text))
    exclusive(path(month),text)
  }
  function load(month:Month):unknown {
    const text=read(path(month))
    if (read(seal(month))!==digest(month,text)) throw new ReviewConflict()
    return JSON.parse(text)
  }
  // A partial pair must go through load and fail. A different note ID cannot open another slot.
  function hasCredit() {
    return [seal('supplier-credit'),path('supplier-credit')].some(file=>
      lstatSync(file,{throwIfNoEntry:false})!==undefined)
  }
  return {history,save,load,hasCredit}
}
