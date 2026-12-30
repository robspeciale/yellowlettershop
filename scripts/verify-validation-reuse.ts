import { createPublicKey } from 'node:crypto'
import { readFileSync } from 'node:fs'
import { z } from 'zod'
import {
  coverage, expectedSelection, unavailable, verifyStatement, type Coverage,
} from '@/lib/orders/validation-statement'

// Local, one-shot contract test only. The harness, not a customer, supplies
// the public fixture key and YLS's independently established mapping.
const input = z.object({
  now:z.number().int().safe(), context:expectedSelection,
  statement:z.unknown(),
  publicKey:z.string().max(256).regex(/^-----BEGIN PUBLIC KEY-----\r?\n[A-Za-z0-9+/=]+\r?\n-----END PUBLIC KEY-----\r?\n?$/),
}).strict()

function run(value:unknown):Coverage {
  try {
    if (process.env.NODE_ENV !== 'test') return unavailable()
    const data = input.parse(value)
    const proof = verifyStatement(data.statement,createPublicKey(data.publicKey),data.context,data.now)
    return proof ? coverage(data.context.rows.length,proof.size) : unavailable()
  } catch {
    return unavailable()
  }
}

let decision:Coverage | Coverage[]
try {
  const value:unknown = JSON.parse(readFileSync(0,'utf8'))
  decision = Array.isArray(value) ? value.map(run) : run(value)
} catch {
  // Never echo a malformed statement, key, command or payload.
  decision = unavailable()
}
process.stdout.write(JSON.stringify(decision)+'\n')
