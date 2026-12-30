import { spawn } from 'node:child_process'
import { createInterface } from 'node:readline'
import { join, basename, resolve } from 'node:path'
import { readFileSync } from 'node:fs'
import { strict as assert } from 'node:assert'
import fixtures from '../../tests/paf/fixtures.json'

// Start only the explicitly supplied Tessaras simulation driver. No shell, .env or app secrets.
export async function connectDriver(directory:string,keys:{appToken:string;submitterToken:string}){
  const cwd=resolve(directory)
  if(basename(cwd)!=='tessaras') throw Error('Expected the Tessaras simulation checkout')
  const remote=JSON.parse(readFileSync(join(cwd,'tests/unit/paf/fixtures.json'),'utf8'))
  assert.deepEqual(remote,fixtures,'Shared fixtures have diverged')
  const env:NodeJS.ProcessEnv={NODE_ENV:'test'}
  for(const key of ['PATH','SystemRoot','ComSpec','TEMP','TMP','WINDIR','TMPDIR']){
    if(process.env[key])env[key]=process.env[key]
  }
  const child=spawn(process.execPath,['--import','tsx','scripts/paf/driver.ts'],{
    cwd,stdio:['pipe','pipe','ignore'],windowsHide:true,env,
  })
  const exited=new Promise<boolean>(done=>{
    child.once('error',()=>done(false))
    child.once('exit',code=>done(code===0))
  })
  const lines=createInterface({input:child.stdout,crlfDelay:Infinity})[Symbol.asyncIterator]()
  async function run(body:unknown) {
    child.stdin.write(JSON.stringify(body)+'\n')
    const timer=setTimeout(()=>child.kill(),90000)
    try{
      const answer=await lines.next()
      if(answer.done || /SIM-|pafId|Token/.test(answer.value))throw Error('Unexpected driver response')
      return JSON.parse(answer.value) as {ok:boolean;result?:unknown}
    }finally{clearTimeout(timer)}
  }
  async function close(){
    child.stdin.end()
    const timer=setTimeout(()=>child.kill(),5000)
    try{assert(await exited,'Driver failed to exit cleanly')}finally{clearTimeout(timer)}
  }
  try{assert((await run({op:'init',...keys})).ok,'Driver unavailable')}
  catch(error){child.kill();throw error}
  return {
    async workflow(step:'start'|'submit'|'revoke'|'afterRestart'){
      const answer=await run({op:'workflow',step})
      assert(answer.ok,'Tessaras workflow '+step+' failed')
      return answer.result
    },
    async call(op:string,input:unknown,success=true){
      const answer=await run({op,input})
      assert.equal(answer.ok,success,'Unexpected Tessaras '+op+' response')
      return answer.result
    },close,
  }
}
