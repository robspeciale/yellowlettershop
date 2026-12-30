import { strict as assert } from 'node:assert'
import { describe, it } from 'mocha'
import { verifyStatement } from '@/lib/orders/validation-statement'
import { day, epoch, statementFixture } from './validation-fixture'

describe('Tessaras CASS simulation statement at the YLS boundary',()=>{
  it('checks a partial unordered subset without converting the uncovered rows into a purchase',()=>{
    const {context,proof,issue,publicKey} = statementFixture(3)
    proof.rows = proof.rows.slice(0,2).reverse()
    assert.deepEqual([...verifyStatement(issue(),publicKey,context,epoch)!.keys()].sort(),['row-0','row-1'])
  })

  for (const [field,value] of Object.entries({
    v:2, issuer:'other', audience:'other', team:'team-b', owner:'owner-b', draft:'draft-b',
    revision:2, challenge:'request-b', mailAt:epoch+90_000, service:'NCOALink',
    source:'melissa', link:'other', paid:true, issuedAt:epoch+1, valid:true,
  })) it('denies mismatched or untrusted '+field,()=>{
    const {context,proof,issue,publicKey} = statementFixture()
    assert.equal(verifyStatement(issue({...proof,[field]:value}),publicKey,context,epoch),null)
  })

  for (const [field,value] of Object.entries({
    ref:'unknown',revision:3,zip4:false,validatedAt:epoch+1,validUntil:epoch+60_000,
    address:'private',status:'paid',exclusion:'none',
  })) it('holds the whole job for unsafe row '+field,()=>{
    const {context,proof,issue,publicKey} = statementFixture()
    const rows = [{...proof.rows[0],[field]:value},proof.rows[1]]
    assert.equal(verifyStatement(issue({...proof,rows}),publicKey,context,epoch),null)
  })

  it('enforces a one-minute challenge lifetime and exclusive mailing age',()=>{
    const {context,proof,issue,publicKey} = statementFixture()
    const check = (now=epoch)=>verifyStatement(issue(),publicKey,context,now)
    assert(check(epoch+59_999))
    assert.equal(check(epoch+60_000),null)
    proof.rows[0].validatedAt = proof.mailAt-day+1
    assert(check())
    proof.rows[0].validatedAt--
    assert.equal(check(),null)
    proof.rows[0].validatedAt = epoch
    proof.rows[0].validUntil = proof.mailAt+1
    assert(check())
    proof.rows[0].validUntil--
    assert.equal(check(),null)
    proof.rows[0].validUntil = proof.mailAt+1
    context.mailAt = proof.mailAt = epoch-1
    assert.equal(check(),null)
  })

  it('rejects duplicate and excess recipient references',()=>{
    const {context,proof,issue,publicKey} = statementFixture()
    for (const rows of [[proof.rows[1],proof.rows[1]],Array(1001).fill(proof.rows[0])]) {
      assert.equal(verifyStatement(issue({...proof,rows}),publicKey,context,epoch),null)
    }
    context.rows[1] = context.rows[0]
    assert.equal(verifyStatement(issue(),publicKey,context,epoch),null)
  })

  it('requires the exact signed mapping even for uncovered rows',()=>{
    const {context,proof,issue,publicKey} = statementFixture(3)
    proof.rows = proof.rows.slice(0,1)
    const [first,second,last] = proof.selection
    for(const selection of [undefined,[],[first,second],[first,second,last,last],
      [first,second,second],[first,second,{...last,revision:5}],[first,second,{...last,ref:'new'}],
      [first,second,{...last,zip4:true}]]) {
      assert.equal(verifyStatement(issue({...proof,selection}),publicKey,context,epoch),null)
    }
    proof.selection.reverse()
    assert.equal(verifyStatement(issue(),publicKey,context,epoch)?.size,1)
    proof.rows = []
    assert.equal(verifyStatement(issue(),publicKey,context,epoch)?.size,0)
    context.rows[2].revision++
    assert.equal(verifyStatement(issue(),publicKey,context,epoch),null)
  })

  it('checks detached signatures and rejects substitution of the trusted key',()=>{
    const {context,proof,issue,publicKey} = statementFixture()
    const signed = issue()
    assert.equal(verifyStatement(signed,statementFixture().publicKey,context,epoch),null)
    assert.equal(verifyStatement({...signed,signature:signed.signature+'='},publicKey,context,epoch),null)
    proof.rows[1].validatedAt--
    assert.equal(verifyStatement(signed,publicKey,context,epoch),null)
  })
})
