import { strict as assert } from 'node:assert'
import { spawnSync } from 'node:child_process'
import { readdirSync } from 'node:fs'
import path from 'node:path'

// Runs the real runner in a child process. `fetch` is replaced before the script
// loads, so no request can leave the machine. Each query is echoed for inspection.
const root = path.resolve(__dirname, '..', '..')
const runner = path.join(root, 'scripts', 'apply-prod-migrations.mjs')

const RECORDED_AS: Record<string, string> = {
  '20260801000000': '20260802231511',
  '20260801010000': '20260802231556',
  '20260801020000': '20260802231636',
  '20260803000000': '20260803192236',
}

const fileVersions = readdirSync(path.join(root, 'supabase', 'migrations'))
  .filter((f) => /^\d+_.*\.sql$/.test(f))
  .map((f) => f.split('_')[0])

const productionLedger = fileVersions.map((v) => RECORDED_AS[v] ?? v)

function run(ledger: string[], ...flags: string[]) {
  const stub = `
    const ledger = ${JSON.stringify(ledger.map((version) => ({ version })))};
    globalThis.fetch = async (_url, init) => {
      const { query } = JSON.parse(init.body);
      console.log('QUERY ' + JSON.stringify(query));
      const rows = query.startsWith('select version') ? ledger : [];
      return new Response(JSON.stringify(rows), { status: 200 });
    };`
  const result = spawnSync(
    process.execPath,
    ['--import', `data:text/javascript,${encodeURIComponent(stub)}`, runner, ...flags],
    {
      encoding: 'utf8',
      env: { ...process.env, SUPABASE_ACCESS_TOKEN: 'test-token', SUPABASE_PROJECT_REF: 'test-ref' },
    }
  )
  assert.equal(result.status, 0, result.stderr)
  const lines = result.stdout.split(/\r?\n/)
  return {
    output: lines.filter((l) => !l.startsWith('QUERY ')).join('\n'),
    queries: lines.filter((l) => l.startsWith('QUERY ')),
  }
}

describe('apply-prod-migrations', () => {
  for (const flags of [['--dry-run'], ['--backfill'], []]) {
    it(`treats the four renumbered migrations as applied (${flags[0] ?? 'apply'})`, () => {
      const { output, queries } = run(productionLedger, ...flags)
      assert.match(output, /No pending migrations/)
      // Ledger setup and ledger read only: nothing applied, nothing recorded.
      assert.equal(queries.length, 2)
    })
  }

  it('still lists a renumbered migration when neither version is recorded', () => {
    const ledger = productionLedger.filter((v) => v !== '20260802231556')
    const { output } = run(ledger, '--dry-run')
    assert.match(output, /1 pending migration/)
    assert.match(output, /would apply 20260801010000_order_dispatches\.sql/)
  })

  it('accepts the original file versions, as on a database this runner built', () => {
    assert.match(run(fileVersions, '--dry-run').output, /No pending migrations/)
  })

  it('still lists an ordinary migration that is not recorded', () => {
    const ledger = productionLedger.filter((v) => v !== '20260616000600')
    const { output } = run(ledger, '--dry-run')
    assert.match(output, /1 pending migration/)
    assert.match(output, /would apply 20260616000600_resource_permission_wildcard\.sql/)
  })
})
