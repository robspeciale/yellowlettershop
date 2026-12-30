import { commandSchema, queueSchema, type ReviewCommand } from './contract'
import { review, ReviewConflict } from './service'

const localHost = /^(localhost|127\.0\.0\.1):3010$/
const cache = { 'Cache-Control': 'private, no-store' }
const maxBytes = 2048

export function failure(status:number, error:string) {
  return Response.json({ error }, { status, headers:cache })
}

function localHeaders(headers:Pick<Headers,'get'|'has'>) {
  const host = headers.get('host') ?? ''
  const peer = headers.get('x-forwarded-for')
  return process.env.NODE_ENV === 'development' && localHost.test(host) &&
    !headers.has('forwarded') && (headers.get('x-forwarded-host') ?? host) === host &&
    (headers.get('x-forwarded-proto') ?? 'http') === 'http' &&
    (headers.get('x-forwarded-port') ?? '3010') === '3010' &&
    (peer === null || ['127.0.0.1','::1','::ffff:127.0.0.1'].includes(peer))
}

// Only the authenticated app uses Supabase. The separate test preview has no app credentials.
export function localApp(headers:Pick<Headers,'get'|'has'>) {
  return localHeaders(headers) &&
    /^http:\/\/(localhost|127\.0\.0\.1):42440\/?$/.test(process.env.NEXT_PUBLIC_SUPABASE_URL ?? '')
}

export function localGuard(request:Request) {
  const { headers, method } = request
  const url = new URL(request.url)
  // Next normalizes a loopback IP to localhost in request.url. Check the actual host for Origin.
  if (!localHeaders(headers) || url.protocol !== 'http:' || !localHost.test(url.host)) {
    return failure(404,'Unavailable.')
  }
  if (method !== 'GET' && method !== 'POST') return failure(405,'Unsupported operation.')
  if (url.search) return failure(400,'Unexpected parameters.')
  const origin = headers.get('origin')
  if ((headers.get('sec-fetch-site') ?? 'same-origin') !== 'same-origin' ||
    ((method === 'POST' || origin !== null) && origin !== 'http://' + headers.get('host'))) {
    return failure(403,'Use the local dashboard.')
  }
}

async function commandFrom(request:Request):Promise<ReviewCommand | null> {
  const contentType = request.headers.get('content-type')?.split(';')[0].trim().toLowerCase()
  if (contentType !== 'application/json' || Number(request.headers.get('content-length')) > maxBytes ||
    !request.body) return null

  // Bound chunked requests as well as requests with an advertised length.
  const reader = request.body.getReader()
  const bytes = new Uint8Array(maxBytes)
  let offset = 0
  try {
    while (true) {
      const part = await reader.read()
      if (part.done) break
      if (offset + part.value.length > maxBytes) {
        await reader.cancel()
        return null
      }
      bytes.set(part.value,offset)
      offset += part.value.length
    }
    const json = new TextDecoder('utf-8',{fatal:true}).decode(bytes.subarray(0,offset))
    const parsed = commandSchema.safeParse(JSON.parse(json))
    return parsed.success ? parsed.data : null
  } catch {
    return null
  } finally {
    reader.releaseLock()
  }
}

// The real route authenticates first. Only a server-side caller supplies the reviewer identity.
export async function staffResponse(request:Request,actor:string):Promise<Response> {
  const denied = localGuard(request)
  if (denied) return denied
  const command = request.method === 'POST' ? await commandFrom(request) : undefined
  if (command === null) return failure(400,'Check the selected case and decision.')
  try {
    const queue = queueSchema.parse(await review(actor,command))
    if (queue.actor !== actor) return failure(503,'Cannot verify the local review.')
    return Response.json(queue,{headers:cache})
  } catch (error) {
    if (error instanceof ReviewConflict) {
      return failure(409,'The case changed or no longer permits this decision. Reload and review it again.')
    }
    return failure(503,'Cannot confirm the local review. Reload the queue before continuing.')
  }
}
