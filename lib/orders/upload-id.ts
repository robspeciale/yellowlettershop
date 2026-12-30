import { v5 } from 'uuid'

// Public correlation only. The server separately checks the authenticated
// owner, team, input receipt, revision and every saved source row.
export function orderUploadId(attempt: string) {
  return v5('urn:yls:order-upload:' + attempt.toLowerCase(), v5.URL)
}
