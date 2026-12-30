import { strict as assert } from 'node:assert'
import { randomUUID } from 'node:crypto'
import { cpSync, lstatSync, mkdtempSync, readdirSync, readFileSync, writeFileSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { moveRestoreFixture } from '../setup/restore-directory'
import { acceptancePath, batchRoot, reservationBook, staffA } from './smart-reservation'

// Only newly created rehearsal directories are copied. Never follow links.
export function snapshot(dir:string) {
  const files=new Map<string,Buffer>()
  function visit(path:string,prefix:string) {
    assert(lstatSync(path).isDirectory())
    for(const name of readdirSync(path).sort()) {
      const file=join(path,name)
      const stat=lstatSync(file)
      if(stat.isDirectory()) visit(file,prefix+name+'/')
      else {
        assert(stat.isFile() && stat.nlink===1 && stat.size<=1024)
        files.set(prefix+name,readFileSync(file))
      }
    }
  }
  visit(dir,'')
  return files
}

export function beforeBatchReservation() {
  const root=batchRoot()
  const register=acceptancePath(root)
  const {selection}=reservationBook(root,staffA).view('standard')
  const intent={...selection,operationId:randomUUID()}
  writeFileSync(join(root,'intent.json'),JSON.stringify(intent),{flag:'wx',mode:0o600})
  const saved=snapshot(root)
  assert.deepEqual([...saved.keys()],['intent.json','reservations/0000.start'])
  const empty=snapshot(register)
  assert.deepEqual([...empty.keys()],['0000.start'])
  const storage=mkdtempSync(join(tmpdir(),'yls-batch-backup-'))
  const backup=join(storage,'before')
  const offline=join(storage,'offline')
  const earlierRegister=join(storage,'before-acceptance')
  const offlineRegister=join(storage,'offline-acceptance')
  const options={recursive:true,force:false,errorOnExist:true}
  cpSync(root,backup,options)
  cpSync(register,earlierRegister,options)
  assert.deepEqual(snapshot(backup),saved)
  assert.deepEqual(snapshot(earlierRegister),empty)

  function restore() {
    const after=snapshot(root)
    const independent=snapshot(register)
    assert.deepEqual([...after.keys()],['intent.json','reservations/0000.start',
      'reservations/0001.record','reservations/0001.seal'])
    assert.deepEqual([...independent.keys()],['0000.start','0001.record','0001.seal'])
    assert.deepEqual(after.get('reservations/0001.record'),independent.get('0001.record'))
    assert.deepEqual(snapshot(backup),saved)
    assert.equal(acceptancePath(root),register)
    // Keep the original app tree outside both stores. Restore at the same
    // absolute path so the independent record is the only surviving authority.
    moveRestoreFixture(root,offline)
    cpSync(backup,root,options)
    function unchanged() {
      assert.deepEqual(snapshot(root),saved)
      assert.deepEqual(snapshot(register),independent)
      assert.deepEqual(snapshot(offline),after)
      assert.deepEqual(snapshot(backup),saved)
    }
    unchanged()
    return unchanged
  }

  function restoreBoth() {
    const after=snapshot(root)
    const accepted=snapshot(register)
    restore()
    assert.deepEqual(snapshot(earlierRegister),empty)
    assert.equal(acceptancePath(root),register)
    moveRestoreFixture(register,offlineRegister)
    cpSync(earlierRegister,register,options)
    const returned=new Set<'app'|'acceptance'>()
    function unchanged() {
      assert.deepEqual(snapshot(root),returned.has('app')?after:saved)
      assert.deepEqual(snapshot(register),returned.has('acceptance')?accepted:empty)
      assert.deepEqual(snapshot(backup),saved)
      assert.deepEqual(snapshot(earlierRegister),empty)
      assert.deepEqual(snapshot(offline),after)
      assert.deepEqual(snapshot(offlineRegister),accepted)
    }
    // Simulate finding the current copies. Returning evidence is never a
    // staff decision and must not clear a checkpoint hold.
    function returnCopy(which:'app'|'acceptance') {
      unchanged()
      assert(!returned.has(which))
      const target=which==='app'?root:register
      moveRestoreFixture(target,join(storage,'restored-'+which))
      cpSync(which==='app'?offline:offlineRegister,target,options)
      returned.add(which)
      unchanged()
    }
    unchanged()
    return {unchanged,returnCopy}
  }

  return {root,register,selection,intent,restore,restoreBoth}
}
