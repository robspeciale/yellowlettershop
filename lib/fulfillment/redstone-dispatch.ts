import 'server-only'
import type { PostcardColor } from '@/lib/orders/postcard-print'
import type { DispatchOutcome } from './dispatch-attempt'
import { deriveDueDate } from './redstone-core'
import { submitRedstoneOrder } from './redstone-client'

export interface RedstoneHandoffInput {
  orderId: string
  shortId: string
  recordCount: number
  csvUrl: string
  proofUrl: string
  printerInstructions: string
  printColor: PostcardColor
  mailPieceFormat?: string | null
  postageType?: string | null
  serviceLevel?: string | null
}

/** The caller records all providers' outcomes on the reserved dispatch row. */
export async function handOffToRedstone(input: RedstoneHandoffInput): Promise<DispatchOutcome> {
  let submission
  try {
    submission = await submitRedstoneOrder({
      orderId: input.orderId,
      campaignName: `YLS order #${input.shortId}`,
      recordCount: input.recordCount,
      dataUrl: input.csvUrl,
      artUrl: input.proofUrl,
      notes: input.printerInstructions,
      printColor: input.printColor,
      mailPieceFormat: input.mailPieceFormat,
      postageType: input.postageType,
      serviceLevel: input.serviceLevel,
      dueDate: deriveDueDate(new Date(), input.serviceLevel),
      // The client overwrites this from server configuration.
      apiTest: true,
    })
  } catch {
    throw new Error('Check supplier receipt before retrying')
  }
  const { outcome, payload } = submission
  if (outcome.kind !== 'accepted' || payload.api_test !== false || payload.id !== input.orderId ||
      payload.color !== input.printColor) {
    // Preserve the sending reservation for reconciliation, including duplicate IDs.
    throw new Error('Supplier did not confirm this exact job. Check receipt before retrying')
  }

  return {
    status: 'sent',
    error: null,
    details: {
      outcome: outcome.kind,
      apiTest: payload.api_test,
      dueDate: payload.duedate,
      jobType: payload.jobtype,
    },
  }
}
