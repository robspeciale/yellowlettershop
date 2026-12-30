// Standalone checks are deferred. Do not read addresses or return simulated postal data.
const unavailable: (request: Request) => Promise<Response> = async () =>
  Response.json({
    code: 'STANDALONE_VALIDATION_UNAVAILABLE',
    error: 'Standalone address validation is unavailable.',
  }, { status: 503, headers: { 'Cache-Control': 'private, no-store' } })

export { unavailable as GET, unavailable as POST }
