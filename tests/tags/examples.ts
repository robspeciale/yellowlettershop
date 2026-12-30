import { randomUUID } from 'node:crypto'
import { execFileSync } from 'node:child_process'
import { strict as assert } from 'node:assert'
import type { PersonalTag } from '@/lib/tags/contract'

export const alice=randomUUID(), bob=randomUUID()
export const instant='2026-10-06T04:03:02.135Z'
export const serial=(n:number)=>'00000000-0000-4000-8000-'+String(n).padStart(12,'0')
export function personal(n:number, owner:string=alice):PersonalTag {
  return {id:serial(n),user_id:owner,is_system:false,visibility:'private',name:'Label '+n,
    category:'custom',color:'#112233',description:null,sort_order:0,created_at:instant}
}

export function localFixture(name:'directory'|'writes') {
  const output=execFileSync(process.execPath,['-r','./tests/setup/register.js','tests/tags/'+name+'.fixture.ts'],
    {encoding:'utf8',stdio:'pipe',windowsHide:true,timeout:50000})
  assert.ok(output.includes('Verified tag '+name+' locally'))
}
