// Local demonstration of two independent recovery stores. The database, acceptance
// copy and checkpoint must not share a restore boundary in a deployed system.
import { spawnSync } from 'node:child_process'
import { randomBytes, randomUUID } from 'node:crypto'
import {
  closeSync, fsyncSync, lstatSync, mkdirSync, openSync, readFileSync, readdirSync, renameSync, writeFileSync,
} from 'node:fs'
import { dirname, join, resolve } from 'node:path'
import {
  check, event, fingerprint, firstReviewer, secondReviewer, review, sign, WitnessConflict, WitnessHold,
  type Hold, type ReviewEvent,
} from './shared-batch-recovery'

export {firstReviewer,secondReviewer,WitnessConflict,WitnessHold}

type State={
  serial:number; store:string; count:number; digest:string; log:ReviewEvent[]
  pending?:{operation:string;claim:string}
  hold?:Hold
}
type Head={state:State;signature:string}
const order=(n:number)=>String(n).padStart(10,'0')
const current=(n:number)=>order(n)+'.current'
const interrupted=86
const workerMode='--shared-batch-interrupt'

function write(file:string,content:string) {
  const fd=openSync(file,'wx',0o600)
  try {writeFileSync(fd,content);fsyncSync(fd)} finally {closeSync(fd)}
  // Windows does not support opening a directory for fsync with Node.
  if(process.platform!=='win32') {
    const directory=openSync(dirname(file),'r')
    try {fsyncSync(directory)} finally {closeSync(directory)}
  }
}

function read(file:string) {
  const meta=lstatSync(file)
  check(meta.isFile() && meta.nlink===1 && meta.size<=8_388_608)
  return readFileSync(file,'utf8')
}

function local() {
  check(process.env.NODE_ENV==='test' || process.env.NODE_ENV==='development')
}

export class BatchWitness {
  private readonly acceptance:string
  private readonly checkpoint:string
  constructor(acceptanceDir:string,checkpointDir:string,layout:'siblings'|'volumes'='siblings') {
    local()
    this.acceptance=resolve(acceptanceDir)
    this.checkpoint=resolve(checkpointDir)
    const copy=dirname(this.acceptance)
    const vault=dirname(this.checkpoint)
    if(layout==='volumes') {
      // Fresh child directories inside two separately mounted volumes.
      check(process.env.NODE_ENV==='test' && dirname(copy)===dirname(vault) &&
        copy.toLowerCase()!==vault.toLowerCase() &&
        lstatSync(copy).isDirectory() && lstatSync(vault).isDirectory())
    } else {
      check(copy===vault && this.acceptance.toLowerCase()!==this.checkpoint.toLowerCase())
    }
  }

  // Never called on reopen. Either pre-existing directory makes setup fail.
  initialize() {
    local()
    check(!lstatSync(this.acceptance,{throwIfNoEntry:false}) && !lstatSync(this.checkpoint,{throwIfNoEntry:false}))
    mkdirSync(this.checkpoint,{mode:0o700})
    mkdirSync(this.acceptance,{mode:0o700})
    write(join(this.checkpoint,'key'),randomBytes(32).toString('hex'))
    const store=randomUUID()
    write(join(this.acceptance,'register'),store)
    this.save({serial:0,store,count:0,digest:fingerprint([]),log:[]})
  }

  private key() {
    local()
    check(lstatSync(this.checkpoint).isDirectory())
    const key=read(join(this.checkpoint,'key'))
    check(/^[a-f0-9]{64}$/.test(key))
    return key
  }

  private save(state:State) {
    const head={state,signature:sign(this.key(),state)}
    write(join(this.checkpoint,current(state.serial)),JSON.stringify(head))
    return head
  }

  private head():Head {
    try {
      const key=this.key()
      const files=readdirSync(this.checkpoint).filter(name=>name!=='key').sort()
      const serial=files.length-1
      check(files[serial]===current(serial) &&
        files.slice(0,serial).every((name,i)=>name===order(i)+'.sealed'))
      const head:Head=JSON.parse(read(join(this.checkpoint,current(serial))))
      check(head.state.serial===serial && head.signature===sign(key,head.state))
      return head
    } catch {throw new WitnessHold()}
  }

  // Consume only this exact checkpoint. A concurrent caller cannot silently
  // advance to the next slot. A crash in the gap leaves no usable current file.
  private advance(head:Head,changes:Partial<State>,beforePublish?:()=>void) {
    const {serial}=head.state
    if(this.head().signature!==head.signature) throw new WitnessConflict()
    try {
      renameSync(join(this.checkpoint,current(serial)),join(this.checkpoint,order(serial)+'.sealed'))
    } catch(error) {
      if((error as NodeJS.ErrnoException).code==='ENOENT') throw new WitnessConflict()
      throw new WitnessHold()
    }
    beforePublish?.()
    return this.save({...head.state,...changes,serial:serial+1})
  }

  private accepted(state:State,history:string[]) {
    check(Array.isArray(history) && history.length===state.count && fingerprint(history)===state.digest)
    check(lstatSync(this.acceptance).isDirectory() && read(join(this.acceptance,'register'))===state.store)
    check(readdirSync(this.acceptance).length===state.count+1)
    for(const [index,record] of history.entries()) {
      check(read(join(this.acceptance,order(index)+'.event'))===record)
    }
  }

  // Capture position before querying the database. A stale reader loses the
  // race with a newer checkpoint without declaring the newer write a rollback.
  position() {
    const head=this.head()
    check(!head.state.hold && !head.state.pending)
    return head.signature
  }

  private checked(history:string[],position?:string) {
    const head=this.head()
    if(position!==undefined && position!==head.signature) throw new WitnessConflict()
    check(!head.state.hold && !head.state.pending)
    try {this.accepted(head.state,history)}
    catch {
      const hold={incident:randomUUID(),opened:Date.now()}
      this.advance(head,{hold,log:[...head.state.log,event(hold,'History mismatch. Review required','System')]})
      throw new WitnessHold()
    }
    if(this.position()!==head.signature) throw new WitnessConflict()
    return head
  }

  verify(history:string[],position?:string) {
    this.checked(history,position)
  }

  begin(history:string[],operationId:string,position?:string) {
    const head=this.checked(history,position)
    check(typeof operationId==='string' && operationId.length>0 && operationId.length<=128)
    if(history.some(record=>JSON.parse(record).operationId===operationId)) throw new WitnessConflict()
    const token=randomBytes(32).toString('hex')
    this.advance(head,{pending:{operation:fingerprint(operationId),claim:fingerprint(token)}})
    return token
  }

  private claimed(token:string,history:string[]) {
    const head=this.head()
    check(!head.state.hold && head.state.pending && head.state.pending.claim===fingerprint(token))
    this.accepted(head.state,history)
    return head
  }

  commit(token:string,history:string[]) {
    const head=this.claimed(token,history.slice(0,-1))
    const record=history[head.state.count]
    check(typeof record==='string' && Buffer.byteLength(record)<=8_388_608)
    const operationId=JSON.parse(record)?.operationId
    check(typeof operationId==='string' && fingerprint(operationId)===head.state.pending?.operation)
    this.advance(head,{count:history.length,digest:fingerprint(history),pending:undefined},()=>{
      write(join(this.acceptance,order(head.state.count)+'.event'),record)
    })
  }

  // For definitive transaction rollback only. Never cancel a lost or timed-out reply.
  cancel(token:string,history:string[]) {
    this.advance(this.claimed(token,history),{pending:undefined})
  }

  reviewHistory() {
    return this.head().state.log.map(({at,action,staff,reference})=>({at,action,staff,reference}))
  }

  private incident(history:string[]) {
    const head=this.head()
    const {hold,pending}=head.state
    check(hold && !pending)
    this.accepted(head.state,history)
    return {head,hold}
  }

  private desk(history:string[],actor:unknown) {
    check(actor===firstReviewer || actor===secondReviewer)
    const {head,hold}=this.incident(history)
    return {head,hold,actions:review(hold,head.signature,actor,this.key())}
  }

  observe(history:string[],actor:unknown) {
    return this.desk(history,actor).actions.observe()
  }

  approve(history:string[],actor:unknown,proof:unknown) {
    return this.desk(history,actor).actions.approve(proof)
  }

  resolve(history:string[],actor:unknown,proof:unknown,ticket:unknown,afterSpend?:()=>never) {
    const {head,hold,actions}=this.desk(history,actor)
    const spent=actions.consume(proof,ticket)
    const log=[...head.state.log,event(hold,'Recovery approval consumed',spent.approval.reviewer,spent)]
    const pending=this.advance(head,{hold:{...hold,spent},log})
    afterSpend?.()
    const latest=this.incident(history)
    check(latest.head.signature===pending.signature)
    this.advance(latest.head,{hold:undefined,log:[...log,event(hold,'Original assignments confirmed',spent.approval.reviewer)]})
  }

  // No timeout or caller-supplied stopped flag can authorize the second review.
  // The supervisor must observe this child exit after its durable approval spend.
  interrupt(history:string[],actor:unknown,proof:unknown,ticket:unknown) {
    check(process.env.NODE_ENV==='test')
    const {head,hold,actions}=this.desk(history,actor)
    const expected=actions.consume(proof,ticket)
    const env:NodeJS.ProcessEnv={NODE_ENV:'test'}
    for(const name of ['PATH','SystemRoot','TEMP','TMP','WINDIR','SYSTEMDRIVE']) {
      if(process.env[name]) env[name]=process.env[name]
    }
    const child=spawnSync(process.execPath,['-r',resolve('tests/setup/register.js'),__filename,workerMode],{
      env,windowsHide:true,timeout:45_000,stdio:['pipe','ignore','inherit'],
      input:JSON.stringify({dirs:[this.acceptance,this.checkpoint],history,proof,ticket,second:actor===secondReviewer}),
    })
    check(!child.error && child.status===interrupted && !child.signal && child.pid>0 && child.pid!==process.pid)
    const latest=this.incident(history)
    const spent=latest.hold.spent
    check(latest.head.state.serial===head.state.serial+1 && latest.hold.incident===hold.incident &&
      spent && spent.pid===child.pid && spent.approval.signature===expected.approval.signature &&
      spent.observation.signature===expected.observation.signature)
    const stopped={pid:child.pid,at:Date.now(),decision:fingerprint(spent)}
    check(stopped.at>=spent.at)
    const log=[...latest.head.state.log,event(hold,'Confirmation interrupted','Supervisor')]
    // A second interrupted spend stays unresolved for investigation.
    this.advance(latest.head,{hold:hold.stopped?latest.hold:{...hold,stopped},log})
    return child.pid
  }
}

if(require.main===module && process.env.NODE_ENV==='test' && process.argv[2]===workerMode) {
  const input=JSON.parse(readFileSync(0,'utf8'))
  const witness=new BatchWitness(input.dirs[0],input.dirs[1])
  witness.resolve(input.history,input.second?secondReviewer:firstReviewer,input.proof,input.ticket,
    ()=>process.exit(interrupted))
}
