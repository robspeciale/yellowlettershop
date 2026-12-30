import {strict as assert} from 'node:assert'
import {randomUUID} from 'node:crypto'
import {
  cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, renameSync, rmSync, writeFileSync,
} from 'node:fs'
import {tmpdir} from 'node:os'
import {basename,dirname,join,resolve} from 'node:path'
import {afterEach,beforeEach,describe,it} from 'mocha'
import {
  BatchWitness, firstReviewer as first, secondReviewer as second, WitnessConflict, WitnessHold,
} from '@/lib/orders/shared-batch-witness'

const scratch=new Set<string>()
function fixture() {
  const root=mkdtempSync(join(resolve(tmpdir()),'yls-shared-witness-'))
  scratch.add(root)
  const acceptance=join(root,'acceptance')
  const checkpoint=join(root,'checkpoint')
  const restart=()=>new BatchWitness(acceptance,checkpoint)
  const w=restart()
  w.initialize()
  const operationId=randomUUID()
  const history=[JSON.stringify({operationId,batch:'SIM-01',pieces:1420})]
  function accept() {
    const token=w.begin([],operationId)
    w.commit(token,history)
  }
  function review() {
    accept()
    assert.throws(()=>w.verify([]),WitnessHold)
    const proof=w.observe(history,first)
    const ticket=w.approve(history,first,proof)
    return {proof,ticket}
  }
  return {w,accept,operationId,history,restart,acceptance,checkpoint,root,review}
}

describe('Shared batch reservations · independent acceptance and checkpoints',function(){
  this.timeout(105_000)
  const original=process.env
  const now=Date.now
  beforeEach(()=>{process.env={...original,NODE_ENV:'test'}})
  afterEach(()=>{
    Date.now=now
    process.env=original
    for(const dir of scratch) {
      assert.equal(dirname(dir),resolve(tmpdir()))
      assert.match(basename(dir),/^yls-shared-witness-[a-z0-9]{6}$/i)
      rmSync(dir,{recursive:true})
    }
    scratch.clear()
  })

  it('never initializes on an existing or aliased store and refuses production',()=>{
    const {w,acceptance,checkpoint}=fixture()
    assert.throws(()=>new BatchWitness(acceptance,acceptance),WitnessHold)
    assert.throws(()=>new BatchWitness(checkpoint,join(checkpoint,'child')),WitnessHold)
    assert.throws(()=>w.initialize(),WitnessHold)
    process.env={...process.env,NODE_ENV:'production'}
    assert.throws(()=>w.position(),WitnessHold)
    assert.throws(()=>new BatchWitness(acceptance,checkpoint),WitnessHold)
  })

  it('keeps both volumes distinct and refuses a missing checkpoint after restart',()=>{
    const root=mkdtempSync(join(resolve(tmpdir()),'yls-shared-witness-'))
    scratch.add(root)
    const copy=join(root,'copy'), vault=join(root,'vault')
    mkdirSync(copy)
    mkdirSync(vault)
    const accepted=join(copy,'data'),checkpoint=join(vault,'data')
    assert.throws(()=>new BatchWitness(accepted,checkpoint),WitnessHold)
    assert.throws(()=>new BatchWitness(accepted,join(copy,'other'),'volumes'),WitnessHold)
    const restart=()=>new BatchWitness(accepted,checkpoint,'volumes')
    const w=restart()
    w.initialize()
    const op=randomUUID()
    w.commit(w.begin([],op),[JSON.stringify({operationId:op})])
    restart().verify([JSON.stringify({operationId:op})])
    renameSync(checkpoint,join(vault,'offline'))
    assert.throws(()=>restart().verify([]),WitnessHold)
    assert.throws(()=>restart().initialize(),WitnessHold)
  })

  it('fences stale reads and duplicate attempts without declaring a live writer rolled back',()=>{
    const {w,history,operationId,restart}=fixture()
    const other=restart()
    const version=other.position()
    const token=w.begin([],operationId,version)
    assert.throws(()=>other.begin([],randomUUID(),version),WitnessConflict)
    assert.throws(()=>other.verify([],version),WitnessConflict)
    assert.throws(()=>other.cancel(randomUUID(),[]),WitnessHold)
    assert.throws(()=>w.commit(token,[JSON.stringify({operationId:randomUUID()})]),WitnessHold)
    assert.throws(()=>w.cancel(token,history),WitnessHold)
    assert.throws(()=>restart().verify(history),WitnessHold)
    w.commit(token,history)
    assert.throws(()=>other.begin([],randomUUID(),version),WitnessConflict)
    assert.throws(()=>other.verify([],version),WitnessConflict)
    assert.throws(()=>other.begin(history,operationId),WitnessConflict)
    assert.throws(()=>other.commit(token,history),WitnessHold)
    restart().verify(history)
    assert.deepEqual(w.reviewHistory(),[])
  })

  it('permits definitive rollback only for the same claim and prior history',()=>{
    const {w,accept,history,restart}=fixture()
    accept()
    const op=randomUUID()
    const pending=w.begin(history,op)
    assert.throws(()=>w.cancel(pending,[]),WitnessHold)
    w.cancel(pending,history)
    const different=restart().begin(history,op)
    assert.throws(()=>w.cancel(pending,history),WitnessHold)
    w.commit(different,[...history,JSON.stringify({operationId:op,action:'transfer'})])
    assert.throws(()=>restart().verify(history),WitnessHold)
  })

  it('latches rollback across restarts even after DB and acceptance are both restored',()=>{
    const {w,accept,history,root,restart,acceptance}=fixture()
    cpSync(acceptance,join(root,'old'),{recursive:true})
    accept()
    renameSync(acceptance,join(root,'original'))
    renameSync(join(root,'old'),acceptance)
    assert.throws(()=>restart().verify([]),WitnessHold)
    assert.throws(()=>w.observe(history,first),WitnessHold)
    renameSync(acceptance,join(root,'old'))
    renameSync(join(root,'original'),acceptance)
    assert.throws(()=>w.verify(history),WitnessHold)
    assert.throws(()=>restart().begin(history,randomUUID()),WitnessHold)
    const proof=w.observe(history,first)
    const ticket=w.approve(history,first,proof)
    restart().resolve(history,first,proof,ticket)
    restart().verify(history)
    assert.throws(()=>w.resolve(history,first,proof,ticket),WitnessHold)
    const log=w.reviewHistory()
    assert.equal(log.length,3)
    assert.deepEqual(Object.keys(log[1]).sort(),['action','at','reference','staff'])
    assert.equal(log[0].reference,log[2].reference)
    assert.throws(()=>w.verify([]),WitnessHold)
    assert.throws(()=>w.resolve(history,first,proof,ticket),WitnessHold)
    assert.notEqual(log[0].reference,w.reviewHistory()[3].reference)
  })

  it('rejects a fork of the same length and refuses to replace an unavailable checkpoint',()=>{
    const {w,accept,history,root,acceptance,checkpoint,restart}=fixture()
    accept()
    const path=join(acceptance,'0000000000.event')
    const variant=history[0].replace('1420','1200')
    writeFileSync(path,variant)
    assert.throws(()=>w.verify([variant]),WitnessHold)
    assert.throws(()=>restart().observe([variant],first),WitnessHold)
    writeFileSync(path,history[0])
    assert.throws(()=>restart().verify(history),WitnessHold)
    const head=join(checkpoint,readdirSync(checkpoint).find(name=>name.endsWith('.current'))!)
    const saved=readFileSync(head)
    writeFileSync(head,saved.toString().replace('History mismatch','Original assignments confirmed'))
    assert.throws(()=>w.observe(history,first),WitnessHold)
    writeFileSync(head,saved)
    renameSync(checkpoint,join(root,'offline'))
    assert.throws(()=>w.verify(history),WitnessHold)
    assert.throws(()=>restart().initialize(),WitnessHold)
  })

  it('requires current complete evidence and a fresh approval from an independent reviewer',()=>{
    const {w,history,review}=fixture()
    const {proof,ticket}=review()
    for(const actor of [null,second,Symbol('independent batch reviewer'),{role:'admin'}]) {
      assert.throws(()=>w.observe(history,actor),WitnessHold)
      assert.throws(()=>w.resolve(history,actor,proof,ticket),WitnessHold)
    }
    for(const bad of [{},{...proof,incident:randomUUID()},{...proof,head:undefined},w.observe(history,first)]) {
      assert.throws(()=>w.resolve(history,first,bad,ticket),WitnessHold)
    }
    assert.throws(()=>w.resolve(history,first,proof,{...ticket,signature:'changed'}),WitnessHold)
    Date.now=()=>proof.at+300_000
    assert.throws(()=>w.resolve(history,first,proof,ticket),WitnessHold)
    assert.throws(()=>w.approve(history,first,proof),WitnessHold)
    Date.now=()=>proof.at-1
    assert.throws(()=>w.resolve(history,first,proof,ticket),WitnessHold)
  })

  it('does not treat a timeout as verified interruption or reuse the consumed approval',()=>{
    const {w,history,review,restart}=fixture()
    const {proof,ticket}=review()
    assert.throws(()=>w.resolve(history,first,proof,ticket,()=>{throw Error('reply lost')}),/reply lost/)
    Date.now=()=>proof.at+86_400_000
    assert.throws(()=>restart().observe(history,second),WitnessHold)
    assert.throws(()=>restart().observe(history,first),WitnessHold)
    assert.throws(()=>restart().resolve(history,first,proof,ticket),WitnessHold)
    assert.throws(()=>w.verify(history),WitnessHold)
  })

  for(const stopAgain of [false,true]) {
    it(stopAgain?'retains a second interrupted spend for investigation':'requires a new reviewer and evidence after verified exit',()=>{
      const {w,history,review,restart}=fixture()
      const {proof,ticket}=review()
      assert.notEqual(w.interrupt(history,first,proof,ticket),process.pid)
      assert.throws(()=>restart().verify(history),WitnessHold)
      assert.throws(()=>w.resolve(history,first,proof,ticket),WitnessHold)
      assert.throws(()=>w.approve(history,second,proof),WitnessHold)
      const fresh=restart().observe(history,second)
      assert.throws(()=>w.resolve(history,second,fresh,ticket),WitnessHold)
      const replacement=w.approve(history,second,fresh)
      if(stopAgain) {
        w.interrupt(history,second,fresh,replacement)
        for(const actor of [first,second]) assert.throws(()=>restart().observe(history,actor),WitnessHold)
        assert.throws(()=>w.verify(history),WitnessHold)
      } else {
        restart().resolve(history,second,fresh,replacement)
        assert.throws(()=>w.resolve(history,second,fresh,replacement),WitnessHold)
        restart().verify(history)
        assert.deepEqual(w.reviewHistory().map(e=>e.staff),['System','Reviewer 1','Supervisor','Reviewer 2','Reviewer 2'])
      }
    })
  }
})
