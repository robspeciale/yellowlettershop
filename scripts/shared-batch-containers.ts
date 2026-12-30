import {strict as assert} from 'node:assert'
import {spawn,spawnSync} from 'node:child_process'
import {randomUUID} from 'node:crypto'
import {stationProgram} from './shared-batch-station'

type Unit='left'|'right'|'keeper'
const image='node:22-bookworm-slim'
function docker(args:string[],input='') {
  const r=spawnSync('docker',args,{windowsHide:true,encoding:'utf8',timeout:45_000,input})
  if(r.error || r.status!==0) throw Error('Failed disposable container operation: '+args[0])
  return r.stdout.trim()
}

export class DrillContainers {
  private readonly name='yls-pair-'+randomUUID()
  private readonly tag='yls.batch-drill='+this.name
  private readonly units=new Map<Unit,string>()
  private readonly storage:string[]=[]

  constructor() {
    assert.equal(process.env.NODE_ENV,'test')
    assert.equal(docker(['context','show']),'desktop-linux','Use the local Docker Desktop context')
    assert.match(docker(['context','inspect','desktop-linux','-f','{{.Endpoints.docker.Host}}']),/^npipe:\/\//)
    assert(!process.env.DOCKER_HOST,'Do not redirect the rehearsal')
  }

  provision() {
    for(const side of ['copy','vault']) {
      const volume=this.name+'-'+side
      assert.equal(docker(['volume','ls','-q','--filter','name=^'+volume+'$']),'')
      assert.equal(docker(['volume','create','--driver','local','--label',this.tag,volume]),volume)
      assert.equal(docker(['volume','inspect','-f','{{index .Labels "yls.batch-drill"}}',volume]),this.name)
      this.storage.push(volume)
    }
  }

  start(unit:Unit) {
    assert(!this.units.has(unit))
    const mounts=unit==='keeper'?this.storage.flatMap((source,i)=>[
      '--mount','type=volume,src='+source+',dst=/stores/'+(i?'vault':'copy')+',volume-nocopy',
    ]):[]
    const id=docker(['run','-d','--pull','never','--rm','--network','none','--read-only','--cap-drop=ALL',
      '--security-opt','no-new-privileges','--tmpfs','/tmp:rw,noexec,nosuid,nodev,size=16m',
      '--name',this.name+'-'+unit,'--label',this.tag,'--env','NODE_ENV=test',...mounts,
      image,'node','-e','process.on("SIGTERM",()=>process.exit(0));setInterval(()=>{},60000)'])
    assert.match(id,/^[a-f0-9]{64}$/)
    this.units.set(unit,id)
    const details=JSON.parse(docker(['inspect','-f','{{json .Mounts}}',id])) as {Name:string;Type:string;Destination:string}[]
    const volumes=details.filter(item=>item.Type==='volume')
    assert(details.every(m=>m.Type==='volume'||m.Type==='tmpfs'))
    assert.deepEqual(volumes.map(item=>item.Name).sort(),unit==='keeper'?[...this.storage].sort():[])
    assert.equal(docker(['inspect','-f','{{.HostConfig.NetworkMode}} {{.HostConfig.ReadonlyRootfs}}',id]),'none true')
    return id
  }

  stop(unit:Unit) {
    const id=this.units.get(unit)
    if(!id) return
    assert.equal(docker(['stop','--timeout','2',id]),id)
    this.units.delete(unit)
  }

  // stdin carries only test commands or selected source. Never mount the app,
  // host filesystem, Docker socket, credentials or any user's home directory.
  vault(program:string,input:unknown) {
    const id=this.units.get('keeper')
    if(!id) throw Error('Checkpoint unavailable')
    return docker(['exec','-i',id,'node','-e',program],JSON.stringify(input))
  }

  async request(unit:'left'|'right',input:unknown):Promise<unknown> {
    const id=this.units.get(unit)
    assert(id)
    return new Promise((ok,fail)=>{
      const p=spawn('docker',['exec','-i',id,'node','-e',stationProgram],{windowsHide:true,timeout:30000})
      let output=''
      p.stdout.on('data',data=>{output+=data})
      p.stderr.resume()
      p.stdin.on('error',fail)
      p.on('error',fail)
      p.on('close',code=>{
        if(code!==0) return fail(Error('Worker refused request'))
        try {ok(JSON.parse(output))} catch {fail(Error('Invalid worker output'))}
      })
      p.stdin.end(JSON.stringify(input))
    })
  }

  dispose() {
    // Cleanup is scoped to this random run label and verified IDs only.
    for(const id of docker(['ps','-aq','--no-trunc','--filter','label='+this.tag]).split(/\s+/).filter(Boolean)) {
      assert.match(id,/^[a-f0-9]{64}$/)
      docker(['stop','--timeout','2',id])
    }
    for(const name of this.storage) {
      assert.equal(docker(['volume','inspect','-f','{{index .Labels "yls.batch-drill"}}',name]),this.name)
      assert.equal(docker(['volume','rm',name]),name)
    }
    assert.equal(docker(['ps','-aq','--filter','label='+this.tag]),'')
    assert.equal(docker(['volume','ls','-q','--filter','label='+this.tag]),'')
    console.log('PASS all worker containers and both disposable volumes removed')
  }
}
