// No caller-provided endpoint or existing cluster. Never use application settings.
import assert from 'node:assert/strict'
import { spawn, spawnSync } from 'node:child_process'
import { randomBytes } from 'node:crypto'
import { existsSync, mkdtempSync, realpathSync, rmSync, unlinkSync, writeFileSync } from 'node:fs'
import { createServer } from 'node:net'
import { tmpdir } from 'node:os'
import { basename, dirname, join } from 'node:path'

const root = realpathSync(tmpdir())
const env = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
  /^(path|pathext|systemroot|windir|temp|tmp|comspec|localappdata)$/i.test(key)))

function tool(command, args) {
  const result = spawnSync(command,args,{env,windowsHide:true,stdio:'ignore',timeout:60000})
  assert.equal(result.status,0,command+' failed in the disposable cluster')
}

async function availablePort() {
  const server = createServer()
  return new Promise((resolve,reject)=>{
    server.once('error',reject)
    server.listen(0,'127.0.0.1',()=>{
      const {port}=server.address()
      server.close(error=>error?reject(error):resolve(port))
    })
  })
}

export async function withDisposablePostgres(ddl,exercise) {
  const port=String(await availablePort())
  const name='yls_test_'+randomBytes(8).toString('hex')
  const password=randomBytes(32).toString('hex')
  const scratch=mkdtempSync(join(root,'yls-local-pg-'))
  const data=join(scratch,'data'),seed=join(scratch,'bootstrap')
  const log=join(scratch,'test.log')
  const ctl=action=>tool('pg_ctl',[action,'-w','-t','30','-D',data,
    ...(action==='start'?['-l',log]:['-m','fast'])])
  const connections=new Set()
  function connect(worker) {
    const child=spawn('psql',['-XqAtw','-v','ON_ERROR_STOP=1','-h','127.0.0.1','-p',port,
      '-U',name,'-d','postgres'],{env:{...env,PGAPPNAME:worker,PGPASSWORD:password,PGCONNECT_TIMEOUT:'4',
        PGOPTIONS:'-c statement_timeout=20000 -c idle_in_transaction_session_timeout=30000'},
      windowsHide:true,stdio:['pipe','pipe','ignore'],timeout:40000})
    connections.add(child)
    let output=''
    child.stdout.on('data',d=>{output+=d})
    child.stdin.on('error',()=>{ /* wait for process exit */ })
    const result=new Promise((resolve,reject)=>{
      child.once('error',reject)
      child.once('close',code=>{
        connections.delete(child)
        if(code===0)resolve(output.trim())
        else reject(Error('Local database client ended unexpectedly for '+worker))
      })
    })
    return {input:child.stdin,result}
  }
  async function sql(statement,worker='coordinator') {
    const client=connect(worker)
    client.input.end(statement+';\n')
    return client.result
  }
  async function start() {
    ctl('start')
    const settings=JSON.parse(await sql("select json_build_object('cluster',current_setting('cluster_name'),"+
      "'data',current_setting('data_directory'),'ip',inet_server_addr(),'version',current_setting('server_version_num'))"))
    assert.equal(settings.cluster,name)
    assert.equal(realpathSync(settings.data),realpathSync(data))
    assert.equal(settings.ip,'127.0.0.1')
    assert.match(settings.version,/^17\d{4}$/)
  }
  try {
    writeFileSync(seed,password+'\n',{flag:'wx',mode:0o600})
    try {
      tool('initdb',['-D',data,'--no-locale','--encoding=UTF8','--username='+name,'--auth=scram-sha-256',
        '--pwfile',seed,'--set','listen_addresses=127.0.0.1','--set','port='+port,'--set','cluster_name='+name,
        '--set','unix_socket_directories=','--set','log_min_error_statement=panic'])
    } finally { unlinkSync(seed) }
    await start()
    await sql(ddl)
    await exercise({sql,connect,async restart(){ctl('stop');await start()}})
  } finally {
    for(const child of connections)child.stdin.end()
    if(existsSync(join(data,'postmaster.pid')))ctl('stop')
    const real=realpathSync(scratch)
    assert.ok(real===scratch && dirname(real)===root && /^yls-local-pg-[A-Za-z0-9]{6}$/.test(basename(real)))
    assert.equal(existsSync(join(data,'postmaster.pid')),false)
    rmSync(real,{recursive:true,maxRetries:3})
    assert.equal(existsSync(real),false)
    console.log('PASS removed the isolated PostgreSQL test cluster')
  }
}
