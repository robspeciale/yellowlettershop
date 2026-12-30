import { join } from 'node:path'
import { NextRequest,NextResponse } from 'next/server'
import { commandSchema, type Reviewer } from './shadow-contract'
import { loadEvidence } from './shadow-evidence'
import { imagesFor, ShadowConflict, ShadowDenied } from './shadow-review'
import { shadowHistory } from './shadow-store'
import { backupView, canManageIncident } from './pilot-coverage'
import { budgetView } from './shadow-validation'

const json=(body:unknown,status=200)=>NextResponse.json(body,{status,headers:{'Cache-Control':'private, no-store'}})
const fail=(error:string,status:number)=>json({error},status)

export function localShadowEnabled(host:string|null) {
  return process.env.NODE_ENV==='development' && /^(localhost|127\.0\.0\.1)(:\d+)?$/.test(host??'') &&
    /^http:\/\/(localhost|127\.0\.0\.1):42440\/?$/.test(process.env.NEXT_PUBLIC_SUPABASE_URL ?? '')
}

export function localReviewGuard(request:NextRequest) {
  const host=request.headers.get('host')
  if (!localShadowEnabled(host)) return fail('Unavailable.',404)
  if (request.method==='POST' && request.headers.get('origin')!=='http://'+host) return fail('Use the local dashboard.',403)
}

export async function shadowResponse(request:NextRequest,reviewer:Reviewer) {
  try {
    let edit
    if (request.method==='POST') {
      const type=request.headers.get('content-type')?.split(';')[0]
      if (type!=='application/json' || Number(request.headers.get('content-length'))>40000) return fail('Invalid request.',400)
      const body=await request.text()
      if (body.length>40000) return fail('Invalid request.',400)
      let input:unknown
      try { input=JSON.parse(body) } catch { return fail('Invalid request.',400) }
      const command=commandSchema.safeParse(input)
      if (!command.success) return fail('Check your review fields.',400)
      if (reviewer.role==='backup' && !canManageIncident(command.data.action)) throw new ShadowDenied()
      edit={command:command.data,reviewer}
    }
    const directory=join(process.cwd(),'.cache')
    const evidence=await loadEvidence(directory)
    const state=await shadowHistory(directory,evidence,edit)
    if (reviewer.role==='backup') return json(backupView(state))
    return json({...state,role:reviewer.role,images:imagesFor(evidence.data),budget:budgetView(state)})
  } catch(error) {
    if (error instanceof ShadowDenied) return fail('This action is outside your review permissions.',403)
    if (error instanceof ShadowConflict) return fail(error.message,409)
    return fail('Cannot verify the local proof files and history. Keep the order on hold.',503)
  }
}
