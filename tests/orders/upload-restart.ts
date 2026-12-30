// Reconstruct the saved selection in a clean process. Read only synthetic
// snapshots passed through stdin. No database, authentication or external I/O.
import { strict as assert } from 'node:assert'
import { readFileSync } from 'node:fs'
import { savedRecipients } from '@/lib/orders/saved-recipients'
import { buildRecipientCsv } from '@/lib/fulfillment/dispatch-core'
import { buildRedstoneCsv } from '@/lib/fulfillment/redstone-core'
import { readRecipientFile } from '@/lib/fulfillment/recipient-file'

type Row = Record<string, unknown>
const snapshot = JSON.parse(readFileSync(0,'utf8')) as { stored:Row[]; approved:Row[] }
assert.equal(snapshot.stored.length,3)
assert.equal(snapshot.approved.length,3)
const rows = savedRecipients(snapshot.stored.reverse())
assert.ok(rows)
assert.deepEqual(rows,snapshot.approved)
const printer = rows.map(row => ({ ...row, zip_code:row.zip }))
const csv = buildRecipientCsv(printer)
assert.doesNotMatch(csv,/Private|備考|@/)
assert.ok(readRecipientFile('email',printer,Buffer.from(csv)))
assert.throws(()=>buildRedstoneCsv(printer),/review/)
const changed = structuredClone(snapshot.stored)
changed[0].metadata = changed[1].metadata
assert.equal(savedRecipients(changed),null)
console.log('Verified fictional reload in another process')
