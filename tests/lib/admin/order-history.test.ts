import { strict as assert } from 'node:assert'
import { execFileSync } from 'node:child_process'
import { describe, it } from 'mocha'
import { filtersSchema, accountResult, detailResult, listing } from '@/lib/admin/history-contract'
import { account, other, person, purchase, row } from './history-example'

describe('Staff order history',()=>{
  for (const [label,file] of [
    ['checks staff access and current production evidence across all reads','order-history.fixture'],
    ['keeps the current profile, totals and history private between renders','order-history-screen.fixture'],
    ['holds unconfirmed refunds across account and navigation changes','order-action-screen.fixture'],
    ['keeps unlinked payments and interrupted account actions under review','staff-session.fixture'],
  ]) {
    it(label,function() {
      this.timeout(65000)
      const result=execFileSync(process.execPath,['-r','./tests/setup/register.js','tests/lib/admin/'+file+'.ts'],
        {encoding:'utf8',stdio:'pipe',windowsHide:true,timeout:58000})
      assert.match(result,/Verified staff history/)
    })
  }
  it('blocks role and status overrides, unknown sorts and inconsistent date ranges',()=>{
    for (const bad of [{role:'admin'},{userId:'invalid'},{status:'delivered'},{limit:'-2'},{sortBy:'payment'},
      {dateFrom:'2026-12-15T03:00:00-04:00',dateTo:'2026-12-15T06:00:00Z'}]) {
      assert.equal(filtersSchema.safeParse(bad).success,false)
    }
    assert.equal(filtersSchema.safeParse({status:'shipped',limit:'100',page:'25'}).success,true)
  })
  it('conceals mismatched contacts, payment rows, partial pages and raw audit values',()=>{
    const page={orders:[{...row,user_profiles:person}],page:1,limit:25,total:1}
    assert.ok(listing.safeParse(page).success)
    assert.equal(listing.safeParse({...page,total:2}).success,false)
    assert.equal(listing.safeParse({...page,orders:[{...row,user_profiles:{...person,user_id:other}}]}).success,false)
    assert.equal(detailResult.safeParse({data:{...purchase,order:{...row,total_cost:2.505}}}).success,false)
    assert.equal(detailResult.safeParse({data:{...purchase,timeline:[{...purchase.timeline[0],new_value:{}}]}}).success,false)
    assert.equal(accountResult.safeParse({data:{...account,payments:[{...account.payments[0],orderId:other}]}}).success,false)
    assert.equal(accountResult.safeParse({data:{...account,payments:[...account.payments,...account.payments]}}).success,false)
  })
})
