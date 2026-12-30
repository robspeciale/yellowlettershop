// Backup and restore only an isolated, newly created test case. No caller-provided paths.
import { strict as assert } from 'node:assert'
import { constants, copyFileSync, lstatSync, mkdtempSync, readdirSync, readFileSync, renameSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { reviewer } from './combined-invoice.fixture'
import { acceptancePath, redstoneRoot, settleOriginal } from './redstone-credit'

export function snapshot(dir:string) {
  return readdirSync(dir).sort().map(name=>[name,readFileSync(join(dir,name))] as const)
}

export function beforeLateCredit() {
  const root=redstoneRoot()
  const original=settleOriginal(root,reviewer).balance
  const register=acceptancePath(root)
  const backup=mkdtempSync(join(tmpdir(),'yls-redstone-backup-'))
  const oldRegister=mkdtempSync(join(tmpdir(),'yls-redstone-register-backup-'))
  const files=['original.claim','original.json']
  assert.deepEqual(readdirSync(root).sort(),files)
  assert.deepEqual(readdirSync(register),['ready'])
  copyFileSync(join(register,'ready'),join(oldRegister,'ready'),constants.COPYFILE_EXCL)
  const unused=snapshot(oldRegister)
  assert.deepEqual(unused,snapshot(register))
  for (const name of files) copyFileSync(join(root,name),join(backup,name),constants.COPYFILE_EXCL)
  const saved=snapshot(backup)
  assert.deepEqual(saved,snapshot(root))

  function restore() {
    assert(lstatSync(root).isDirectory() && lstatSync(backup).isDirectory())
    assert.deepEqual(snapshot(backup),saved)
    const after=[...files,'other.claim','other.json']
    assert.deepEqual(readdirSync(root).sort(),after)
    const independent=snapshot(register)
    assert.deepEqual(independent.map(([name])=>name),['accepted.claim','accepted.json','consumed'])
    // Retain the four disposable files separately. Only the backup goes back into the app.
    const offline=mkdtempSync(join(tmpdir(),'yls-redstone-offline-'))
    for (const name of after) {
      assert(lstatSync(join(root,name)).isFile())
      renameSync(join(root,name),join(offline,name))
    }
    for (const name of files) copyFileSync(join(backup,name),join(root,name),constants.COPYFILE_EXCL)
    assert.deepEqual(snapshot(root),saved)
    assert.deepEqual(snapshot(register),independent)
    function unchanged() {
      assert.deepEqual(snapshot(backup),saved)
      assert.deepEqual(snapshot(root),saved)
      assert.deepEqual(snapshot(register),independent)
    }
    return Object.assign(unchanged,{offline})
  }
  function restoreBoth() {
    const accepted=snapshot(register)
    const current=snapshot(root)
    const {offline:appArchive}=restore()
    assert.deepEqual(snapshot(oldRegister),unused)
    const offline=mkdtempSync(join(tmpdir(),'yls-redstone-register-offline-'))
    for (const [name] of accepted) {
      assert(lstatSync(join(register,name)).isFile())
      renameSync(join(register,name),join(offline,name))
    }
    copyFileSync(join(oldRegister,'ready'),join(register,'ready'),constants.COPYFILE_EXCL)
    function unchanged() {
      assert.deepEqual(snapshot(root),saved)
      assert.deepEqual(snapshot(register),unused)
      assert.deepEqual(snapshot(backup),saved)
      assert.deepEqual(snapshot(oldRegister),unused)
      assert.deepEqual(snapshot(offline),accepted)
    }
    unchanged()
    // Return only the retained post-credit records. No credit is synthesized
    // from the incoming memo or posted by the staff confirmation.
    function returnEvidence() {
      unchanged()
      assert.deepEqual(snapshot(appArchive),current)
      const earlier=mkdtempSync(join(tmpdir(),'yls-redstone-earlier-'))
      renameSync(join(register,'ready'),join(earlier,'ready'))
      for (const [name] of accepted) copyFileSync(join(offline,name),join(register,name),constants.COPYFILE_EXCL)
      for (const name of ['other.claim','other.json']) {
        copyFileSync(join(appArchive,name),join(root,name),constants.COPYFILE_EXCL)
      }
      assert.deepEqual(snapshot(root),current)
      assert.deepEqual(snapshot(register),accepted)
      assert.deepEqual(snapshot(earlier),unused)
    }
    return Object.assign(unchanged,{returnEvidence})
  }
  return {root,register,original,restore,restoreBoth}
}
