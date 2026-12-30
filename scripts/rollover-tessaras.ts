// Test-only adapter for the independent Tessaras register. No application credentials.
import { strict as assert } from 'node:assert'
import { randomBytes } from 'node:crypto'
import { mkdirSync, mkdtempSync, readFileSync, realpathSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, join, resolve } from 'node:path'
import { register } from 'tsconfig-paths'
import type { Stage } from './rollover-app'

export const peerProject=resolve(__dirname,'../../../data-management/tessaras')
export function peerRoot() {
  assert.equal(process.env.NODE_ENV,'test')
  const root=mkdtempSync(join(realpathSync(tmpdir()),'tessaras-rollover-'))
  for (const name of ['ledger','witness']) mkdirSync(join(root,name),{mode:0o700})
  writeFileSync(join(root,'witness','key'),randomBytes(32),{flag:'wx',mode:0o600})
  return root
}
export function checkPeerRoot(root:string) {
  assert.equal(process.env.NODE_ENV,'test')
  assert.equal(dirname(root),realpathSync(tmpdir()))
  assert.match(basename(root),/^tessaras-rollover-[A-Za-z0-9]{6}$/)
  assert.equal(realpathSync(root),root)
}

export async function peerStage(root:string,stage:Stage) {
  checkPeerRoot(root)
  // Only this isolated child loads the Tessaras aliases and the fixture key on disk.
  process.env.ROLLOVER_FIXTURE='synthetic-only'
  process.env.ROLLOVER_CASE=basename(root)
  const stop=register({baseUrl:join(peerProject,'src'),paths:{'@/*':['*']}})
  try {
    const target=join(peerProject,'src/lib/validation/billing/reconciliation/rollover-store.ts')
    const {exerciseRollover,exerciseSupplierCredit}=await import(target)
    const fixture=(name:string)=>JSON.parse(readFileSync(join(peerProject,'tests/unit/validation',name),'utf8'))
    const december=fixture('month-end.json')
    const january=fixture('rollover.json')
    if (stage==='credit' || stage==='credit-replay') {
      const credit=fixture('supplier-credit.json')
      return ()=>exerciseSupplierCredit(stage==='credit'?'apply':'replay',december,january,credit)
    }
    const op={december:'close',january:'post',replay:'replay'}[stage]
    return ()=>exerciseRollover(op,december,january)
  } finally {stop()}
}
