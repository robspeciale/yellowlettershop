/** Provisional Direct Mail processing estimates, never permission to upload or bill. */
export type SupplierTier = Readonly<{minRows:number; maxRows:number; costCents:number}>
export const headerRows = 1
export const standardRowLimit = 1_000_000

function positive(n:number) {
  if (!Number.isSafeInteger(n) || n < 1) throw new RangeError('Expected a positive whole count.')
}

function calculator(bands:readonly SupplierTier[]) {
  let previous = 0
  const tiers = bands.map(({minRows,maxRows,costCents}) => {
    positive(minRows)
    positive(maxRows)
    positive(costCents)
    if (minRows !== previous + 1 || maxRows < minRows || maxRows > standardRowLimit) {
      throw new RangeError('Check the supplier band boundaries.')
    }
    previous = maxRows
    return Object.freeze({minRows,maxRows,costCents})
  })

  function getSupplierTier(totalRows:number) {
    positive(totalRows)
    return tiers.find(tier => totalRows <= tier.maxRows) ?? null
  }

  function estimateSupplierCost(realAddresses:number, paddingRows = 0) {
    positive(realAddresses)
    if (paddingRows !== 0) throw new RangeError('YLS does not permit padding.')
    // Count the original CSV before corrections or suppression. Its final CRLF is not a row.
    const totalRows = realAddresses + headerRows
    const tier = getSupplierTier(totalRows)
    return {
      realAddresses, headerRows, paddingRows, totalRows, provisional:true as const,
      tier, costCents:tier?.costCents ?? null,
    }
  }

  return Object.freeze({getSupplierTier,estimateSupplierCost})
}

/** Load the full schedule only from a reviewed, local server-side input. */
export function createSupplierPricing(bands:readonly SupplierTier[]) {
  if (bands.length !== 9 || bands[8]?.maxRows !== standardRowLimit) {
    throw new RangeError('Expected nine complete supplier bands.')
  }
  return calculator(bands)
}

// The closed rehearsal uses only the already approved estimates, ending at 1,001 uploaded rows.
// The offline cross-check compares every reachable count with the full private schedule.
const pilotWindow = calculator([
  {minRows:1, maxRows:199, costCents:100},
  {minRows:200, maxRows:1000, costCents:400},
  {minRows:1001, maxRows:1001, costCents:600},
])

export function pilotProcessingCents(realAddresses:number) {
  return pilotWindow.estimateSupplierCost(realAddresses).costCents
}
