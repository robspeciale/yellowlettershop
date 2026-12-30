import { staffCommand } from './contract'
import { PafError } from './registry'
import { staffClient } from './transport'

export const localJson=(error:string,status:number)=>Response.json({error},{status,headers:{'Cache-Control':'private, no-store'}})

export function localGuard(request:Request) {
  const host=request.headers.get('host')??''
  if(process.env.NODE_ENV!=='development' || !/^(localhost|127\.0\.0\.1):3010$/.test(host) ||
    !process.env.YLS_PAF_LOCAL_STAFF || request.headers.has('forwarded'))return localJson('Unavailable.',404)
  if(request.method==='POST' && request.headers.get('origin')!=='http://'+host)return localJson('Use the local dashboard.',403)
}
export async function localStaffResponse(request:Request,actor:string) {
  const blocked=localGuard(request)
  if(blocked)return blocked
  let command
  if(request.method==='POST'){
    if(request.headers.get('content-type')?.split(';')[0]!=='application/json' ||
      Number(request.headers.get('content-length'))>2048)return localJson('Invalid operation.',400)
    const raw=await request.text()
    if(raw.length>2048)return localJson('Invalid operation.',400)
    try{
      command=staffCommand.parse(JSON.parse(raw))
    }catch{return localJson('Check the operation and revision.',400)}
  }
  try{
    const result=await staffClient(process.env.YLS_PAF_LOCAL_STAFF??'',actor,command)
    return Response.json(result,{headers:{'Cache-Control':'private, no-store'}})
  }catch(error){
    if(error instanceof PafError && error.code===409)return localJson('The record changed. Refresh and review it again.',409)
    return localJson('Cannot confirm this operation. Refresh the queue before continuing.',503)
  }
}
