import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { describe, it } from 'mocha'
import { creditResult, entryRequest } from '@/lib/admin/credit-contract'
import { reconcileCredits } from '@/lib/admin/credit-history'

const owner=randomUUID(), other=randomUUID()
const example=(number:number)=>Array.from({length:number},(_,i)=>({
  id:randomUUID(),user_id:owner,created_at:new Date(Date.UTC(2020,9,1)-i*1000).toISOString(),
  amount:0.01,type:'credit',description:'Fictional entry',balance_after:(number-i)/100,
  created_by:other,reference_id:'omit private references',
}))

describe('Staff account credits',()=>{
  for (const n of [0,1,49,50,51,999,1000]) {
    it('reconciles '+n+' entries before displaying at most 50',()=>{
      const rows=example(n)
      const value=reconcileCredits(owner,rows,n)
      assert.ok(value)
      assert.equal(value.balance,n/100)
      assert.equal(value.total,n)
      assert.equal(value.history.length,Math.min(n,50))
      assert.equal(value.userId,owner)
      assert.match(value.revision,/^[a-f0-9]{64}$/)
      assert.equal(value.revision,reconcileCredits(owner,structuredClone(rows),n)?.revision)
      assert.ok(creditResult.safeParse(value).success)
      assert.doesNotMatch(JSON.stringify(value),/created_by|reference_id|omit private/)
      if(n)assert.equal(value.history[0].id,rows[0].id)
    })
  }
  it('holds an unexplained starting balance, partial information and a broken earlier entry',()=>{
    const rows=example(51)
    for (const count of [null,undefined,0,50,52,51.2,'51',NaN]) {
      assert.equal(reconcileCredits(owner,rows,count),null)
    }
    assert.equal(reconcileCredits(owner,example(1001),1001),null)
    assert.equal(reconcileCredits(owner,example(1000),1001),null)
    assert.equal(reconcileCredits(owner,null,0),null)
    for(const invalid of [
      {id:rows[0].id}, {user_id:other}, {created_at:null}, {created_at:rows[0].created_at},
      {created_at:'2026-02-30T00:00:00Z'}, {created_at:'2000-01-01T00:00:00.0000001Z'},
      {amount:0},{amount:0.005},{amount:1e12},{type:'other'},{amount:-0.01},{balance_after:0.03},
    ]) {
      const damaged:unknown[]=structuredClone(rows)
      damaged[50]={...rows[50],...invalid}
      assert.equal(reconcileCredits(owner,damaged,51),null)
    }
    rows[29].balance_after+=0.01
    assert.equal(reconcileCredits(owner,rows,51),null)
    assert.equal(reconcileCredits(owner,example(3).reverse(),3),null)
  })
  it('checks future entries on the server without trusting the browser clock',()=>{
    const rows=example(1)
    rows[0].created_at=new Date(Date.now()+300000).toISOString()
    assert.equal(reconcileCredits(owner,rows,1),null)
    const original=reconcileCredits(owner,example(1),1)
    assert.ok(original)
    assert.ok(creditResult.safeParse({...original,history:[{...original.history[0],created_at:rows[0].created_at}]}).success)
  })
  it('orders by the actual instant down to microseconds and refuses ties across offsets',()=>{
    const rows=example(2)
    rows[0].created_at='2020-10-01T05:00:00.123456+05:00'
    rows[1].created_at='2020-10-01T00:00:00.123455Z'
    assert.equal(reconcileCredits(owner,rows,2)?.balance,0.02)
    rows[1].created_at='2020-10-01T00:00:00.123456+00:00'
    assert.equal(reconcileCredits(owner,rows,2),null)
    rows[1].created_at='2020-10-01T00:00:00.123457Z'
    assert.equal(reconcileCredits(owner,rows,2),null)
  })
  it('checks every signed value, including the rows outside the visible page',()=>{
    const rows=example(51)
    Object.assign(rows[50],{amount:0.1,balance_after:0.1})
    Object.assign(rows[49],{amount:0.2,balance_after:0.3})
    Object.assign(rows[48],{amount:-0.27,balance_after:0.03,type:'debit'})
    const original=reconcileCredits(owner,rows,51)
    assert.ok(original)
    assert.equal(original.balance,0.51)
    const revised=structuredClone(rows)
    revised[50].description='Different fictional entry'
    assert.notEqual(original.revision,reconcileCredits(owner,revised,51)?.revision)
    assert.notEqual(original.revision,reconcileCredits(other,rows.map(r=>({...r,user_id:other})),51)?.revision)
    rows[48].type='credit'
    assert.equal(reconcileCredits(owner,rows,51),null)
    for(const bad of [{total:49},{balance:0.52},{revision:null},{history:original.history.slice(1)},
      {history:original.history.map((v,i)=>i===1?{...v,created_at:'invalid'}:v)},
      {history:original.history.slice().reverse()},{history:original.history.map((v,i)=>i===20?{...v,amount:3}:v)}]){
      assert.equal(creditResult.safeParse({...original,...bad}).success,false)
    }
  })
  it('requires a specific reviewed history, exact cents and the documented signs',()=>{
    const input={type:'credit',amount:2.05,description:'Fictional',revision:'a'.repeat(64)}
    assert.ok(entryRequest.safeParse(input).success)
    for(const patch of [{amount:0},{amount:2.001},{amount:-2},{amount:1e8},{amount:NaN},{description:'   '},
      {type:'debit'},{type:'unknown'},{user_id:owner},{balance_after:0},{revision:undefined},{revision:'1'}]){
      assert.equal(entryRequest.safeParse({...input,...patch}).success,false)
    }
    for(const patch of [{type:'debit',amount:-0.01},{type:'adjustment',amount:-0.01},
      {type:'promotional'},{type:'refund_credit'}])assert.ok(entryRequest.safeParse({...input,...patch}).success)
  })
  for(const [file,label] of [
    ['credit-entries','checks the selected account, simultaneous updates and lost replies'],
    ['credit-screen','checks the latest reviewed balance and a changed session before showing entries'],
    ['account-notes','limits note and recovery receipts to verified staff and matching accounts'],
  ])it(label,function(){
    this.timeout(65000)
    const output=execFileSync(process.execPath,['-r','./tests/setup/register.js','tests/lib/admin/'+file+'.fixture.ts'],
      {encoding:'utf8',stdio:'pipe',windowsHide:true,timeout:58000})
    assert.ok(output.includes('Verified '+file+' locally'))
  })
})
