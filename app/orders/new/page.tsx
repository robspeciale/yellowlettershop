"use client"

import { Suspense } from 'react'
import dynamic from 'next/dynamic'
import { useSearchParams, useRouter } from 'next/navigation'
import { ListSourcingUnavailable } from '@/components/list-builder/unavailable'
import { OrderProvider } from '@/components/orders/OrderProvider'
import { PrivateDraftSession } from '@/components/orders/private-draft-session'
import { DraftLoader, InvalidDraft, useDraftVisit } from '@/components/orders/draft-visit'
import { OrderStepper } from '@/components/orders/OrderStepper'
import { OrderNavigation } from '@/components/orders/OrderNavigation'
import { DataAndMappingStep } from '@/components/orders/steps/DataAndMappingStep'
import { AddressValidationStep } from '@/components/orders/steps/AddressValidationStep'
import { DesignAndContentStep } from '@/components/orders/steps/DesignAndContentStep'
import { CampaignSettingsStep } from '@/components/orders/steps/CampaignSettingsStep'
import { ReviewApprovalStep } from '@/components/orders/steps/ReviewApprovalStep'
import { ORDER_STEPS, OrderEntryPoint, OrderState } from '@/types/orders'
import { Button } from '@/components/ui/button'
import { ArrowLeft } from 'lucide-react'
import { useOrderWorkflow } from '@/components/orders/OrderProvider'

// Opening a draft or following a completed order must not initialize Stripe.
const PaymentStep = dynamic(() => import('@/components/orders/steps/PaymentStep').then(m => m.PaymentStep), {
  loading: () => <p role="status">Loading payment options…</p>,
})

export default function NewOrderPage() {
  return (
    <Suspense fallback={
      <div className="min-h-screen bg-gray-50 flex items-center justify-center">
        <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600" />
      </div>
    }>
      <NewOrderPageInner />
    </Suspense>
  )
}

function NewOrderPageInner() {
  const target = useDraftVisit(useSearchParams().toString())
  const router = useRouter()
  const { route } = target.open
  if (route.unavailable && target.changing) return <p role="status">Opening your order…</p>
  if (route.invalid) return <InvalidDraft />
  const searchParams = new URLSearchParams(route.query)
  const requestedDraft = route.draft
  // Draft links must still open the owner's saved work, even with a stale source parameter.
  if (!requestedDraft && searchParams.getAll('source').includes('list_builder')) {
    return <ListSourcingUnavailable />
  }

  if (!requestedDraft && (searchParams.has('reorderId') || searchParams.getAll('source').includes('previous_orders_reorder'))) {
    return (
      <main className="mx-auto max-w-lg space-y-4 px-6 py-12">
        <h1 className="text-2xl font-semibold">Repeat orders are unavailable</h1>
        <p>No recipients, approvals or payments were copied.</p>
        <Button onClick={() => router.replace('/orders/new')}>Start a new order</Button>
      </main>
    )
  }

  // Determine entry point from URL parameters
  const getEntryPoint = (): OrderEntryPoint => {
    const source = searchParams.get('source')
    const templateId = searchParams.get('templateId')
    const listId = searchParams.get('listId')

    if (templateId) return 'template_gallery'
    if (listId) return 'mailing_list_manager'
    if (source === 'quick_order') return 'quick_order'
    if (source === 'design_tool') return 'design_tool_save'
    
    return 'dashboard_create_new'
  }

  // Initialize order state based on entry point
  const initializeOrderState = (): Partial<OrderState> => {
    const entryPoint = getEntryPoint()
    const templateId = searchParams.get('templateId')
    const listId = searchParams.get('listId')

    const baseState: Partial<OrderState> = {
      step: 1,
      totalSteps: ORDER_STEPS.length,
      entryPoint,
      isDraft: true,
      createdAt: new Date(),
      updatedAt: new Date(),
      dataAndMapping: {
        listData: {
          useMailingData: true // Default to using mailing data
        }
      },
      // Legacy support
      listData: {
        useMailingData: true
      },
      validationErrors: {}
    }

    // Customize based on entry point
    switch (entryPoint) {
      case 'template_gallery':
        if (templateId) {
          baseState.designAndContent = {
            design: {
              designId: '',
              templateId,
              designJson: null,
              variablesUsed: [],
              isCustomDesign: false
            }
          }
          // Legacy support
          baseState.design = {
            designId: '',
            templateId,
            designJson: null,
            variablesUsed: [],
            isCustomDesign: false
          }
        }
        break

      case 'mailing_list_manager':
        if (listId) {
          baseState.dataAndMapping = {
            listData: {
              useMailingData: true,
              dataSource: 'mlm_select',
              selectedListId: listId
            }
          }
          // Legacy support
          baseState.listData = {
            useMailingData: true,
            dataSource: 'mlm_select',
            selectedListId: listId
          }
          baseState.step = 1 // Start with data and mapping step
        }
        break

      case 'quick_order':
        baseState.dataAndMapping = {
          listData: {
            useMailingData: true,
            dataSource: 'manual_entry',
            manualRecords: []
          }
        }
        // Legacy support
        baseState.listData = {
          useMailingData: true,
          dataSource: 'manual_entry',
          manualRecords: []
        }
        break

    }

    return baseState
  }

  return (
    <PrivateDraftSession key={target.open.sequence}>
      <OrderProvider initialState={initializeOrderState()} registerDraft={target.register} currentVisit={target.current}>
        {(orderState) => (
          <DraftLoader target={target}>
            <OrderContent orderState={orderState} router={router} />
          </DraftLoader>
        )}
      </OrderProvider>
    </PrivateDraftSession>
  )
}

function OrderContent({ orderState, router }: { orderState: OrderState, router: ReturnType<typeof useRouter> }) {
  const { updateOrderState, validateCurrentStep, nextStep, previousStep, saveDraft, senders, goToStep, paymentLocked, leaveDraft, saveNotice } = useOrderWorkflow()
  // After a hold request the payment screen shows only progress or a
  // read-only status check. A sender failure must not replace that warning.
  const checkSender = orderState.isDraft && orderState.step > 3 && !paymentLocked

  const renderCurrentStep = (step: number, orderState: OrderState) => {
    const stepConfig = ORDER_STEPS.find(s => s.id === step)
    if (!stepConfig) return null

    const commonProps = {
      orderState,
      onUpdateState: updateOrderState,
      onNext: nextStep,
      onBack: previousStep,
      onSaveDraft: saveDraft,
      validation: validateCurrentStep()
    }

    switch (stepConfig.key) {
      case 'data_and_mapping':
        return <DataAndMappingStep {...commonProps} />
      case 'address_validation':
        return <AddressValidationStep {...commonProps} />
      case 'design_and_content':
        return <DesignAndContentStep {...commonProps} />
      case 'campaign_settings':
        return <CampaignSettingsStep {...commonProps} />
      case 'review':
        return <ReviewApprovalStep {...commonProps} />
      case 'payment':
        return <PaymentStep {...commonProps} />
      default:
        return null
    }
  }

  return (
    <div className="min-h-screen bg-gray-50">
      {/* Header */}
      <div className="bg-white border-b border-gray-200">
        <div className="w-full px-4 sm:px-6 lg:px-8 py-4">
          <div className="flex items-center justify-between">
            <div className="flex items-center space-x-4">
              <Button
                variant="ghost"
                size="sm"
                disabled={paymentLocked}
                onClick={() => void leaveDraft(() => router.back())}
                className="flex items-center space-x-2"
              >
                <ArrowLeft className="h-4 w-4" />
                <span>Back</span>
              </Button>
              <div>
                <h1 className="text-2xl font-semibold text-gray-900">Create New Order</h1>
                <p className="text-gray-600">
                  {orderState.entryPoint === 'template_gallery' && 'Using selected template'}
                  {orderState.entryPoint === 'mailing_list_manager' && 'Using selected mailing list'}
                  {orderState.entryPoint === 'list_builder' && 'Use your own contacts'}
                  {orderState.entryPoint === 'previous_orders_reorder' && 'Review the saved draft'}
                  {orderState.entryPoint === 'quick_order' && 'Single mail piece'}
                  {orderState.entryPoint === 'design_tool_save' && 'Using your saved design'}
                  {orderState.entryPoint === 'dashboard_create_new' && 'Complete order workflow'}
                </p>
              </div>
            </div>

            {orderState.isDraft && (
              <div aria-live="polite" className="text-sm text-gray-500">
                {saveNotice || (orderState.lastSaved
                  ? 'Draft saved ' + new Date(orderState.lastSaved).toLocaleTimeString()
                  : 'Draft not yet saved')}
              </div>
            )}
          </div>
        </div>
      </div>

      {/* Order Stepper */}
      <div hidden={paymentLocked} className="bg-white border-b border-gray-200">
        <div className="w-full px-4 sm:px-6 lg:px-8 py-4">
          <OrderStepper
            currentStep={orderState.step}
            orderState={orderState}
          />
        </div>
      </div>

      {/* Main Content */}
      <div className="w-full px-4 sm:px-6 lg:px-8 py-8">
        {checkSender && !senders.ready && (
          <div className="mx-auto max-w-xl space-y-4">
            <p role={senders.pending ? 'status' : 'alert'}>{senders.message}</p>
            {!senders.pending && (
              <div className="flex flex-wrap gap-3">
                <Button onClick={() => goToStep(3)}>Review sender</Button>
                {senders.error && <Button variant="outline" onClick={senders.refresh}>Try again</Button>}
              </div>
            )}
          </div>
        )}
        <div hidden={checkSender && !senders.ready}>
          {(!checkSender || senders.matches) && renderCurrentStep(orderState.step, orderState)}
        </div>
      </div>

      {/* Main Navigation */}
      <div className="bg-white border-t border-gray-200">
        <div className="w-full px-4 sm:px-6 lg:px-8 py-6">
          {!paymentLocked && (!checkSender || senders.ready) && <OrderNavigation orderState={orderState} />}
        </div>
      </div>
    </div>
  )
}
