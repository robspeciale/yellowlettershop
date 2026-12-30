import {mkdtempSync,rmSync} from 'node:fs'
import {tmpdir} from 'node:os'
import {join} from 'node:path'
import {BatchWitness} from '@/lib/orders/shared-batch-witness'
import {SharedBatchService} from '@/lib/orders/shared-batch-service'
import type {SharedAction} from '@/lib/orders/shared-batch-contract'
import {BatchPsql} from './shared-batch-psql'
import {seed} from './shared-batch-db'

export function reopen(root:string) {
  return new BatchWitness(join(root,'accepted'),join(root,'checkpoint'))
}

export async function setup(container:string) {
  if(process.env.NODE_ENV!=='test') throw Error('Use the isolated supervisor')
  const db=new BatchPsql(container)
  const root=mkdtempSync(join(tmpdir(),'yls-shared-batch-'))
  async function close() {
    await db.close()
    rmSync(root,{recursive:true,force:true})
  }
  try {
    const witness=reopen(root)
    witness.initialize()
    const fixtures=await seed(db)
    const service=new SharedBatchService(db,witness,fixtures.a)
    return {db,root,witness,fixtures,service,close}
  } catch(error) {
    await close()
    throw error
  }
}

export async function openRehearsal(container:string) {
  const {db,service,fixtures,close}=await setup(container)
  const setAccess=async (enabled:boolean)=>{
    await db.query("update yls_batch.staff set enabled="+Boolean(enabled)+" where actor='"+fixtures.a+"'")
  }
  try {
    await setAccess(false)
    return {
      read:()=>service.read(),setAccess,close,
      async act(command:SharedAction,lookup:boolean) {
        const result=await service.act(command,lookup)
        return {message:(lookup?'Recovered original receipt':'Recorded')+' · '+result.state+' · version '+result.version}
      },
    }
  } catch(error) {
    await close()
    throw error
  }
}
