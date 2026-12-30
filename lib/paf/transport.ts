import { randomBytes } from 'node:crypto'
import { createServer, type IncomingMessage } from 'node:http'
import { z } from 'zod'
import {
  actorSchema, allowSchema, inputs, staffCommand, staffQueueSchema, viewSchema,
  type Command, type PafClient,
} from './contract'
import { fail, PafError, type Scope } from './registry'
import type { Identity, PafService } from './service'

const host='127.0.0.1'
export const localPort=43176
const bodyLimit=8192
const staffBody=z.object({actor:actorSchema,command:staffCommand.optional()}).strict()
type Principal=Identity|{role:'desk'}

async function decode(req:IncomingMessage) {
  if(req.headers['content-type']?.split(';')[0]!=='application/json') fail(400)
  let raw=''
  req.setEncoding('utf8')
  for await(const chunk of req){
    raw+=chunk
    if(raw.length>bodyLimit) fail(400)
  }
  try{return JSON.parse(raw) as unknown}catch{return fail(400)}
}

// Tokens live only for this isolated run. The staff backend supplies the authenticated operator.
export async function listen(service:PafService,port=localPort) {
  if(process.env.NODE_ENV==='production' || (port!==0 && port!==localPort)) fail(403)
  const sessions=new Map<string,Principal>()
  function issue(identity:Principal){
    const token=randomBytes(32).toString('hex')
    sessions.set(token,{...identity})
    return token
  }
  const server=createServer(async(req,res)=>{
    res.setHeader('Content-Type','application/json')
    res.setHeader('Cache-Control','private, no-store')
    try{
      if(req.method!=='POST'||req.headers.host!==host+':'+req.socket.localPort ||
        req.headers.origin || req.headers['x-forwarded-for']) fail(403)
      const bearer=/^Bearer ([a-f0-9]{64})$/.exec(req.headers.authorization??'')
      const principal=bearer && sessions.get(bearer[1])
      if(!principal) fail(401)
      const op=/^\/v1\/(request|status|revoke|verify|staff)$/.exec(req.url??'')?.[1]
      if(!op) fail(404)
      const body=await decode(req)
      if(op==='staff'){
        if(principal.role!=='desk') fail(403)
        const parsed=staffBody.safeParse(body)
        if(!parsed.success)fail(400)
        const {actor,command}=parsed.data
        res.end(JSON.stringify(await service.staff({role:'staff',actor},command)))
      }else{
        if(principal.role==='desk') fail(403)
        res.end(JSON.stringify(await service.call(op as keyof typeof inputs,principal,body)))
      }
    }catch(error){
      const known=error instanceof PafError
      res.statusCode=known?error.code:503
      res.end(JSON.stringify({error:known?error.message:'unavailable'}))
    }
  })
  server.requestTimeout=10000
  await new Promise<void>((resolve,reject)=>{
    server.once('error',reject)
    server.listen(port,host,resolve)
  })
  const address=server.address()
  if(!address || typeof address==='string') fail(503)
  return {
    port:address.port,desk:issue({role:'desk'}),
    pair:(scope:Scope)=>({appToken:issue({...scope,role:'app'}),submitterToken:issue({...scope,role:'submitter'})}),
    close:()=>new Promise<void>((resolve,reject)=>{
      sessions.clear()
      server.close(error=>error?reject(error):resolve())
      server.closeAllConnections()
    }),
  }
}

export async function post(port:number,token:string,op:string,body:unknown){
  if(process.env.NODE_ENV==='production' || !/^[a-f0-9]{64}$/.test(token) ||
    !Number.isInteger(port)||port<1024||port>65535||!/^[a-z]+$/.test(op))fail(403)
  const response=await fetch('http://'+host+':'+port+'/v1/'+op,{
    method:'POST',headers:{Authorization:'Bearer '+token,'Content-Type':'application/json'},
    body:JSON.stringify(body),redirect:'error',cache:'no-store',signal:AbortSignal.timeout(8000),
  })
  if(!response.ok)fail(response.status)
  return await response.json() as unknown
}
export function localClient(tokens:{appToken:string;submitterToken:string},port=localPort):PafClient {
  return {
    request: async input=>viewSchema.parse(await post(port,tokens.appToken,'request',inputs.request.parse(input))),
    status: async input=>viewSchema.parse(await post(port,tokens.appToken,'status',inputs.status.parse(input))),
    revoke: async input=>viewSchema.parse(await post(port,tokens.appToken,'revoke',inputs.revoke.parse(input))),
    verify: async input=>allowSchema.parse(await post(port,tokens.submitterToken,'verify',inputs.verify.parse(input))),
  }
}
export async function staffClient(desk:string,actor:string,command?:Command,port=localPort) {
  return staffQueueSchema.parse(await post(port,desk,'staff',staffBody.parse({actor,command})))
}
