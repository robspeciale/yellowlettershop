import { type NextRequest, NextResponse } from 'next/server'
import { transferSlot, type TransferAction, type TransferLimits } from '@/lib/rate-limit/private-transfer'
import { callerTables } from '@/lib/mailing-lists/paused-routes'
import type { PublicationIndex } from './preview-publication'
import { getAuthenticatedUser } from '@/lib/auth/middleware'
import { historyHeaders, noCache } from '@/lib/orders/history-page'
import { libraryViewer, pausedTransfer } from './library-access'
import { ProofArtwork } from './proof-artwork'
import { ArtworkReview } from './artwork-bytes'
import { imageLimits } from './artwork-limits'
import { ArtworkConflict, type ArtworkStore } from './artwork-store'
import { artworkHeaders, artworkId, originalFile, originalSet, readRequest } from './artwork-reference'
import { openOriginal, permitOriginal, RejectedImage, saveOriginal, type ArtworkAccess, type ArtworkClock } from './private-artwork'

export type ArtworkServices = { store: ArtworkStore; clock: ArtworkClock; publications?: PublicationIndex }
type Context = { params: Promise<{ assetId: string }> }
class InvalidRequest extends Error {}
class ChangedViewer extends Error {}

function problem(status: number, error: string) {
  return NextResponse.json({ error }, { status, headers: noCache })
}

async function boundedBody(request: NextRequest, limit: number) {
  const length = request.headers.get('content-length')
  if (!request.body || (length !== null && (!/^[1-9]\d{0,7}$/.test(length) || Number(length) > limit))) {
    throw new InvalidRequest()
  }
  const reader = request.body.getReader()
  const chunks: Uint8Array[] = []
  let total = 0
  try {
    for (;;) {
      const { done, value } = await reader.read()
      if (done) break
      total += value.length
      if (total > limit) {
        await reader.cancel()
        throw new InvalidRequest()
      }
      if (value.length) chunks.push(value)
    }
    if (!total || (length !== null && total !== Number(length))) throw new InvalidRequest()
    return Buffer.concat(chunks, total)
  } finally { reader.releaseLock() }
}

function uploadMetadata(request: NextRequest, size: number) {
  const header = (key: string) => request.headers.get(key)
  let name: string
  try { name = decodeURIComponent(header(artworkHeaders.name) ?? '') }
  catch { throw new InvalidRequest() }
  const parsed = originalFile.safeParse({
    id: header(artworkHeaders.id), sha256: header(artworkHeaders.hash),
    mime: header('content-type'), name, size,
  })
  if (!parsed.success || parsed.data.name !== name) throw new InvalidRequest()
  return parsed.data
}

// A caller cannot supply a store or a read grant in a design document.
const connected: ArtworkServices | null = null

async function accessFor(request: NextRequest, owner: string, services: ArtworkServices): Promise<ArtworkAccess> {
  const current = async () => {
    const fresh = await libraryViewer(request)
    if (request.signal.aborted || fresh instanceof NextResponse || fresh.owner !== owner) throw new ChangedViewer()
  }
  return { owner, db: await callerTables(request), store: services.store, current }
}

export function proofArtwork(request: NextRequest, owner: string, services: ArtworkServices | null = connected) {
  return new ProofArtwork(owner, async () => {
    if (!services) throw new ArtworkReview()
    // A regular download can be an anchor navigation with only a cookie.
    // Keep the viewer header mandatory on uploads, original reads and POSTs.
    const access = request.method === 'GET' ? {
      owner,
      db: await callerTables(request),
      store: services.store,
      current: async () => {
        const user = await getAuthenticatedUser(request)
        if (request.signal.aborted || user?.id !== owner || !historyHeaders(request, owner)) {
          throw new ChangedViewer()
        }
      },
    } : await accessFor(request, owner, services)
    await access.current()
    return access
  }, services?.publications)
}

// The app has no configured destination. Tests supply a private service at
// this boundary. No environment flag, cookie or request can activate a store.
export function artworkHandlers(services: (ArtworkServices & { limits: TransferLimits }) | null) {
  async function handle(request: NextRequest, action: TransferAction, context?: Context) {
    if (!services) return pausedTransfer()
    try {
      const viewer = await libraryViewer(request)
      if (viewer instanceof NextResponse) return viewer
      if (request.method !== (action === 'read' ? 'GET' : 'POST') || request.nextUrl.search ||
          request.headers.has('content-encoding') || request.headers.has('range') || request.signal.aborted ||
          (request.headers.has('origin') && request.headers.get('origin') !== request.nextUrl.origin) ||
          (request.headers.has('sec-fetch-site') && request.headers.get('sec-fetch-site') !== 'same-origin')) {
        throw new InvalidRequest()
      }
      const slot = await transferSlot(services.limits, viewer.owner, action, request.signal)
      if (slot === 'unavailable') return problem(503, 'File access could not be confirmed. Please try again later.')
      if (slot === 'exhausted') return problem(429, 'Please wait before checking this file again.')
      const headers = viewer.headers
      const access = await accessFor(request, viewer.owner, services)
      await access.current()
      if (action === 'upload') {
        const bytes = await boundedBody(request, imageLimits.bytes)
        const input = uploadMetadata(request, bytes.length)
        try {
          const receipt = await saveOriginal(access, input, bytes)
          return NextResponse.json(receipt, { headers })
        } catch (error) {
          if (!(error instanceof RejectedImage)) throw error
          await access.current()
          return NextResponse.json({ error: 'Choose a valid PNG or JPEG.' }, {
            status: 400, headers: { ...headers, [artworkHeaders.rejected]: input.id },
          })
        }
      }
      if (action === 'verify') {
        if (request.headers.get('content-type') !== 'application/json') throw new InvalidRequest()
        const bytes = await boundedBody(request, 32 * 1024)
        let body: unknown
        try { body = JSON.parse(bytes.toString('utf8')) } catch { throw new InvalidRequest() }
        const parsed = originalSet.safeParse(body)
        if (!parsed.success) throw new InvalidRequest()
        // One local display check. No permit, order, approval or expiry extension.
        const artwork = new ProofArtwork(viewer.owner, async () => access)
        await artwork.recheck(parsed.data.originals)
        await access.current()
        return NextResponse.json(parsed.data, { headers })
      }
      const id = artworkId.safeParse((await context?.params)?.assetId)
      if (!id.success) throw new InvalidRequest()
      if (action === 'permit') {
        if (request.headers.get('content-type') !== 'application/json') throw new InvalidRequest()
        const body = await boundedBody(request, 32 * 1024)
        let input: unknown
        try { input = JSON.parse(body.toString('utf8')) } catch { throw new InvalidRequest() }
        const parsed = readRequest.safeParse(input)
        if (!parsed.success || parsed.data.expected.id !== id.data) throw new InvalidRequest()
        const permit = await permitOriginal(access, parsed.data.expected, services.clock)
        return NextResponse.json(permit, { headers })
      }
      const token = request.headers.get(artworkHeaders.token)
      if (!token) throw new ArtworkConflict()
      const result = await openOriginal(access, id.data, token, services.clock)
      return new NextResponse(result.bytes, { headers: {
        ...headers, 'Content-Type': result.mime, 'Content-Length': String(result.bytes.length),
        'Content-Disposition': 'attachment; filename="artwork.' + (result.mime === 'image/png' ? 'png' : 'jpg') + '"',
        'X-Content-Type-Options': 'nosniff', 'Cross-Origin-Resource-Policy': 'same-origin',
        'Referrer-Policy': 'no-referrer', 'Content-Security-Policy': "default-src 'none'; sandbox",
      } })
    } catch (error) {
      if (error instanceof ChangedViewer) return problem(409, 'Sign in again and check the current account.')
      if (error instanceof InvalidRequest || error instanceof ArtworkReview) {
        return problem(400, 'Check the selected file and try again with a valid PNG or JPEG.')
      }
      if (error instanceof ArtworkConflict) return problem(409, 'Refresh the library and check the original upload.')
      return problem(503, 'File access could not be confirmed. Keep the original file and try again.')
    }
  }

  return {
    verify: (request: NextRequest) => handle(request, 'verify'),
    upload: (request: NextRequest) => handle(request, 'upload'),
    permit: (request: NextRequest, context: Context) => handle(request, 'permit', context),
    read: (request: NextRequest, context: Context) => handle(request, 'read', context),
  }
}

export const privateArtwork = artworkHandlers(connected)
