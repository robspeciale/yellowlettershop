"use client"

import React, { useMemo, useState, useEffect, useRef } from 'react'
import { wizardReceipt, pendingReceipt, validationInput, resultForDraft } from '@/lib/orders/wizard-validation'
import { currentValidation, type ValidationSummary } from '@/lib/orders/validation-summary'
import { useDraftSession } from '../private-draft-session'
import { CheckInterrupted, reviewCheck, startCheck } from '../check-validation'
import { OrderStepProps } from '@/types/orders'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { CheckCircle, AlertTriangle, MapPin, FileText, AlertCircle } from 'lucide-react'
import { UndeliverablePanel } from './UndeliverablePanel'

export function AddressValidationStep({ orderState, onUpdateState }: OrderStepProps) {
  const session = useDraftSession()
  const { dataAndMapping, listData, columnMapping } = orderState
  const selection = useMemo(() => validationInput({ dataAndMapping, listData, columnMapping }),
    [dataAndMapping, listData, columnMapping])
  const [isValidating, setIsValidating] = useState(false)
  const [reused, setReused] = useState(false)
  const request = useRef<AbortController | null>(null)
  const retry = pendingReceipt(orderState)
  const [validationError, setValidationError] = useState<string | null>(null)

  useEffect(() => {
    setIsValidating(false)
    setValidationError(null)
    setReused(false)
    return () => {
      request.current?.abort()
      request.current = null
    }
  }, [selection, session])

  const validationResults = wizardReceipt(orderState)

  const getDataSource = () => {
    const listData = orderState.dataAndMapping?.listData || orderState.listData
    if (listData?.uploadedFile) {
      return { type: 'file', name: listData.uploadedFile.name }
    } else if (listData?.selectedListId) {
      return { type: 'list', name: 'Selected Mailing List' }
    } else if (listData?.manualRecords?.length) {
      const count = listData.manualRecords.length
      return { type: 'manual', name: count === 1 ? '1 manual record' : `${count} manual records` }
    }
    return { type: 'unknown', name: 'Unknown data source' }
  }

  function hold(error: unknown, completed?: ValidationSummary) {
    setValidationError(error instanceof CheckInterrupted ? error.message : new CheckInterrupted(0).message)
    onUpdateState({ validationReview: completed && currentValidation(completed) ? resultForDraft(completed) : undefined })
  }

  async function validate(saved?: ValidationSummary) {
    if (request.current || session.signal.aborted) return
    if (!selection) return hold(new CheckInterrupted(400))
    const controller = new AbortController()
    request.current = controller
    const valid = () => request.current === controller && !controller.signal.aborted && !session.signal.aborted
    setIsValidating(true)
    setValidationError(null)
    setReused(false)
    let completed = saved
    try {
      if (!completed) {
        onUpdateState({ validationReview: undefined })
        completed = await startCheck(session, selection, controller.signal)
        if (!valid()) return
        onUpdateState({ validationReview: resultForDraft(completed) })
      }
      await reviewCheck(session, selection, completed, controller.signal)
      if (!valid()) return
      const validation = resultForDraft(completed)
      setReused(completed.reused)
      onUpdateState({ addressValidation: validation, accuzipValidation: validation })
    } catch (failure) {
      if (valid()) hold(failure, completed)
    } finally {
      if (valid()) setIsValidating(false)
      if (request.current === controller) request.current = null
    }
  }

  const dataSource = getDataSource()
  const totalRecords = validationResults?.totalRecords ?? 0
  const deliverableCount = validationResults?.deliverableRecords ?? 0
  const undeliverableCount = validationResults?.undeliverableRecords ?? 0
  const deliveryRate = totalRecords > 0 ? Math.round((deliverableCount / totalRecords) * 100 * 10) / 10 : 0
  const live = validationResults?.validationMode === 'live'
  const isComplete = live || validationResults?.validationMode === 'skipped_dev'

  return (
    <div className="w-full space-y-6">
      <div className="text-center">
        <h2 className="text-3xl font-bold text-gray-900 mb-2">Address Validation</h2>
        <p className="text-gray-600">
          Check the addresses for your mailing.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center space-x-2">
            <FileText className="h-5 w-5" />
            <span>Data Source</span>
          </CardTitle>
        </CardHeader>
        <CardContent>
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-3">
              <Badge variant="outline">{dataSource.type}</Badge>
              <span className="text-sm text-gray-600">{dataSource.name}</span>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center space-x-2">
            <MapPin className="h-5 w-5" />
            <span>AccuZip Address Validation</span>
          </CardTitle>
          <CardDescription>
            Review the recipient count before continuing.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {!isComplete && !isValidating && !validationError && !retry && (
            <div className="space-y-4">
              <Alert>
                <AlertCircle className="h-4 w-4" />
                <AlertDescription>
                  We reuse matching checks from the past 24 hours when available.
                </AlertDescription>
              </Alert>
              <div className="text-center py-8">
                <MapPin className="w-16 h-16 mx-auto text-gray-300 mb-4" />
                <h3 className="text-lg font-medium text-gray-900 mb-2">Ready to Validate Addresses</h3>
                <p className="text-gray-600 mb-6">
                  Click below to start the address validation process
                </p>
                <Button onClick={() => void validate()} size="lg">
                  Start Address Validation
                </Button>
              </div>
            </div>
          )}

          {isValidating && (
            <div className="space-y-4">
              <div className="text-center py-4">
                <MapPin className="w-12 h-12 mx-auto text-blue-500 mb-3 animate-pulse" />
                <h3 role="status" className="text-lg font-medium text-gray-900 mb-1">
                  {retry ? 'Reviewing the saved result' : 'Validating Addresses'}
                </h3>
                <p className="text-gray-600">This may take a moment...</p>
              </div>
              <div className="space-y-2">
                <div className="flex items-center justify-between text-sm">
                  <span>{retry ? 'No new check will start.' : 'Checking the current list…'}</span>
                  <span className="text-muted-foreground">Processing</span>
                </div>
                <div className="h-2 bg-muted rounded-full overflow-hidden">
                  <div className="h-full bg-primary animate-pulse w-full" />
                </div>
              </div>
            </div>
          )}

          {!isValidating && (validationError || retry) && (
            <Alert variant="destructive">
              <AlertTriangle className="h-4 w-4" />
              <AlertDescription>
                {validationError ?? 'Confirm this saved result before continuing.'}
                {retry && (
                  <Button variant="link" className="p-0 h-auto ml-2" onClick={() => void validate(retry)}>
                    Review saved result
                  </Button>
                )}
              </AlertDescription>
            </Alert>
          )}

          {isComplete && (
            <div className="space-y-4">
              <Alert>
                <CheckCircle className="h-4 w-4" />
                <AlertDescription>
                  {!live && 'Local test only. We skipped address validation. These recipients are unverified.'}
                  {live && reused && 'We reused a recent AccuZIP check. No new request was needed. '}
                  {live && !reused && 'AccuZIP finished checking your addresses. '}
                  {live && !deliverableCount && 'No deliverable addresses found. Review your list.'}
                  <Button
                    variant="link"
                    className="p-0 h-auto ml-2"
                    onClick={() => void validate()}
                  >
                    Re-validate
                  </Button>
                </AlertDescription>
              </Alert>

              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                <Card>
                  <CardContent className="p-4 text-center">
                    <div className="text-2xl font-bold text-gray-900">
                      {totalRecords.toLocaleString()}
                    </div>
                    <div className="text-sm text-gray-600">Total Records</div>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="p-4 text-center">
                    <div className="text-2xl font-bold text-green-600">
                      {deliverableCount.toLocaleString()}
                    </div>
                    <div className="text-sm text-gray-600">{live ? 'Deliverable' : 'Test recipients'}</div>
                  </CardContent>
                </Card>
                <Card>
                  <CardContent className="p-4 text-center">
                    <div className="text-2xl font-bold text-red-600">
                      {undeliverableCount.toLocaleString()}
                    </div>
                    <div className="text-sm text-gray-600">{live ? 'Undeliverable' : 'Excluded'}</div>
                  </CardContent>
                </Card>
              </div>

              {live && deliverableCount > 0 && <div className="bg-green-50 border border-green-200 rounded-lg p-4">
                <div className="flex items-center space-x-2">
                  <CheckCircle className="w-5 h-5 text-green-600" />
                  <span className="font-medium text-green-800">
                    {deliveryRate}% marked deliverable by AccuZip
                  </span>
                </div>
              </div>}

              {undeliverableCount > 0 && validationResults && selection && (
                <UndeliverablePanel
                  key={validationResults.jobId}
                  receipt={validationResults}
                  selection={selection}
                  onFailure={failure => hold(failure, validationResults)}
                />
              )}
            </div>
          )}
        </CardContent>
      </Card>
    </div>
  )
}
