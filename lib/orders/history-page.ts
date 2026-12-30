import { z } from 'zod'

// Preserve PostgreSQL's fractional timestamp instead of rounding to whole
// milliseconds. The order ID breaks ties, including rows without a date.
const date = z.string().max(40).datetime({ offset: true }).refine(value => Number.isFinite(Date.parse(value)))
export const historyCursor = z.object({ at:date.nullable(), id:z.string().uuid() }).strict()
export type HistoryCursor = z.infer<typeof historyCursor>
export const dashboardCounts = z.object({
  orders:z.number().int().nonnegative().safe().nullable(),
  designs:z.number().int().nonnegative().safe().nullable(),
  campaigns:z.number().int().nonnegative().safe().nullable(),
}).strict()
export type DashboardCounts = z.infer<typeof dashboardCounts>

export const orderPage = z.object({
  limit:z.string().regex(/^[1-9]\d{0,2}$/).transform(Number).pipe(z.number().max(200)).optional(),
  view:z.literal('dashboard').optional(),
  at:z.union([date,z.literal('undated')]).optional(),
  before:z.string().uuid().optional(),
}).strict().refine(q => (q.at === undefined) === (q.before === undefined) &&
  (!q.view || (q.before === undefined && q.limit === undefined)))

export function olderPage(page: HistoryCursor) {
  return '/api/orders?' + new URLSearchParams({ at:page.at ?? 'undated', before:page.id })
}

export const viewerHeader = 'X-YLS-Viewer'
export const noCache = { 'Cache-Control':'private, no-store' }

// The server always authenticates the request. This optional same-origin
// hint can only narrow that check when cookies change between tabs.
export function historyHeaders(req: Request, userId: string) {
  const expected = req.headers.get(viewerHeader)
  if (expected === null) return noCache
  return expected === userId ? { ...noCache, [viewerHeader]:'matched' } : null
}
