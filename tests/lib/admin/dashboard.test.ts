import {strict as assert} from 'node:assert'
import {execFileSync} from 'node:child_process'
import {describe,it} from 'mocha'
import {analyticsResult,countResult,dashboardQuery,serviceResult} from '@/lib/admin/dashboard-contract'
import {counted,report,service} from './dashboard-example'

describe('Private staff status and recorded amounts',()=>{
  for (const [name,filename] of [
    ['checks the access guard and the real query projection without provider traffic','dashboard.fixture'],
    ['clears delayed results and distinguishes incomplete readings on the staff pages','dashboard-screen.fixture'],
  ]) {
    it(name,function(){
      this.timeout(65000)
      const result=execFileSync(process.execPath,['-r','./tests/setup/register.js','tests/lib/admin/'+filename+'.ts'],
        {encoding:'utf8',stdio:'pipe',windowsHide:true,timeout:58000})
      assert.match(result,/Verified staff dashboard/)
    })
  }
  it('accepts only known service checks and exact nonnegative counts',()=>{
    assert.ok(serviceResult.safeParse({data:service}).success)
    const timed={...service,checkedAt:'2026-12-29T09:28:34.197Z'}
    assert.ok(serviceResult.safeParse({data:timed}).success)
    assert.equal(serviceResult.safeParse({data:{...timed,total:197}}).success,false)
    assert.equal(countResult.safeParse({data:{...counted,revenue:197}}).success,false)
    assert.ok(countResult.safeParse({data:counted}).success)
    for (const row of [1,2]) {
      const changed=structuredClone(service)
      changed.services[row].status='healthy'
      assert.equal(serviceResult.safeParse({data:changed}).success,false)
    }
    for (const value of [-1,0,5,5.5,Infinity]) {
      const changed=structuredClone(counted)
      changed.metrics.orders.total=value
      assert.equal(countResult.safeParse({data:changed}).success,false)
    }
    assert.ok(countResult.safeParse({data:{...counted,metrics:{...counted.metrics,
      orders:{total:0,thisMonth:0,lastMonth:0},users:{total:null,thisMonth:null,lastMonth:null}}}}).success)
  })
  it('does not count more captured orders than the recorded total, or report impossible amounts',()=>{
    const impossible=report(7)
    impossible.metrics.orders={total:0,thisMonth:0,lastMonth:0}
    assert.equal(analyticsResult.safeParse({data:impossible}).success,false)
    assert.equal(counted.metrics.orders.total,1001)
    for (const change of [
      {revenue:{total:197,thisMonth:197,lastMonth:1}},
      {averageOrderValue:0},{topCustomers:[]},
      {topCustomers:[{...report(7).payments.topCustomers[0],totalSpent:200}]},
    ]) {
      const changed=report(7)
      assert.ok(analyticsResult.safeParse({data:changed}).success)
      Object.assign(changed.payments,change)
      assert.equal(analyticsResult.safeParse({data:changed}).success,false)
    }
  })
  it('rejects a substituted customer, incomplete time series and unsupported filters',()=>{
    for(const days of [7,30,90,365]){
      const data=report(days)
      assert.ok(analyticsResult.safeParse({data}).success)
      const copy=structuredClone(data)
      copy.payments.topCustomers.push(copy.payments.topCustomers[0])
      assert.equal(analyticsResult.safeParse({data:copy}).success,false)
      data.payments.timeline[0].date=data.payments.timeline[1].date
      assert.equal(analyticsResult.safeParse({data}).success,false)
    }
    for (const q of [{view:'counts',days:'1'},{view:'other'},{userId:'foreign'},
      ...['-1','0','366','90days','7.5','+30'].map(days=>({days}))]) {
      assert.equal(dashboardQuery.safeParse(q).success,false)
    }
  })
})
