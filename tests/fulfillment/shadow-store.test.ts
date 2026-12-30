import { strict as assert } from 'node:assert'
import { mkdir, mkdtemp, readdir, readFile, rm, stat, unlink, writeFile } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join } from 'node:path'
import { afterEach, beforeEach, describe, it } from 'mocha'
import { ZodError } from 'zod'
import { loadEvidence, validateEvidence } from '@/lib/fulfillment/shadow-evidence'
import { digest, ShadowConflict, ShadowDenied } from '@/lib/fulfillment/shadow-review'
import { shadowHistory } from '@/lib/fulfillment/shadow-store'
import { fictionalBundle, fictionalEvidence } from './shadow-data.fixture'

describe('shadow proof evidence', () => {
  it('binds previews, private art and the approved list to one proof set', () => {
    const { data, reference, startedAt } = fictionalBundle()
    const json = JSON.stringify(data)
    const verify = () => validateEvidence(json, JSON.stringify(reference), startedAt)
    assert.equal(verify().fingerprint, digest(JSON.stringify(reference)))
    assert.throws(() => validateEvidence(json + ' ', JSON.stringify(reference), startedAt), /Incomplete/)
    for (const field of ['original', 'approvedCsv'] as const) {
      const saved = reference[field]
      reference[field] = 'different'
      assert.throws(verify, /Inconsistent/)
      reference[field] = saved
    }
    reference.variants.offer = reference.variants.zip
    assert.throws(verify, /Inconsistent/)
    reference.expected = ''
    assert.throws(verify, /Incomplete/)
  })

  it('rejects a substituted expected merge even when the matched proof is unchanged', () => {
    const { data, reference, startedAt } = fictionalBundle()
    const changed = { ...reference, expected:reference.variants.zip }
    assert.throws(() => validateEvidence(JSON.stringify(data), JSON.stringify(changed), startedAt), /Incomplete/)
    data.expected[1] = 'data:image/png;base64,iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAQAAAC1HAwCAAAAC0lEQVR42mNgYAAAAAMAASsJTYQAAAAASUVORK5CYII='
    const json = JSON.stringify(data)
    reference.fixturesSha256 = digest(json)
    assert.throws(() => validateEvidence(json, JSON.stringify(reference), startedAt), /Incomplete/)
  })

  it('rejects repeated proofs, missing measurements, nonfinite locations and conflicting grades even with a fresh checksum', () => {
    const { data, reference, startedAt } = fictionalBundle()
    const verify = () => {
      const json = JSON.stringify(data)
      return validateEvidence(json, JSON.stringify({ ...reference, fixturesSha256:digest(json) }), startedAt)
    }
    const { match, offer, zip, minor } = data.variants
    delete match.comparison.pixelEvidence
    assert.throws(verify, /Inconsistent/)
    match.comparison.pixelEvidence = { total:0, peak:0, critical:false }
    minor.comparison.grade = 'A'
    assert.throws(verify, /Inconsistent/)
    minor.comparison.grade = 'B'
    const issue = minor.comparison.issues[0]
    const location = issue.location
    for (const coordinate of ['Infinity', 'NaN']) {
      issue.location = 'Pixels (' + coordinate + ', 3 pt)'
      assert.throws(verify, /Inconsistent/)
    }
    issue.location = location
    issue.severity = 'D'
    assert.throws(verify, /Inconsistent/)
    issue.severity = 'B'
    assert.equal(verify().data.variants.minor.comparison.grade, 'B')
    reference.variants.offer = reference.variants.zip
    offer.comparison.proofSha256 = zip.comparison.proofSha256
    assert.throws(verify, /Inconsistent/)
  })

  it('rejects invalid previews, unexpected private fields and unreadable JSON', () => {
    const { data, reference, startedAt } = fictionalBundle()
    const verify = (value:unknown) => validateEvidence(JSON.stringify(value), JSON.stringify(reference), startedAt)
    assert.throws(() => verify({ ...data, approvedCsv:reference.approvedCsv }), ZodError)
    assert.throws(() => verify({ ...data, original:['https://example.invalid', ''] }), ZodError)
    data.variants.failed.pages.push(data.original[0])
    assert.throws(() => verify(data), ZodError)
    assert.throws(() => validateEvidence('{', JSON.stringify(reference), startedAt), SyntaxError)
  })
})

describe('local shadow review files', () => {
  const evidence = fictionalEvidence()
  const reviewer = { actor:'staff-123456789abc', role:'super_admin' } as const
  const pause = { reviewer, command:{ version:0, evidence:evidence.fingerprint,
    action:{ type:'pause', reason:'Check an incoming revision' } } } as const
  const resume = { reviewer, command:{ version:1, evidence:evidence.fingerprint,
    action:{ type:'resume', reason:'Revision checked' } } } as const
  const prefix = join(tmpdir(), 'yls-shadow-')
  let directory:string
  let history:string
  let first:string
  let second:string
  beforeEach(async () => {
    directory = await mkdtemp(prefix)
    history = join(directory, 'yls-shadow-history')
    first = join(history, '00000001.json')
    second = join(history, '00000002.json')
  })
  afterEach(async () => {
    assert.ok(directory.startsWith(prefix) && directory.length > prefix.length)
    await rm(directory, { recursive:true, maxRetries:3 })
  })

  it('reads the matching pair from disk, uses its timestamp and rejects changed or missing material', async () => {
    const { data, reference } = fictionalBundle()
    const fixtures = join(directory, 'yls-shadow-fixtures.json')
    const source = join(directory, 'yls-shadow-reference.json')
    await writeFile(fixtures, JSON.stringify(data))
    await assert.rejects(loadEvidence(directory), { code:'ENOENT' })
    await writeFile(source, JSON.stringify(reference))
    const loaded = await loadEvidence(directory)
    assert.deepEqual(loaded, { ...evidence, startedAt:(await stat(fixtures)).mtime.toISOString() })
    await writeFile(fixtures, JSON.stringify(data) + ' ')
    await assert.rejects(loadEvidence(directory), /Incomplete/)
    await assert.rejects(loadEvidence(source), /Invalid local evidence directory/)
  })

  it('refuses a directory in place of a proof file or a file in place of history', async () => {
    const { reference } = fictionalBundle()
    await writeFile(join(directory, 'yls-shadow-reference.json'), JSON.stringify(reference))
    await mkdir(join(directory, 'yls-shadow-fixtures.json'))
    await assert.rejects(loadEvidence(directory), /Invalid proof bundle/)
    await writeFile(history, '')
    await assert.rejects(shadowHistory(directory, evidence), /Invalid history directory/)
  })

  it('starts without writing and replays both edits with the original review deadlines', async () => {
    const initial = await shadowHistory(directory, evidence)
    assert.equal(initial.version, 0)
    assert.deepEqual(await readdir(directory), [])
    const paused = await shadowHistory(directory, evidence, pause)
    assert.equal(paused.paused, true)
    const firstBytes = await readFile(first, 'utf8')
    const refreshed = { ...evidence, startedAt:'2026-12-18T12:00:00.000Z' }
    const resumed = await shadowHistory(directory, refreshed, resume)
    assert.equal(resumed.paused, false)
    assert.equal(resumed.version, 2)
    assert.deepEqual(resumed.cases, initial.cases)
    assert.deepEqual(await shadowHistory(directory, refreshed), resumed)
    assert.equal(await readFile(first, 'utf8'), firstBytes)
    assert.equal(JSON.parse(await readFile(second, 'utf8')).entry.previous, JSON.parse(firstBytes).digest)
    assert.doesNotMatch(firstBytes, /data:image|approvedCsv|Sample Recipient/)
  })

  it('saves one of two concurrent edits for the same version and never overwrites it', async () => {
    await shadowHistory(directory, evidence, pause)
    const results = await Promise.allSettled(['staff-111111111111', 'staff-222222222222'].map(actor =>
      shadowHistory(directory, evidence, { ...resume, reviewer:{ ...reviewer, actor } })))
    const winner = results.find(result => result.status === 'fulfilled')
    const loser = results.find(result => result.status === 'rejected')
    assert.ok(winner?.status === 'fulfilled')
    assert.ok(loser?.status === 'rejected' && loser.reason instanceof ShadowConflict)
    const stored = await shadowHistory(directory, evidence)
    assert.deepEqual(stored, winner.value)
    assert.equal(stored.events.length, 2)
    assert.deepEqual((await readdir(history)).sort(), ['00000001.json', '00000002.json'])
    await assert.rejects(shadowHistory(directory, evidence, resume), ShadowConflict)
    assert.deepEqual(await shadowHistory(directory, evidence), stored)
  })

  it('rejects changed evidence, invalid reviewer identities and forbidden edits before appending history', async () => {
    const saved = await shadowHistory(directory, evidence, pause)
    const other = { ...evidence, fingerprint:digest('another proof set') }
    await assert.rejects(shadowHistory(directory, other), /History mismatch/)
    await assert.rejects(shadowHistory(directory, evidence, {
      ...resume, command:{ ...resume.command, evidence:other.fingerprint },
    }), ShadowConflict)
    await assert.rejects(shadowHistory(directory, evidence, {
      ...resume, reviewer:{ ...reviewer, actor:'unknown' },
    }), ZodError)
    await assert.rejects(shadowHistory(directory, evidence, {
      ...resume, reviewer:{ ...reviewer, role:'admin' },
    }), ShadowDenied)
    assert.deepEqual(await shadowHistory(directory, evidence), saved)
    assert.deepEqual(await readdir(history), ['00000001.json'])
  })

  it('stops replay or further edits on a changed or partial record', async () => {
    await shadowHistory(directory, evidence, pause)
    const record = JSON.parse(await readFile(first, 'utf8'))
    record.entry.command.action.reason = 'Changed after review'
    await writeFile(first, JSON.stringify(record))
    await assert.rejects(shadowHistory(directory, evidence), /History mismatch/)
    await assert.rejects(shadowHistory(directory, evidence, resume), /History mismatch/)
    await writeFile(first, '{')
    await assert.rejects(shadowHistory(directory, evidence), SyntaxError)
    await writeFile(first, ' '.repeat(50001))
    await assert.rejects(shadowHistory(directory, evidence), /Invalid history file/)
    assert.deepEqual(await readdir(history), ['00000001.json'])
  })

  it('refuses changes to the previous digest or review start even when the last digest is recomputed', async () => {
    await shadowHistory(directory, evidence, pause)
    await shadowHistory(directory, evidence, resume)
    const { entry } = JSON.parse(await readFile(second, 'utf8'))
    const replace = (value:unknown) => writeFile(second, JSON.stringify({ entry:value, digest:digest(JSON.stringify(value)) }))
    await replace({ ...entry, previous:digest('another record') })
    await assert.rejects(shadowHistory(directory, evidence), /History mismatch/)
    await replace({ ...entry, startedAt:'2026-12-19T00:00:00.000Z' })
    await assert.rejects(shadowHistory(directory, evidence), /Review period changed/)
  })

  it('keeps a gap closed instead of treating missing history as a new review', async () => {
    await mkdir(history)
    await writeFile(second, '{}')
    await assert.rejects(shadowHistory(directory, evidence), /Gap in review history/)
    await assert.rejects(shadowHistory(directory, evidence, pause), /Gap in review history/)
    assert.deepEqual(await readdir(history), ['00000002.json'])
  })

  it('does not lose the emergency stop when the final history record disappears', async () => {
    await shadowHistory(directory, evidence, pause)
    await unlink(first)
    await assert.rejects(shadowHistory(directory,evidence), /Incomplete review history/)
    await assert.rejects(shadowHistory(directory,evidence,pause), ShadowConflict)
  })

  it('commits one last batch under contention and keeps backup notes on the same review history',async()=>{
    const check=(version:number,scenario:'threshold'|'normal'|'large'|'extra'|'lost')=>({
      reviewer,command:{version,evidence:evidence.fingerprint,action:{type:'simulateValidation' as const,scenario}},
    })
    const initial=await shadowHistory(directory,evidence)
    const item=initial.cases.find(c=>c.id==='YLS-1039')!
    await shadowHistory(directory,evidence,{
      reviewer:{...reviewer,role:'backup'},command:{version:0,evidence:evidence.fingerprint,
        action:{type:'note',job:item.id,revision:1,proof:item.revisions[0].comparison.proofSha256,reason:'Check payment.'}},
    })
    await shadowHistory(directory,evidence,check(1,'threshold'))
    await shadowHistory(directory,evidence,check(2,'normal'))
    await shadowHistory(directory,evidence,check(3,'large'))
    await shadowHistory(directory,evidence,check(4,'extra'))
    const results=await Promise.allSettled([shadowHistory(directory,evidence,check(5,'lost')),
      shadowHistory(directory,evidence,check(5,'lost'))])
    assert.equal(results.filter(r=>r.status==='fulfilled').length,1)
    const final=await shadowHistory(directory,evidence)
    assert.equal(final.events[0].details,'Check payment.')
    assert.equal(final.validation?.length,5)
    assert.equal(final.validation?.reduce((sum,entry)=>sum+(entry.costCents??0),0),2000)
  })

  it('rejects a missing or altered receipt and a rewritten last action even with a new digest', async () => {
    await shadowHistory(directory, evidence, pause)
    const original=await readFile(first,'utf8')
    const {entry}=JSON.parse(original)
    entry.command.action.reason='Changed after the decision'
    await writeFile(first,JSON.stringify({entry,digest:digest(JSON.stringify(entry))}))
    await assert.rejects(shadowHistory(directory,evidence), /Review receipt mismatch/)
    await writeFile(first,original)
    const receipt=join(directory,'yls-shadow-receipts','00000001.json')
    await writeFile(receipt,digest('changed'))
    await assert.rejects(shadowHistory(directory,evidence), /Review receipt mismatch/)
    await unlink(receipt)
    await assert.rejects(shadowHistory(directory,evidence,resume), /Incomplete review history/)
  })
})
