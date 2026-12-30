"use client"

import { useEffect, useState } from 'react'
import type { OrderStepProps } from '@/types/orders'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { CheckCircle } from 'lucide-react'
import { useOrderWorkflow } from '../OrderProvider'
import { MailingOptionsStep } from './MailingOptionsStep'
import { CampaignSetupStep } from './CampaignSetupStep'

export function CampaignSettingsStep({ orderState }: OrderStepProps) {
  const { estimate, updateOrderState, nextStep, previousStep, saveDraft, validateCurrentStep } = useOrderWorkflow()
  const [activeTab, setActiveTab] = useState<'mailing' | 'campaign'>('mailing')
  const validation = validateCurrentStep()
  const mailingOptions = orderState.campaignSettings?.mailingOptions ?? orderState.mailingOptions
  const campaignOptions = orderState.campaignSettings?.campaignOptions ?? orderState.campaignOptions
  const step: OrderStepProps = {
    orderState: { ...orderState, mailingOptions, campaignOptions },
    onUpdateState: updateOrderState,
    onNext: nextStep,
    onBack: previousStep,
    onSaveDraft: () => { void saveDraft() },
    validation,
  }

  // Never reopen Campaign Setup when a replacement price arrives. Give the
  // customer the opportunity to see the new estimate before continuing.
  useEffect(() => {
    if (!estimate.ready) setActiveTab('mailing')
  }, [estimate.ready])
  const select = (value: string) => setActiveTab(value === 'campaign' && estimate.ready ? 'campaign' : 'mailing')

  return (
    <Card className="min-w-0">
      <CardHeader className="p-4 sm:p-6">
        <CardTitle>Campaign Settings</CardTitle>
        <CardDescription>
          Check the mailing estimate, then confirm how to send your order.
        </CardDescription>
      </CardHeader>
      <CardContent className="px-3 sm:px-6">
        <Tabs value={estimate.ready ? activeTab : 'mailing'} onValueChange={select}>
          <TabsList aria-label="Campaign settings" className="grid h-auto w-full grid-cols-2">
            <TabsTrigger value="mailing" className="h-full min-w-0 gap-1 whitespace-normal px-1 text-center">
              {estimate.ready && <CheckCircle className="hidden h-4 w-4 shrink-0 text-green-600 sm:block" aria-hidden />}
              <span>1. Mailing Options</span>
            </TabsTrigger>
            <TabsTrigger value="campaign" disabled={!estimate.ready}
              className="h-full min-w-0 gap-1 whitespace-normal px-1 text-center">
              {validation.canProceed && <CheckCircle className="hidden h-4 w-4 shrink-0 text-green-600 sm:block" aria-hidden />}
              <span>2. Campaign Setup</span>
            </TabsTrigger>
          </TabsList>
          <TabsContent value="mailing" className="mt-6">
            <MailingOptionsStep {...step} onNext={() => select('campaign')} />
          </TabsContent>
          <TabsContent value="campaign" className="mt-6">
            {estimate.ready && <CampaignSetupStep {...step} onBack={() => select('mailing')} />}
          </TabsContent>
        </Tabs>
        {validation.canProceed && estimate.price && (
          <div className="mt-6 space-y-1 rounded-lg border border-green-200 bg-green-50 p-4 text-sm text-green-800">
            <h3 className="font-medium">Campaign Summary</h3>
            <p>Full service · Single mailing</p>
            <p className="break-words">Estimated total ${estimate.price.total.toFixed(2)}</p>
            <p>Review the current quote and proof before approval.</p>
          </div>
        )}
      </CardContent>
    </Card>
  )
}
