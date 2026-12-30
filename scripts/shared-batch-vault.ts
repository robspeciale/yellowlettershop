import {readFileSync} from 'node:fs'
import {resolve} from 'node:path'
import * as ts from 'typescript'
import {WitnessConflict,WitnessHold} from '@/lib/orders/shared-batch-witness'
import type {ReservationWitness} from '@/lib/orders/shared-batch-service'
import type {DrillContainers} from './shared-batch-containers'

// Send only the two test modules to disposable RAM. Neither staff client mounts
// the volumes. A Docker host administrator still controls the machine.
const install=`
const fs=require('node:fs')
const [recovery,witness]=JSON.parse(fs.readFileSync(0,'utf8'))
fs.writeFileSync('/tmp/shared-batch-recovery.js',recovery,{flag:'wx'})
fs.writeFileSync('/tmp/shared-batch-witness.js',witness,{flag:'wx'})
`
const invoke=`
const fs=require('node:fs')
const {BatchWitness,firstReviewer,WitnessConflict,WitnessHold}=require('/tmp/shared-batch-witness.js')
const [action,...args]=JSON.parse(fs.readFileSync(0,'utf8'))
const w=new BatchWitness('/stores/copy/data','/stores/vault/data','volumes')
const event='/stores/copy/data/0000000000.event'
const saved='/stores/copy/original'
function run(){
  switch(action){
    case 'initialize': return w.initialize()
    case 'position': return w.position()
    case 'verify': return w.verify(...args)
    case 'begin': return w.begin(...args)
    case 'commit': return w.commit(...args)
    case 'cancel': return w.cancel(...args)
    case 'reviewHistory': return w.reviewHistory()
    case 'olderAcceptance':
      if(fs.existsSync(saved)) throw Error()
      return fs.renameSync(event,saved)
    case 'restoreAcceptance':
      if(fs.existsSync(event)) throw Error()
      return fs.renameSync(saved,event)
    case 'review': {
      const evidence=w.observe(args[0],firstReviewer)
      const decision=w.approve(args[0],firstReviewer,evidence)
      w.resolve(args[0],firstReviewer,evidence,decision)
      w.verify(args[0])
      return true
    }
    default: throw Error()
  }
}
try{process.stdout.write(JSON.stringify({ok:true,value:run()}))}
catch(e){
  if(e instanceof WitnessConflict || e instanceof WitnessHold)
    process.stdout.write(JSON.stringify({ok:false,conflict:e instanceof WitnessConflict}))
  else process.exitCode=1
}
`

export class IndependentCheckpoint implements ReservationWitness {
  private readonly sources=['recovery','witness'].map(name=>ts.transpileModule(
    readFileSync(resolve('lib/orders/shared-batch-'+name+'.ts'),'utf8'),{
      compilerOptions:{target:ts.ScriptTarget.ES2022,module:ts.ModuleKind.CommonJS},
    }).outputText)
  constructor(private containers:DrillContainers) {}

  start() {
    const id=this.containers.start('keeper')
    this.containers.vault(install,this.sources)
    return id
  }

  private call<T>(action:string,...args:unknown[]):T {
    const reply=JSON.parse(this.containers.vault(invoke,[action,...args]))
    if(reply.ok!==true) {
      if(reply.conflict===true) throw new WitnessConflict()
      throw new WitnessHold()
    }
    return reply.value
  }

  initialize(){this.call('initialize')}
  position(){return this.call<string>('position')}
  verify(...args:Parameters<ReservationWitness['verify']>){this.call('verify',...args)}
  begin(...args:Parameters<ReservationWitness['begin']>){return this.call<string>('begin',...args)}
  commit(...args:Parameters<ReservationWitness['commit']>){this.call('commit',...args)}
  cancel(...args:Parameters<ReservationWitness['cancel']>){this.call('cancel',...args)}
  reviewHistory(){return this.call<ReturnType<ReservationWitness['reviewHistory']>>('reviewHistory')}
  olderAcceptance(){this.call('olderAcceptance')}
  restoreAcceptance(){this.call('restoreAcceptance')}
  review(history:string[]){return this.call<boolean>('review',history)}
}
