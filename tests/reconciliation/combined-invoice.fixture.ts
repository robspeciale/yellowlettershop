import { demoBatchOrder, type BatchOrder } from '@/lib/orders/batch-planner'
import type { ApprovedMailing, PostageDocument } from '@/lib/reconciliation/postage-contract'

// Fictional operating records kept apart from the supplier's invoice.
// Only production segment keys and quantities cross that boundary.
export const reviewer = { verified:true, role:'admin', workspace:'SIM-YLS' }
export const plannedAt = '2027-02-04T15:00:00Z'

function booking(key:string, segment:string, quantity:number, service:'economy'|'guaranteed'|null,
  baseCents:number, agreedCents:number) {
  const order:BatchOrder=demoBatchOrder('SIM-ORDER-'+key,{
    quantity,service,format:'letter',stock:'canary / ivory A6',finishing:'quarter-fold',
    method:'indicia',mailClass:'first_class',tracking:'shared',
  })
  order.tenant='SIM-TEAM-'+key
  order.customer='SIM-CLIENT-'+key
  if (service==='guaranteed') order.latestReleaseAt='2027-02-05T19:00:00Z'
  if (service==='economy') {
    order.economyReviewAt='2027-02-11T05:00:00Z'
    order.economyDecisionAt='2027-02-12T05:00:00Z'
  }
  const mailed:BatchOrder={...order,stage:'mailed',writtenApproved:true,portalApproved:true}
  return {segment,order,mailed,baseCents,agreedCents}
}

export function approvedRun() {
  const mailing:ApprovedMailing={
    tenant:'SIM-YLS',order:'SIM-O701',job:'SIM-J701',revision:2,format:'letter_8_5x11',
    quantity:501,mailClass:'first_class',mailDate:'2027-02-08',ratePeriod:'2026-12-21',
    estimatedOn:'2027-02-04',eligibility:'letter_cap',preparedAs:'full_rate',
  }
  return {
    mailing,
    bookings:[
      booking('A','SIM-P01',101,'economy',12500,12500),
      booking('B','SIM-P02',125,'guaranteed',15000,20000),
      booking('C','SIM-P03',275,null,27000,27000),
    ],
    invoiceId:'SIM-I701',invoiceVersion:2,statementId:'SIM-S701',receiptId:'SIM-R701',
    // Fictional cost agreement, not a supplier rate or public price.
    printTenThousandths:1835,handlingCents:401,postageTenThousandths:8200,
    direct:{segment:'SIM-P03',cents:608},
    dispute:{segment:'SIM-P02',line:'SIM-L17',cents:127,creditId:'SIM-C17'},
  }
}

export function supplierPacket() {
  const scope={
    tenant:'SIM-YLS',order:'SIM-O701',job:'SIM-J701',revision:2,format:'letter_8_5x11',
    quantity:501,mailClass:'first_class',mailDate:'2027-02-08',ratePeriod:'2026-12-21',
  } as const
  const documents:PostageDocument[]=[
    {...scope,kind:'invoice',id:'SIM-I701',version:2,final:true,printCents:9193,
      handlingCents:401,otherCents:608,postageCents:41209,postageCreditCents:127},
    {...scope,kind:'statement',id:'SIM-S701',preparation:'full_rate',
      bands:[{pieces:501,unitTenThousandths:8200}],fullServicePieces:0,
      discountPerPieceTenThousandths:0,postageCents:41082},
    {...scope,kind:'receipt',id:'SIM-R701',statementId:'SIM-S701',accepted:true,
      affixedCents:0,totalAdjustedCents:41082},
  ]
  return {
    documents,
    breakdown:{
      invoiceId:'SIM-I701',version:2,job:'SIM-J701',revision:2,totalCents:51284,
      segments:[
        {segment:'SIM-P01',revision:1,pieces:101},
        {segment:'SIM-P02',revision:1,pieces:125},
        {segment:'SIM-P03',revision:1,pieces:275},
      ],
      other:{segment:'SIM-P03',cents:608},
      excess:{segment:'SIM-P02',line:'SIM-L17',cents:127},
      credits:[{id:'SIM-C17',invoiceId:'SIM-I701',version:2,job:'SIM-J701',
        segment:'SIM-P02',line:'SIM-L17',cents:127}],
    },
  }
}
