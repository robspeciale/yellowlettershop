"use client"

import { useEffect } from 'react'
import type { OrderStepProps } from '@/types/orders'
import { Button } from '@/components/ui/button'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'

export function CampaignSetupStep({ orderState, onUpdateState, onBack, onNext, validation }: OrderStepProps) {
  const campaign = orderState.campaignOptions
  const count = (orderState.accuzipValidation ?? orderState.addressValidation)?.deliverableRecords
  const unsupported = campaign?.isSplitCampaign || campaign?.isRepeating || campaign?.scheduledStartDate
  useEffect(() => {
    if (!campaign) {
      onUpdateState({ campaignOptions: { isSplitCampaign: false, isRepeating: false } })
    }
  }, [campaign, onUpdateState])

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <Card>
        <CardHeader>
          <CardTitle>Single order</CardTitle>
        </CardHeader>
        <CardContent className="space-y-4">
          <p>{count === 1 ? 'One mail piece.' : `${count} pieces in one mailing.`}</p>
          <p>We need your proof approval, successful payment and a separate printer review before production.</p>
          <p>Scheduled and repeat orders are unavailable.</p>
          {unsupported && (
            <Alert>
              <AlertDescription>
                This draft uses a previous scheduling option. Confirm one mailing to clear that schedule.
              </AlertDescription>
              <Button onClick={() => onUpdateState({ campaignOptions: { isSplitCampaign: false, isRepeating: false } })}>
                Use one mailing
              </Button>
            </Alert>
          )}
        </CardContent>
      </Card>
      <div className="flex flex-wrap justify-between gap-2 pt-6 border-t">
        <Button variant="outline" onClick={onBack}>Back</Button>
        <Button className="h-auto whitespace-normal" disabled={!validation.canProceed} onClick={onNext}>
          Continue to Review
        </Button>
      </div>
    </div>
  )
}
