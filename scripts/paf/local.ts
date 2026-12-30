import { randomBytes } from 'node:crypto'
import { spawn } from 'node:child_process'
import { PafPostgres } from '../../lib/paf/postgres'
import { PafService } from '../../lib/paf/service'
import { examples } from '../../lib/paf/fixtures'
import { testValidityMs } from '../../lib/paf/registry'
import type { StaffAction } from '../../lib/paf/contract'
import { listen } from '../../lib/paf/transport'
import { startCluster } from './cluster'

const actor={role:'staff',actor:'staff-demo'} as const
async function seed(service:PafService,index:number,actions:StaffAction[]) {
  const client=index%2?{app:'tessaras' as const,scope:'workspace-a'}:{app:'yls' as const,scope:'team-a'}
  const info=await service.call('request',{...client,role:'app',supplier:'supplier-a'},
    {key:'demo-'+index,ownerRef:'owner-'+'aabcdef'[index],details:examples[index]})
  if(!('ref' in info))throw Error('Fixture unavailable')
  let revision=info.revision
  for(const action of actions)await service.staff(actor,{ref:info.ref,revision:revision++,action})
}

// Both modes start with an empty disposable cluster. The isolated preview imports no real app sessions.
async function main(){
  const mode=process.argv[2]
  if(process.env.NODE_ENV==='production'||!['--preview','--app'].includes(mode))throw Error('Specify --preview or --app for a local rehearsal')
  const cluster=await startCluster()
  try{
    let offset=-testValidityMs-86400000
    const db=new PafPostgres({...cluster,namespace:'staff',secret:randomBytes(32)})
    const service=new PafService(db,()=>Date.now()+offset)
    const start:StaffAction[]=['link','claim','begin']
    await seed(service,6,[...start,'sent','approve'])
    offset=0
    await seed(service,0,[])
    await seed(service,2,['link'])
    await seed(service,3,[...start,'uncertain'])
    await seed(service,4,[...start,'sent'])
    await seed(service,5,[...start,'sent','approve'])
    const server=await listen(service)
    try{
      const env:NodeJS.ProcessEnv={NODE_ENV:'development',NEXT_TELEMETRY_DISABLED:'1',YLS_PAF_LOCAL_STAFF:server.desk}
      for(const key of ['PATH','SystemRoot','ComSpec','TEMP','TMP','WINDIR','USERPROFILE','LOCALAPPDATA','APPDATA','HOME']){
        if(process.env[key])env[key]=process.env[key]
      }
      const child=spawn(process.execPath,['tests/paf/preview.mjs',mode],{env,windowsHide:true,stdio:['pipe','inherit','inherit']})
      const halt=()=>{if(child.stdin.writable)child.stdin.end('stop\n')}
      process.on('SIGINT',halt)
      process.on('SIGTERM',halt)
      process.stdin.on('data',data=>{if(data.toString().trim()==='stop')halt()})
      try{
        await new Promise<void>((resolve,reject)=>{
          child.once('error',reject)
          child.once('exit',code=>code===0?resolve():reject(Error('Local preview failed')))
        })
      }finally{process.stdin.destroy()}
    }finally{await server.close()}
  }finally{await cluster.stop()}
}
main().catch(()=>{console.error('PAF rehearsal unavailable. Check the isolated database and loopback ports.');process.exitCode=1})
