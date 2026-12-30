import { strict as assert } from 'node:assert'
import { describe,it } from 'mocha'
import { listen,localClient,post,staffClient } from '@/lib/paf/transport'
import { PafService } from '@/lib/paf/service'
import fixture from './fixtures.json'

describe('PAF-1 local service boundary',()=>{
  it('requires the exact scope, role and v1 schema and rejects provider-like data',async()=>{
    let snapshot:{version:number;value:string|null}={version:0,value:null}
    const service=new PafService({
      read:async()=>snapshot,
      write:async(version,value)=>{snapshot={version:version+1,value};return true},
    })
    const http=await listen(service,0)
    try{
      const pair=http.pair({app:'yls',scope:'team-a',supplier:'supplier-a'})
      const client=localClient(pair,http.port)
      const body={details:fixture.details,ownerRef:fixture.ownerRef,key:'test'}
      const url='http://127.0.0.1:'+http.port
      const raw=(path:string,headers:Record<string,string>,data:unknown)=>fetch(url+path,{
        method:'POST',headers:{'Content-Type':'application/json',...headers},body:JSON.stringify(data),
      })
      const credentials={Authorization:'Bearer '+pair.appToken}
      assert.equal((await raw('/v1/request',{},body)).status,401)
      assert.equal((await raw('/v2/request',credentials,body)).status,404)
      assert.equal((await raw('/v1/request',{...credentials,origin:'http://localhost'},body)).status,403)
      for(const rejected of [{...body,scope:'team-b'},{...body,details:{...body.details,company:'Unapproved'}},
        {...body,approved:true},{...body,rows:[]},{...body,details:{...body.details,street:'PO Box 1'}}]){
        assert.equal((await raw('/v1/request',credentials,rejected)).status,400)
      }
      await assert.rejects(()=>post(http.port,pair.submitterToken,'request',body))
      await assert.rejects(()=>post(http.port,pair.appToken,'verify',{}))
      await assert.rejects(()=>staffClient(pair.appToken,'staff-r',undefined,http.port))
      assert.equal(snapshot.version,0)
      const first=await client.request(body)
      assert.equal(first.status,'needs_details')
      assert.equal(JSON.stringify(first).includes(fixture.details.company),false)
      const q=await staffClient(http.desk,'staff-r',undefined,http.port)
      assert.equal(q.rows[0].details?.company,fixture.details.company)
      service.pause()
      const unavailable=await raw('/v1/status',credentials,{ref:first.ref})
      assert.equal(unavailable.status,503)
      assert.equal(unavailable.headers.get('cache-control'),'private, no-store')
    }finally{await http.close()}
  })
})
