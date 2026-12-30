import { strict as assert } from 'node:assert'
import { fork, type ChildProcess, type ForkOptions } from 'node:child_process'
import { resolve } from 'node:path'
import { LocalCassSimulation } from '../lib/orders/cass-simulation'
import { readPafLedger } from '../lib/orders/paf-ledger'
import { createPafLedger, fictionalYlsJob } from '../lib/orders/paf-simulation'

// Run with node -r ./tests/setup/register.js scripts/verify-billing-races.ts
const job = fictionalYlsJob()
job.service = 'cass'
const ids = Array.from({ length: job.rows }, (_, i) => 'row-' + i)
const guid = '00000000-0000-4000-a000-000000000001'
const steps = ['start', 'uploaded', 'claimProcessing', 'confirm', 'claimDownload', 'save', 'finish'] as const
type Step = typeof steps[number]

function prepare(ledger: string, step: Step) {
  const simulation = new LocalCassSimulation({ ledger, current: () => job, selected: () => ids })
  const operations = {
    start: () => simulation.start(),
    uploaded: () => simulation.uploaded(guid),
    claimProcessing: () => simulation.claimProcessing(guid),
    confirm: () => simulation.confirm(guid),
    claimDownload: () => simulation.claimDownload(guid),
    save: () => simulation.save(guid, ids),
    finish: () => simulation.finish(guid),
  }
  // Every previous holder exited. Resuming must never grant any earlier claim again.
  for (const earlier of steps) {
    if (earlier === step) break
    assert.equal(operations[earlier](), false)
  }
  return operations[step]
}

class RaceError extends Error {}

function race(ledger: string, step: Step) {
  const env: NodeJS.ProcessEnv = { NODE_ENV: 'test' }
  for (const key of ['PATH', 'SystemRoot', 'ComSpec', 'TEMP', 'TMP', 'WINDIR', 'TMPDIR']) {
    if (process.env[key]) env[key] = process.env[key]
  }
  const options: ForkOptions & { windowsHide: boolean } = {
    env, windowsHide: true, stdio: ['ignore', 'ignore', 'ignore', 'ipc'],
    execArgv: ['-r', resolve(__dirname, '../tests/setup/register.js')],
  }

  return new Promise<number>((resolveRace, reject) => {
    const children = new Set<ChildProcess>()
    let ready = 0
    let winners = 0
    let failed = false
    const timer = setTimeout(fail, 90_000)
    function fail() {
      if (failed) return
      failed = true
      clearTimeout(timer)
      for (const child of children) if (child.exitCode === null) child.kill()
      reject(new RaceError('Local billing worker failed at ' + step))
    }
    try {
      for (let i = 0; i < 2; i++) {
        const child = fork(__filename, ['worker', step], options)
        children.add(child)
        child.once('error', fail)
        child.once('message', message => {
          if (failed || message !== 'ready') return fail()
          if (++ready === 2) {
            for (const peer of children) peer.send('go', error => { if (error) fail() })
          }
        })
        child.once('exit', code => {
          children.delete(child)
          if (ready !== 2 || (code !== 0 && code !== 2)) return fail()
          if (code === 0) winners++
          if (!children.size) {
            clearTimeout(timer)
            resolveRace(winners)
          }
        })
        child.send(ledger, error => { if (error) fail() })
      }
    } catch {
      fail()
    }
  })
}

async function main() {
  const ledger = createPafLedger()
  const summary = () => readPafLedger(ledger, [job.team, job.supplier, job.ownerRef]).billing.summary()
  for (const step of steps) {
    assert.equal(await race(ledger, step), 1, 'Expected one winner at ' + step)
    const result = summary()
    assert.equal(result.reservations, 1)
    assert.equal(result.attempts, 1)
    assert.equal(result.spentCents, job.costCents)
    assert.equal(result.feeCents, 0)
    assert.equal(result.creditCents, 0)
    assert.equal(result.settlements, step === 'finish' ? 1 : 0)
    assert.equal(result.unresolved, step !== 'finish')
  }
  assert.equal(await race(ledger, 'finish'), 0, 'Duplicate completion after restart')
  const final = summary()
  assert.equal(final.processingClaims, 1)
  assert.equal(final.downloadClaims, 1)
  assert.equal(final.settlements, 1)
  assert.equal(final.spentCents, job.costCents)
  console.log('PASS seven two-process races, restart after each step and duplicate completion')
}

if (process.env.NODE_ENV === 'production') throw Error('Local simulation only.')
if (process.argv[2] === 'worker' && process.send) {
  process.once('message', (ledger: unknown) => {
    const step = steps.find(value => value === process.argv[3])
    if (typeof ledger !== 'string' || !step) throw Error('Missing local fixture')
    const run = prepare(ledger, step)
    process.once('message', (signal: unknown) => {
      assert.equal(signal, 'go')
      const result = run()
      assert.equal(typeof result, 'boolean')
      process.exitCode = result ? 0 : 2
      process.disconnect()
    })
    process.send!('ready')
  })
} else if (require.main === module) {
  main().catch(error => {
    console.error(error instanceof RaceError || error instanceof assert.AssertionError ? error.message : 'Local race check failed')
    process.exitCode = 1
  })
}
