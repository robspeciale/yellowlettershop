"use client"

import { Button } from '@/components/ui/button'
import { useOrderWorkflow } from './OrderProvider'
import { OrderState, ORDER_STEPS } from '@/types/orders'

export function OrderNavigation({ orderState }: { orderState: OrderState }) {
  const { nextStep, previousStep, validateCurrentStep, saveDraft } = useOrderWorkflow()
  const key = ORDER_STEPS[orderState.step - 1]?.key
  const next = ORDER_STEPS[orderState.step]
  // The inner design and campaign tabs own their navigation. Payment owns submission.
  const tabbed = key === 'design_and_content' || key === 'campaign_settings'
  if (!orderState.isDraft) return null

  return (
    <div className="flex flex-wrap justify-between gap-3">
      {!tabbed && orderState.step > 1 && (
        <Button variant="outline" onClick={previousStep}>Back</Button>
      )}
      {key !== 'payment' && (orderState.listData?.uploadedFile
        ? <p>Confirm the column mapping to save this upload.</p>
        : <Button variant="outline" onClick={() => void saveDraft()}>Save draft</Button>)}
      {!tabbed && next && (
        <Button onClick={nextStep} disabled={!validateCurrentStep().canProceed}>
          Continue to {next.name}
        </Button>
      )}
    </div>
  )
}
