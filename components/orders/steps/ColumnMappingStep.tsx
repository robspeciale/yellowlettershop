"use client"

import { useEffect, useRef, useState } from 'react'
import type { OrderStepProps } from '@/types/orders'
import { useOrderWorkflow } from '../OrderProvider'
import { ColumnMappingPage } from '@/components/shared/column-mapping/ColumnMappingPage'
import { REQUIRED_FIELDS, OPTIONAL_FIELDS, type ColumnMappingData } from '@/components/shared/column-mapping/types'
import { useDraftSession } from '../private-draft-session'
import { persistUploadedList, UploadConflict } from '@/lib/orders/persist-upload'
import { Button } from '@/components/ui/button'

export function ColumnMappingStep({ orderState }: Pick<OrderStepProps, 'orderState'>) {
  const session = useDraftSession()
  const { updateOrderState, previousStep } = useOrderWorkflow()
  const list = orderState.dataAndMapping?.listData ?? orderState.listData
  const mapping = orderState.dataAndMapping?.columnMapping ?? orderState.columnMapping
  const [saving, setSaving] = useState(false)
  const [error, setError] = useState('')
  const request = useRef<AbortController | null>(null)
  useEffect(() => {
    setSaving(false)
    setError('')
    return () => request.current?.abort()
  }, [list?.uploadedFile])

  if (!list) return null
  const save = async (data: ColumnMappingData) => {
    if (request.current && !request.current.signal.aborted) return
    const controller = new AbortController()
    request.current = controller
    setSaving(true)
    setError('')
    try {
      const uploaded = list.uploadedFile
        ? await persistUploadedList(list.uploadedFile, data.mappedFields, undefined, controller.signal, session.request)
        : null
      if (controller.signal.aborted || session.signal.aborted) return
      const listData = uploaded ? {
        useMailingData: true, source: 'existing', dataSource: 'mlm_select' as const,
        selectedListId: uploaded.mailingListId, totalRecords: uploaded.recordCount,
      } : list
      const columnMapping = {
        ...data, isComplete: true, recordCount: listData.totalRecords ?? list.manualRecords?.length,
        previewData: [],
      }
      updateOrderState({
        listData, columnMapping, dataAndMapping: { listData, columnMapping },
        addressValidation: undefined, accuzipValidation: undefined,
      })
    } catch (err) {
      if (!controller.signal.aborted && !session.signal.aborted) {
        setError(err instanceof UploadConflict ? err.message :
          'We couldn’t confirm the save. Retry with the same file and columns. If you left this screen, check your saved lists first.')
      }
    } finally {
      if (!controller.signal.aborted) {
        setSaving(false)
        request.current = null
      }
    }
  }

  if (list.uploadedFile) return (
    <>
      {error && <p role="alert">{error}</p>}
      {saving && <p role="status">Saving the complete mailing list…</p>}
      {/* Keep the customer's latest selections mounted during a failed save. */}
      <fieldset disabled={saving} hidden={saving} className="min-w-0">
        <ColumnMappingPage sourceFile={list.uploadedFile} mode="order-workflow"
          onMappingComplete={save} onCancel={previousStep} />
      </fieldset>
    </>
  )

  // Saved and manually entered records already use canonical fields.
  const fields = [...REQUIRED_FIELDS, ...OPTIONAL_FIELDS]
  const count = list.totalRecords ?? list.manualRecords?.length
  return (
    <div className="space-y-3">
      <p>{count === 1 ? 'The fields match. We will check one recipient.' :
        `These records already use YLS fields. We will check all ${count ?? 'selected'} recipients.`}</p>
      {mapping?.isComplete ? (
        <p role="status">Mapping complete. Continue to address validation.</p>
      ) : (
        <Button onClick={() => save({
          sourceColumns: fields, mappedFields: Object.fromEntries(fields.map(key => [key, key])),
          requiredFields: REQUIRED_FIELDS, optionalFields: OPTIONAL_FIELDS, previewData: [],
        })}>Confirm mapping</Button>
      )}
    </div>
  )
}
