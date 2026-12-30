import { viewerHeader } from '@/lib/orders/history-page'
import { mapDirectRecords } from '@/lib/orders/accuzip-intake'
import { issueReport, currentValidation, validationSummary, type IssueReport, type ValidationSummary } from '@/lib/orders/validation-summary'
import { sameCheck, type ValidationInput } from '@/lib/orders/wizard-validation'
import type { useDraftSession } from './private-draft-session'

type Session = ReturnType<typeof useDraftSession>

export class CheckInterrupted extends Error {
  constructor(readonly status: number) {
    super(status === 400 ? 'Review the list and columns before checking these addresses.' :
      status === 404 ? 'This saved list or check is unavailable. Return to Data & Mapping.' :
      status === 409 ? 'Check the original job and current mailing exclusions before continuing.' :
      status === 429 ? 'Too many address checks. Wait at least one minute and review the original job.' :
      status === 503 ? 'Address checks are unavailable. Keep this draft and review the original job.' :
      'We could not confirm this check. Review the original job before starting another.')
  }
}

async function readResult(session: Session, path: string, body: unknown, signal: AbortSignal) {
  const response = await session.request(path, {
    method: 'POST', headers: { 'Content-Type': 'application/json' }, signal, body: JSON.stringify(body),
  })
  if (!response.ok || response.status !== 200) throw new CheckInterrupted(response.status)
  if (response.headers.get(viewerHeader) !== 'matched') throw new CheckInterrupted(0)
  const data: unknown = await response.json()
  session.signal.throwIfAborted()
  signal.throwIfAborted()
  return data
}

export async function startCheck(session: Session, selection: ValidationInput, signal: AbortSignal) {
  const result = await readResult(session, '/api/accuzip/upload', selection, signal)
  const summary = validationSummary.safeParse(result)
  const { listData } = selection
  const count = listData.source === 'saved_list' ? listData.expectedCount : listData.records.length
  if (!summary.success || !currentValidation(summary.data) ||
      (count != null && count !== summary.data.totalRecords)) throw new CheckInterrupted(0)
  return summary.data
}

export async function reviewCheck(
  session: Session, selection: ValidationInput, receipt: ValidationSummary, signal: AbortSignal,
) {
  if (!currentValidation(receipt)) throw new CheckInterrupted(409)
  const result = await readResult(session, '/api/accuzip/results/' + receipt.jobId, { selection, view: 'summary' }, signal)
  const summary = validationSummary.safeParse(result)
  if (!summary.success || !sameCheck(summary.data, receipt) || !currentValidation(receipt)) {
    throw new CheckInterrupted(409)
  }
}

export async function readIssues(
  session: Session, selection: ValidationInput, receipt: ValidationSummary, signal: AbortSignal, page: number,
): Promise<IssueReport> {
  if (!currentValidation(receipt)) throw new CheckInterrupted(409)
  const result = await readResult(session, '/api/accuzip/results/' + receipt.jobId, { selection, view: 'issues', page }, signal)
  const parsed = issueReport.safeParse(result)
  if (!parsed.success || parsed.data.page !== page || !sameCheck(parsed.data.receipt, receipt) || !currentValidation(receipt)) {
    throw new CheckInterrupted(409)
  }
  if (selection.listData.source === 'list_builder') {
    const source = mapDirectRecords(selection.listData.records, selection.columnMapping)
    if (source.length !== receipt.totalRecords || parsed.data.records.some(row => {
      const original = source[row.position - 1]
      return !original || row.id !== original.id || row.address_line_1 !== original.address_line_1 ||
        row.address_line_2 !== original.address_line_2 || row.city !== original.city ||
        row.state !== original.state || row.zip !== original.zip
    })) throw new CheckInterrupted(409)
  }
  return parsed.data
}
