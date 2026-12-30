import { strict as assert } from 'node:assert'
import { spawn } from 'node:child_process'
import { randomUUID } from 'node:crypto'
import { existsSync, lstatSync, realpathSync, rmSync } from 'node:fs'
import { tmpdir } from 'node:os'
import { basename, dirname, resolve } from 'node:path'
import { createPafLedger, readPafLedger } from '@/lib/orders/paf-ledger'
import { fictionalYlsJob, type YlsPafJob } from '@/lib/orders/paf-simulation'
import { LocalCassSimulation } from '@/lib/orders/cass-simulation'
import { estimateValidationCents, pilotValidationPolicy } from '@/lib/orders/pilot-validation'

function example(ledger: string, label: string, rows: number) {
  const costCents = estimateValidationCents(rows)
  assert.ok(costCents)
  const job: YlsPafJob = {
    ...fictionalYlsJob('owner-' + label, 'team-' + label),
    service: 'cass', job: 'job-' + label, draft: 'draft-' + label,
    attempt: 'attempt-' + label, rows, costCents,
  }
  const ids = Array.from({ length: rows }, (_, i) => 'fictional-' + label + '-' + i)
  const restart = () => new LocalCassSimulation({ ledger, current: () => job, selected: () => ids })
  const summary = () => readPafLedger(ledger, [job.team, job.supplier, job.ownerRef]).billing.summary()
  const finish = () => {
    const guid = randomUUID()
    assert.ok(restart().uploaded(guid))
    assert.ok(restart().claimProcessing(guid))
    assert.ok(restart().confirm(guid))
    assert.ok(restart().claimDownload(guid))
    assert.ok(restart().save(guid, ids.slice().reverse()))
    assert.ok(restart().finish(guid))
    assert.equal(restart().finish(guid), false)
  }
  return { restart, finish, summary }
}

function worker(ledger: string, label: string, rows: number) {
  const env = Object.fromEntries(Object.entries(process.env).filter(([key]) =>
    /^(path|pathext|tmpdir|tmp|temp|windir|systemroot|comspec|localappdata)$/i.test(key)))
  const child = spawn(process.execPath, [
    '-r', './tests/setup/register.js', __filename, 'worker', ledger, label, String(rows),
  ], {
    env: { ...env, NODE_ENV: 'test' }, stdio: ['ignore', 'ignore', 'pipe', 'ipc'],
    timeout: 40000, windowsHide: true,
  })
  let success: boolean | undefined
  let ready!: () => void
  const loaded = new Promise<void>(resolve => { ready = resolve })
  const stopped = new Promise<void>((resolve, reject) => {
    child.on('message', message => {
      if (message === 'ready') ready()
      else if (typeof message === 'boolean') success = message
    })
    child.once('error', reject)
    child.once('close', code => {
      ready()
      if (code !== 0 || success === undefined) return reject(Error('Fictional reservation worker failed'))
      resolve()
    })
  })
  child.stderr?.resume()
  return {
    loaded, stopped, send() { if (child.connected) child.send('start') },
    result() { assert.equal(typeof success, 'boolean'); return success! },
  }
}

async function compete(ledger: string, rows: number) {
  const workers = ['north', 'south'].map(label => worker(ledger, label, rows))
  const finished = Promise.allSettled(workers.map(w => w.stopped))
  await Promise.all(workers.map(w => w.loaded))
  workers.forEach(w => w.send())
  assert.deepEqual((await finished).map(result => result.status), ['fulfilled', 'fulfilled'])
  return workers.map(w => w.result())
}

function cleanup(ledger: string) {
  assert.match(basename(ledger), /^yls-paf-sim-[A-Za-z0-9]{6}$/)
  const temp = realpathSync(tmpdir())
  assert.equal(dirname(ledger), resolve(tmpdir()))
  for (const location of [ledger, ledger + '.checkpoints']) {
    const path = realpathSync(location)
    assert.equal(dirname(path), temp)
    assert.equal(basename(path), basename(location))
    assert.ok(lstatSync(location).isDirectory())
    rmSync(path, { recursive: true, maxRetries: 3 })
    assert.equal(existsSync(path), false)
  }
}

async function race(seed: number[], rows: number, spent: number) {
  const ledger = createPafLedger()
  try {
    for (const [i, count] of seed.entries()) {
      const initial = example(ledger, 'initial-' + i, count)
      assert.ok(initial.restart().start())
      initial.finish()
    }
    const contenders = ['north', 'south'].map(label => example(ledger, label, rows))
    const before = contenders[0].summary()
    assert.equal(before.reservations, seed.length)
    assert.equal(before.spentCents, spent - estimateValidationCents(rows)!)
    const answers = await compete(ledger, rows)
    assert.equal(answers.filter(Boolean).length, 1)
    const winner = contenders[answers.indexOf(true)], loser = contenders[answers.indexOf(false)]
    // Both workers have exited. The only saved evidence is the original
    // reservation and checkpoint. A replay cannot advance either job.
    const held = winner.summary()
    assert.deepEqual(held, {
      ...before, unresolved: true, reservations: seed.length + 1, attempts: seed.length + 1,
      spentCents: spent, remainingCents: 2000 - spent,
    })
    assert.equal(winner.restart().start(), false)
    assert.equal(loser.restart().start(), false)
    assert.equal(loser.restart().uploaded(randomUUID()), false)
    assert.deepEqual(winner.summary(), held)
    winner.finish()
    const total = seed.length + 1
    const final = {
      ...held, unresolved: false, processingClaims: total, downloadClaims: total,
      settlements: total, feeCents: 0, creditCents: 0,
    }
    assert.deepEqual(winner.summary(), final)
    assert.deepEqual(await compete(ledger, rows), [false, false])
    assert.equal(example(ledger, 'fresh', 10).restart().start(), false)
    assert.deepEqual(loser.summary(), final)
  } finally {
    cleanup(ledger)
  }
}

async function run() {
  assert.ok(!pilotValidationPolicy.pilotOpen && !pilotValidationPolicy.paidValidation &&
    !pilotValidationPolicy.freeMonthStarted)
  assert.equal(pilotValidationPolicy.maxBatches, 5)
  assert.equal(pilotValidationPolicy.budgetCents, 2000)
  if (process.argv[2] === 'worker') {
    const [root, label, quantity] = process.argv.slice(3)
    if (!process.send || !process.connected || !['north', 'south'].includes(label)) throw Error('No local coordinator')
    const operation = example(root, label, Number(quantity))
    process.once('message', message => {
      assert.equal(message, 'start')
      const accepted = operation.restart().start()
      process.send!(accepted, () => process.disconnect())
    })
    process.send('ready')
    return
  }
  assert.deepEqual([1000, 199, 999, 10].map(estimateValidationCents), [600, 400, 400, 100])
  await race([1000, 1000, 199], 999, 2000)
  await race([10, 10, 10, 10], 10, 500)
  console.log('Verified two budget races, worker restarts and zero charges')
}
run().catch(error => { console.error(error); process.exitCode = 1 })
