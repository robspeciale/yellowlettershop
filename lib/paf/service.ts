import { actorSchema, inputs, staffCommand, type PafClient, type Command } from './contract'
import { directoryIndex } from './fixtures'
import {
  audit, digest, fail, initial, linked, openLink, prune, revoke, sameScope, scoped, stateOf, view,
  type Registry, type Scope,
} from './registry'
import { staffEdit, staffQueue } from './staff'

export interface Store {
  read():Promise<{version:number;value:string|null}>
  write(version:number,value:string):Promise<boolean>
}
export type Identity = (Scope & {role:'app'|'submitter'}) | {role:'staff';actor:string}

type Inputs = {[K in keyof PafClient]: Parameters<PafClient[K]>[0]}
function apply<K extends keyof Inputs>(r:Registry,s:Scope,op:K,input:Inputs[K],now:number) {
  const key='key' in input ? digest([...scoped(s),input.key]) : ''
  const fingerprint=digest([op,input])
  const old=key && r.receipts.find(o=>o.key===key)
  if(old){
    if(fingerprint!==old.fingerprint || op==='verify') fail()
    const original=r.links.find(item=>item.ref===old.ref && sameScope(item,s))??fail(404)
    return view(r,original,now)
  }
  const l='details' in input ? openLink(r,s,input.ownerRef,input.details,now)
    : r.links.find(item=>item.ref===input.ref && sameScope(item,s))??fail(404)
  if(key) r.receipts.push({key,fingerprint,ref:l.ref})
  if(op==='revoke') revoke(r,l,now)
  if('job' in input){
    const c=linked(r,l)
    const attempt=digest([...scoped(s),input.job,input.attempt])
    if(r.issued.includes(attempt) || !c?.id || l.ownerRef!==input.ownerRef ||
      input.revision!==l.revision || stateOf(r,l,now)!=='verified') fail()
    r.issued.push(attempt)
    audit(r,s.app,'decision',l.ref,now)
    return {decision:'allow' as const,revision:l.revision,pafId:c.id}
  }
  return view(r,l,now)
}

// A single encrypted, versioned registry is sufficient for the isolated synthetic service.
// Optimistic commits repeat the decision on the latest state, never the supplier action.
export class PafService {
  private floor=0
  private initialized=false
  private stopped=false
  private epoch=0
  constructor(private readonly store:Store,private readonly clock:()=>number=Date.now){}
  pause() {this.stopped=true;this.epoch++}
  get paused(){return this.stopped}
  async reconcile(expectedVersion:number,review?:{actor:string;confirmedPending:string[];closedRequests:string[]}) {
    this.pause()
    const snapshot=await this.store.read()
    if(!snapshot.value || snapshot.version!==expectedVersion || snapshot.version<this.floor) fail(503)
    const state:Registry=JSON.parse(snapshot.value)
    if(state.format!==1) fail(503)
    // Offline, staff-only recovery. Each interrupted send must have its own verified disposition.
    // A closed, disconnected request never becomes a new permission or a retry.
    for(const [owner,cycle] of Object.entries(state.cycles)){
      if(cycle.phase!=='sending' && cycle.phase!=='review') continue
      if(!review || !actorSchema.safeParse(review.actor).success)fail(503)
      const links=state.links.filter(l=>l.owner===owner)
      const active=links.some(l=>!l.revoked)
      const match=links.find(l=>active ? !l.revoked && review.confirmedPending.includes(l.ref)
        : review.closedRequests.includes(l.ref))
      if(!match || review.closedRequests.includes(match.ref)===review.confirmedPending.includes(match.ref))fail(503)
      cycle.phase=active?'pending':'revoked'
      cycle.actor=review.actor
      cycle.lastCheck=this.clock()
      if(active)cycle.sentAt??=cycle.lastCheck
      for(const link of links)link.revision++
      audit(state,review.actor,active?'recovered-pending':'recovered-closed',match.ref,cycle.lastCheck)
    }
    const encoded=JSON.stringify(state)
    const changed=encoded!==snapshot.value
    if(changed && !await this.store.write(expectedVersion,encoded))fail(503)
    this.floor=expectedVersion+Number(changed)
    this.initialized=true
    this.stopped=false
  }
  private async change<T>(f:(r:Registry,now:number)=>T) {
    const epoch=this.epoch
    for(let tries=0;tries<12;tries++){
      if(this.stopped || epoch!==this.epoch) fail(503)
      const {version,value}=await this.store.read()
      // A fresh service cannot treat a restored database as independently reconciled.
      if(!this.initialized && version!==0){this.pause();fail(503)}
      this.initialized=true
      if(version<this.floor){
        // Another local operation may just have committed. Confirm before treating it as restore.
        if((await this.store.read()).version<this.floor){this.pause();fail(503)}
        continue
      }
      if(!value && version!==0) fail(503)
      const state:Registry=value===null?initial():JSON.parse(value)
      if(state.format!==1) fail(503)
      const now=this.clock()
      prune(state,now)
      const result=f(state,now)
      prune(state,now)
      if(this.stopped || epoch!==this.epoch) fail(503)
      const encoded=JSON.stringify(state)
      if(value===encoded) return result
      if(await this.store.write(version,encoded)){
        this.floor=Math.max(this.floor,version+1)
        if(this.stopped || this.epoch!==epoch) fail(503)
        return result
      }
    }
    return fail()
  }
  call(op:keyof PafClient,identity:Identity,raw:unknown){
    if(identity.role==='staff'||identity.role!==(op==='verify'?'submitter':'app')) fail(403)
    const s:Scope={app:identity.app,scope:identity.scope,supplier:identity.supplier}
    const parsed=inputs[op].safeParse(raw)
    if(!parsed.success) fail(400)
    const data=parsed.data
    if('details' in data && directoryIndex(data.details)<0) fail(400,'fictional_only')
    return this.change((r,now)=>apply(r,s,op,data,now))
  }
  staff(identity:Identity,command?:Command) {
    if(identity.role!=='staff' || !actorSchema.safeParse(identity.actor).success) fail(403)
    const parsed=command===undefined?undefined:staffCommand.safeParse(command)
    if(parsed && !parsed.success) fail(400)
    return this.change((r,now)=>{
      if(parsed?.success) staffEdit(r,identity.actor,parsed.data,now)
      return staffQueue(r,identity.actor,now)
    })
  }
}
