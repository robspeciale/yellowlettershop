// Local boundary for independently verified, current supplier evidence.
// No service or table is qualified to answer this lookup. Neither a dispatch
// package, a webhook, a browser flag nor a setting can fill in a receipt.
// Fictional tests replace this reader in memory. It never initiates a release.
export interface ProductionIdentity {
  orderId: string
  ownerId: string
  vendorId: string
  dispatchId: string
  jobId: string
  revision: number
  approvedPdf: string
  supplierPdf: string
  packageDigest: string
  pieces: number
  chargeId: string
  amountCents: number
}

export const readProductionRecord: (identity: ProductionIdentity) => unknown = () => null
