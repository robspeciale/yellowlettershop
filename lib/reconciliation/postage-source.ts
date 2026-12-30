import { postageBatch, type ApprovedMailing } from './postage-contract'
import statements from './postage-demo/statements.json'
import invoices from './postage-demo/invoices.json'
import receipts from './postage-demo/receipts.json'

// Fixed, fictional prebilling decisions are independent of imported mail and cost evidence.
function approved(id:string, format:ApprovedMailing['format'], quantity:number,
  mailClass:ApprovedMailing['mailClass'], eligibility:ApprovedMailing['eligibility']):ApprovedMailing {
  return {
    tenant:'SIM-YLS',job:'SIM-J'+id,order:'SIM-O'+id,revision:2,
    mailDate:'2027-02-08',ratePeriod:'2026-12-21',estimatedOn:'2027-02-06',
    format,quantity,mailClass,eligibility,preparedAs:'automation',
  }
}

export function readPostageBatch() {
  return postageBatch.parse({
    orders:[
      approved('101','letter_8_5x11',800,'first_class','letter_cap'),
      approved('102','4x6',600,'first_class','presort'),
      approved('103','5x7',420,'standard','standard'),
      approved('104','4x6',225,'standard','standard'),
      approved('105','6x9',850,'first_class','presort'),
    ],
    documents:[...statements,...invoices,...receipts],
  })
}
