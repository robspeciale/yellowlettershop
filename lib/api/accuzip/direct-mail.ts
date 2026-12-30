import type { Progress } from '@/lib/orders/validation-receipt'
import { postalKey } from '@/lib/orders/postal-key'
import { z } from 'zod'

const host = 'https://cloud2.iaccutrace.com'
const files = host + '/ws_360_webapps/v2_0'
const jobs = host + '/servoy-service/rest_ws/ws_360/v2_0/job'
const guid = z.string().uuid()
const imported = z.object({
  success360Import: z.literal(true), guid, quote_started: z.boolean().optional(),
})
const quote = z.object({
  success: z.boolean(), task_name: z.string().optional(), task_state: z.string().optional(),
  task_percentage_completed: z.union([z.string(), z.number()]).optional(),
  message: z.string().optional(), total_records: z.union([z.string(), z.number()]).optional(),
})

// HTTP and API success can mean only that the status lookup succeeded.
function quoteReady(result: z.infer<typeof quote>, afterCass: boolean) {
  const message = result.message?.trim() ?? ''
  if (/ERROR|FAILED|CANCEL/i.test(result.task_state ?? '') ||
      /ERROR|FAILED|CANCEL/i.test(result.task_name ?? '') ||
      /\b(?:failed|failure|cancelled|canceled|aborted)\b|^error\b/i.test(message)) {
    throw new ProviderError('quote')
  }
  if (/\bpending\b|in progress|not ready|\b(?:still|is) processing\b|^processing[.!…]*$/i.test(message) ||
      (!result.success && /processing/i.test(message))) return false
  if (!result.success) throw new ProviderError('quote')

  // Only the initial quote can omit progress. Job state takes precedence over the task name.
  const state = result.task_state ?? result.task_name
  if ((afterCass || state !== undefined) && state !== 'FINISHED') return false
  return result.task_percentage_completed === undefined || String(result.task_percentage_completed) === '100'
}

export type BatchRow = { id: string; [key: string]: unknown }
export type Transport = (url: string, init: RequestInit) => Promise<Response>

export class BatchInputError extends Error {}

function cell(value: unknown): string {
  const text = String(value ?? '').trim()
  if (Array.from(text).some(c => c.charCodeAt(0) < 32)) {
    throw new BatchInputError('Remove line breaks or control characters from address fields.')
  }
  return '"' + text.replace(/"/g, '""') + '"'
}

// A local reference survives sorting without disclosing names, contacts or database IDs.
export function rowRef(index: number) {
  return 'YLS' + String(index + 1).padStart(6, '0')
}

export function addressFile(rows: BatchRow[]): string {
  if (rows.length < 2) throw new BatchInputError('Address validation requires at least two addresses.')
  if (rows.length > 100_000 || rows.some(r => !r.id) || new Set(rows.map(r => r.id)).size !== rows.length) {
    throw new BatchInputError('Check the number of addresses and their record IDs.')
  }
  let first: string | undefined
  let distinct = false
  for (const r of rows) {
    const key = postalKey({ address_line_1: r.address_line_1 ?? r.address_line1,
      address_line_2: r.address_line_2 ?? r.address_line2, zip: r.zip ?? r.zip_code })
    if (!key) throw new BatchInputError('Complete every address before validation.')
    first ??= key
    if (first !== key) distinct = true
  }
  if (!distinct) throw new BatchInputError('New checks require at least two distinct addresses.')
  const lines = rows.map((r, i) => [
    rowRef(i), r.address_line_1 ?? r.address_line1, r.address_line_2 ?? r.address_line2,
    r.city, r.state, r.zip ?? r.zip_code, rowRef(i),
  ].map(cell).join(','))
  return ['"First","Address","Address2","City","St","Zip","YLSRef"', ...lines, ''].join('\r\n')
}

export class ProviderError extends Error {
  constructor(readonly phase: string, readonly status?: number) {
    super('Address validation unavailable')
  }
}

export class DirectMail {
  private readonly timeout = AbortSignal.timeout(150_000)

  constructor(
    private readonly key: string,
    private readonly send: Transport = fetch,
    private readonly wait = (ms: number) => new Promise<void>(resolve => setTimeout(resolve, ms)),
  ) {}

  private async request(phase: string, url: string, form?: FormData) {
    try {
      this.timeout.throwIfAborted()
      const res = await this.send(url, {
        method: form ? 'POST' : 'GET', body: form, signal: this.timeout,
        cache: 'no-store', redirect: 'error',
      })
      if (!res.ok) throw new ProviderError(phase, res.status)
      return await res.text()
    } catch (error) {
      if (error instanceof ProviderError) throw error
      throw new ProviderError(phase)
    }
  }

  private async json<T extends z.ZodTypeAny>(phase: string, url: string, schema: T, form?: FormData): Promise<z.infer<T>> {
    const raw = await this.request(phase, url, form)
    try {
      return schema.parse(JSON.parse(raw))
    } catch {
      throw new ProviderError(phase)
    }
  }

  async upload(rows: BatchRow[], report?: Progress): Promise<string> {
    if (!this.key.trim()) throw new ProviderError('configuration')
    const file = new Blob([addressFile(rows)], { type: 'text/csv' })
    const form = new FormData()
    form.append('backOfficeOption', 'json')
    form.append('apiKey', this.key.trim())
    form.append('callback_url', '')
    form.append('guid', '')
    form.append('file', file, 'yls-addresses.csv')
    // Uploading again can create a second billable job. Only the read-only quote is polled.
    const result = await this.json('upload', files + '/uploadProcess.jsp?manual_submit=false', imported, form)
    await report?.('uploaded', result.guid)
    if (result.quote_started === false) throw new ProviderError('quote')
    return result.guid
  }

  private async poll(id: string, count: number, afterCass: boolean) {
    // Check the initial quote immediately. Preserve the full polling window for busy jobs.
    for (let attempt = 0; attempt < (afterCass ? 7 : 8); attempt++) {
      if (afterCass || attempt > 0) await this.wait(afterCass ? 5000 : 10_000)
      const result = await this.json('quote', jobs + '/' + guid.parse(id) + '/QUOTE', quote)
      if (!quoteReady(result, afterCass)) continue
      if (result.total_records != null && Number(String(result.total_records).replace(/,/g, '')) !== count) {
        throw new ProviderError('record count')
      }
      // AccuZIP requires a five-second delay after the quote is ready.
      await this.wait(5000)
      return
    }
    throw new ProviderError('timeout')
  }

  async resumeConfirmed(id: string, count: number) {
    await this.poll(id, count, true)
    return this.download(id)
  }

  async process(id: string, count: number, report?: Progress) {
    await this.poll(id, count, false)
    await report?.('requested', id)
    await this.json('cass', jobs + '/' + guid.parse(id) + '/CASS', z.object({ success: z.literal(true) }))
    await report?.('confirmed', id)
    await this.poll(id, count, true)
  }

  async download(id: string) {
    // The production CSV omits DPV flags, including the missing-unit indicator.
    return this.request('download', files + '/download.jsp?guid=' + guid.parse(id) + '&ftype=json')
  }
}
