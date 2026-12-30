'use client'

import { useState, useRef, useEffect, useId } from 'react'
import { ChevronDown, ChevronUp, AlertTriangle } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { currentValidation, issuePageSize, type IssueReport, type ValidationSummary } from '@/lib/orders/validation-summary'
import type { ValidationInput } from '@/lib/orders/wizard-validation'
import { useOrderWorkflow } from '../OrderProvider'
import { useDraftSession } from '../private-draft-session'
import { readIssues } from '../check-validation'

type Props = {
  receipt: ValidationSummary
  selection: ValidationInput
  onFailure: (error: unknown) => void
}

export function UndeliverablePanel({ receipt, selection, onFailure }: Props) {
  const session = useDraftSession()
  const { watchIssues } = useOrderWorkflow()
  const id = useId()
  const pending = useRef<AbortController | null>(null)
  const [open, setOpen] = useState(false)
  const [report, setReport] = useState<IssueReport>()
  const { jobId, validatedAt, undeliverableRecords: count } = receipt

  useEffect(() => {
    setOpen(false)
    setReport(undefined)
    return () => {
      pending.current?.abort()
      pending.current = null
    }
  }, [jobId, validatedAt, selection, session])

  if (!count || !currentValidation(receipt) || session.signal.aborted) return null

  const load = async (page?: number) => {
    pending.current?.abort()
    pending.current = null
    setReport(undefined)
    setOpen(page !== undefined)
    if (!page) return
    const controller = new AbortController()
    pending.current = controller
    watchIssues(controller.signal)
    const current = () => !session.signal.aborted && !controller.signal.aborted && pending.current === controller
    try {
      const result = await readIssues(session, selection, receipt, controller.signal, page)
      if (current()) setReport(result)
    } catch (failure) {
      if (current()) onFailure(failure)
    } finally {
      controller.abort()
      if (pending.current === controller) pending.current = null
    }
  }

  const page = report?.page ?? 1
  const start = (page - 1) * issuePageSize
  const rows = report?.orderId === jobId ? report.records : null
  return (
    <div className="border rounded-md border-destructive/30">
      <Button type="button" variant="ghost" onClick={() => void load(open ? undefined : 1)} aria-expanded={open} aria-controls={id}
        className="w-full flex items-center justify-between p-4 text-destructive hover:text-destructive">
        <span className="flex items-center gap-2 text-sm font-medium">
          <AlertTriangle className="h-4 w-4" aria-hidden />
          {count} undeliverable address{count > 1 ? 'es' : ''}
        </span>
        {open ? <ChevronUp className="h-4 w-4" aria-hidden /> : <ChevronDown className="h-4 w-4" aria-hidden />}
      </Button>
      <div id={id} hidden={!open}>
        {open && !rows && <p role="status" className="text-sm text-muted-foreground text-center py-4">Loading details…</p>}
        {open && rows && (
          <div className="border-t">
            <p className="px-4 py-2 text-sm">Review these addresses before mailing. Row numbers follow the selected list.</p>
            <Table>
              <TableHeader>
                <TableRow><TableHead>Row</TableHead><TableHead>Address</TableHead></TableRow>
              </TableHeader>
              <TableBody>
                {rows.map(r => (
                  <TableRow key={r.id}>
                    <TableCell>{r.position}</TableCell>
                    <TableCell className="text-sm">
                      {[r.address_line_1, r.address_line_2, r.city, r.state, r.zip].filter(Boolean).join(', ')}
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
            {count > issuePageSize && (
              <div className="flex flex-wrap items-center justify-between gap-2 p-2">
                <Button variant="outline" type="button" disabled={page === 1} onClick={() => void load(page - 1)}>Previous</Button>
                <span role="status">{start + 1}–{start + rows.length} of {count}</span>
                <Button variant="outline" type="button" disabled={start + rows.length >= count}
                  onClick={() => void load(page + 1)}>Next addresses</Button>
              </div>
            )}
          </div>
        )}
      </div>
    </div>
  )
}
