// This entry point runs in a child process. No application endpoint imports it.
import { strict as assert } from 'node:assert'
import { register } from 'tsconfig-paths'

async function run() {
  const [scenario = 'yellow-letter', ...extra] = process.argv.slice(2)
  assert.equal(extra.length, 0, 'Specify one local order scenario')
  let externalRequests = 0
  global.fetch = async () => { externalRequests++; throw Error('Network disabled in fixture') }
  register({ baseUrl:process.cwd(), paths:{ '@/*':['./*'], 'server-only':['node_modules/next/dist/compiled/server-only/empty.js'] } })

  // Only explicit regression cases may load the postcard price and service substitutes.
  if (['approve','reject','reject-proof','saved','upload','legacy-upload','reuse'].includes(scenario)) {
    const { runPostcardRegression } = await import('./postcard-checkout.fixture')
    return runPostcardRegression()
  }
  const { checkLetter } = await import('./yellow-letter-sample')
  const report = await checkLetter(scenario)
  assert.equal(externalRequests, 0)
  console.log(JSON.stringify({ ...report, externalRequests }))
}

run().catch(error => { console.error(error); process.exitCode = 1 })
