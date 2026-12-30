export const sourcingMessage = 'List estimates and purchases are unavailable.'

// Never load a supplier or a customer session for a retired operation.
export const sourcingUnavailable: (request: Request) => Promise<Response> = async () => {
  return Response.json({ code: 'LIST_SOURCING_UNAVAILABLE', error: sourcingMessage }, {
    status: 503,
    headers: { 'Cache-Control': 'no-store' },
  })
}

// The old numeric and validation contracts cannot represent missing evidence.
export async function rejectSourcing(): Promise<never> {
  throw new Error(sourcingMessage)
}
