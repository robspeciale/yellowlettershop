import { z } from 'zod'

export type DateRangeFilter =
  | 'all-time'
  | 'today'
  | 'last-7-days'
  | 'last-30-days'
  | 'last-90-days'
  | 'this-month'
  | 'last-month'
  | 'this-year'

const timestamp = z.string().datetime({ offset: true })

export function listTime(value: string | null | undefined) {
  if (!value || !timestamp.safeParse(value).success) return null
  const time = Date.parse(value)
  return Number.isFinite(time) ? time : null
}

// Boundaries use the customer's local calendar. A day can be 23 or 25 hours.
// Rolling windows include today and the previous N - 1 calendar dates.
export function creationWindow(period: DateRangeFilter, now: Date) {
  const year = now.getFullYear(), month = now.getMonth(), date = now.getDate()
  const end = now.getTime() + 1
  switch (period) {
    case 'all-time': return null
    case 'last-month':
      return { start: new Date(year, month - 1, 1).getTime(), end: new Date(year, month, 1).getTime() }
    case 'this-month': return { start: new Date(year, month, 1).getTime(), end }
    case 'this-year': return { start: new Date(year, 0, 1).getTime(), end }
    case 'today':
    case 'last-7-days':
    case 'last-30-days':
    case 'last-90-days': {
      const days = period === 'today' ? 1 : Number(period.split('-')[1])
      return { start: new Date(year, month, date + 1 - days).getTime(), end }
    }
    default: throw Error('Unsupported list date range')
  }
}
