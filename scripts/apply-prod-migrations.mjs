#!/usr/bin/env node
// Hosted inspection only. Production writes require a separate reviewed release.
import { inspect, project, historySQL } from './migrations/yls-plan.mjs'

async function main() {
  const args = process.argv.slice(2)
  if (args.length > 1 || (args.length && args[0] !== '--dry-run')) {
    throw Error('Only --dry-run is enabled. Automatic apply and backfill are disabled.')
  }
  const token = process.env.SUPABASE_ACCESS_TOKEN
  if (!token || process.env.SUPABASE_PROJECT_REF !== project) throw Error('Verify the YLS project and access')
  const result = await inspect(async sql => {
    if (sql !== historySQL) throw Error('Unexpected query')
    try {
      const response = await fetch('https://api.supabase.com/v1/projects/' + project + '/database/query', {
        method: 'POST', redirect: 'error', signal: AbortSignal.timeout(30000),
        headers: { Authorization: 'Bearer ' + token, 'Content-Type': 'application/json' },
        body: JSON.stringify({ query: sql, read_only: true }),
      })
      if (!response.ok) throw Error()
      return await response.json()
    } catch {
      throw Error('Cannot verify migration history. Check project access and the ledger.')
    }
  })
  console.log(JSON.stringify({ project, mode: 'inspection only', matched: result.before.length,
    pending: result.pending, nextPhase: result.next ?? null, versions: result.versions, planHash: result.planHash }, null, 2))
}

main().catch(error => {
  console.error(error.message)
  process.exitCode = 1
})
