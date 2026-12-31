"use client"

import React, { useState, useEffect } from 'react'
import type { OrderStepProps, MailingOptionsConfig } from '@/types/orders'
import type { PricingResult } from '@/lib/orders/pricing'
import { Button } from '@/components/ui/button'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Package, Info, AlertCircle, Clock } from 'lucide-react'
import { useOrderWorkflow } from '../OrderProvider'
import { MailingServiceCard } from './mailing-options/MailingServiceCard'
import { MailingFormatCard } from './mailing-options/MailingFormatCard'
import { MailingPostageCard } from './mailing-options/MailingPostageCard'
import { MailingPricingCard } from './mailing-options/MailingPricingCard'
import { MailingShippingCard } from './mailing-options/MailingShippingCard'

export function MailingOptionsStep({ orderState }: OrderStepProps) {
  const { updateOrderState, nextStep, previousStep } = useOrderWorkflow()
  const [shippingAddress, setShippingAddress] = useState({
    address_line_1: '',
    address_line_2: '',
    city: '',
    state: '',
    zip_code: ''
  })
  const [pricingEstimate, setPricingEstimate] = useState<PricingResult | null>(null)
  const [isCalculatingPricing, setIsCalculatingPricing] = useState(false)

  // Spread base for partial updates — required fields are always overwritten by
  // the handler (service-level change) or guarded by render conditions that only
  // appear once a service level is selected, so these fallbacks are never the
  // persisted runtime values.
  const baseOptions: MailingOptionsConfig =
    orderState.mailingOptions ?? { serviceLevel: 'full_service', includePostage: false }

  // Load user's default shipping address if available
  useEffect(() => {
    if (orderState.contactCard?.contactCardData) {
      setShippingAddress({
        address_line_1: orderState.contactCard.contactCardData.address.address_line_1,
        address_line_2: orderState.contactCard.contactCardData.address.address_line_2 || '',
        city: orderState.contactCard.contactCardData.address.city,
        state: orderState.contactCard.contactCardData.address.state,
        zip_code: orderState.contactCard.contactCardData.address.zip_code
      })

      // Auto-update if no mailing options set yet
      if (!orderState.mailingOptions) {
        updateOrderState({
          mailingOptions: {
            serviceLevel: 'full_service',
            includePostage: true,
            postageType: 'first_class_forever',
            mailPieceFormat: 'postcard_4x6',
            paperStock: 'standard_14pt',
            finish: 'matte',
            shippingAddress: orderState.contactCard.contactCardData.address
          }
        })
      }
    }
  }, [orderState.contactCard])

  const handleServiceLevelChange = (serviceLevel: 'full_service' | 'ship_processed' | 'print_only') => {
    updateOrderState({
      mailingOptions: {
        ...baseOptions,
        serviceLevel,
        // Reset postage/shipping options based on service level
        includePostage: serviceLevel === 'full_service',
        shippingAddress: serviceLevel === 'print_only' ? undefined : shippingAddress
      }
    })
  }

  const handlePostageTypeChange = (postageType: 'first_class_forever' | 'first_class_discounted' | 'standard') => {
    updateOrderState({
      mailingOptions: {
        ...baseOptions,
        postageType
      }
    })
    calculatePricing()
  }

  const handleFormatChange = (field: string, value: string) => {
    updateOrderState({
      mailingOptions: {
        ...baseOptions,
        [field]: value
      }
    })
    calculatePricing()
  }

  const calculatePricing = async () => {
    if (!orderState.accuzipValidation?.deliverableRecords) return

    setIsCalculatingPricing(true)
    try {
      const response = await fetch('/api/orders/calculate-pricing', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          mailingOptions: orderState.mailingOptions,
          recordCount: orderState.accuzipValidation.deliverableRecords
        })
      })

      if (response.ok) {
        const pricing = await response.json()
        setPricingEstimate(pricing)
      }
    } catch (error) {
      console.error('Pricing calculation error:', error)
    } finally {
      setIsCalculatingPricing(false)
    }
  }

  // Calculate pricing when component mounts or key options change
  useEffect(() => {
    if (orderState.mailingOptions && orderState.accuzipValidation?.deliverableRecords) {
      calculatePricing()
    }
  }, [orderState.mailingOptions?.serviceLevel, orderState.accuzipValidation?.deliverableRecords])

  const handleIncludePostageChange = (includePostage: boolean) => {
    updateOrderState({
      mailingOptions: {
        ...baseOptions,
        includePostage,
        postageType: includePostage ? 'first_class_forever' : undefined
      }
    })
  }

  const handleShippingAddressChange = (field: string, value: string) => {
    const updatedAddress = { ...shippingAddress, [field]: value }
    setShippingAddress(updatedAddress)

    updateOrderState({
      mailingOptions: {
        ...baseOptions,
        shippingAddress: updatedAddress
      }
    })
  }

  const useContactCardAddress = () => {
    if (orderState.contactCard?.contactCardData) {
      const contactAddress = orderState.contactCard.contactCardData.address
      setShippingAddress({
        address_line_1: contactAddress.address_line_1,
        address_line_2: contactAddress.address_line_2 || '',
        city: contactAddress.city,
        state: contactAddress.state,
        zip_code: contactAddress.zip_code
      })

      updateOrderState({
        mailingOptions: {
          ...baseOptions,
          shippingAddress: contactAddress
        }
      })
    }
  }

  const canProceed = () => {
    if (!orderState.mailingOptions?.serviceLevel) return false

    const {
      serviceLevel,
      includePostage,
      shippingAddress: shipping,
      mailPieceFormat,
      paperStock,
      finish
    } = orderState.mailingOptions

    // For print_only, no additional requirements
    if (serviceLevel === 'print_only') return true

    // For ship_processed and full_service, need format options
    if (serviceLevel === 'ship_processed' || serviceLevel === 'full_service') {
      if (!mailPieceFormat || !paperStock || !finish) return false

      // Need shipping address
      if (!shipping?.address_line_1 || !shipping?.city || !shipping?.state || !shipping?.zip_code) {
        return false
      }
    }

    // For full_service, postage is required
    if (serviceLevel === 'full_service' && !includePostage) return false

    return true
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="text-center">
        <h2 className="text-3xl font-bold text-gray-900 mb-2">Mailing Options</h2>
        <p className="text-gray-600">
          Choose how you want your mail pieces processed and delivered
        </p>
      </div>

      {/* Service Level Selection */}
      <MailingServiceCard
        mailingOptions={orderState.mailingOptions}
        onServiceLevelChange={handleServiceLevelChange}
      />

      {/* Mail Piece Format & Options */}
      {(orderState.mailingOptions?.serviceLevel === 'full_service' ||
        orderState.mailingOptions?.serviceLevel === 'ship_processed') && (
        <MailingFormatCard mailingOptions={orderState.mailingOptions} onFormatChange={handleFormatChange} />
      )}

      {/* Postage Options - Only show for full_service */}
      {orderState.mailingOptions?.serviceLevel === 'full_service' && (
        <MailingPostageCard
          mailingOptions={orderState.mailingOptions}
          onIncludePostageChange={handleIncludePostageChange}
          onPostageTypeChange={handlePostageTypeChange}
        />
      )}

      {/* Pricing Estimate */}
      {pricingEstimate && (
        <MailingPricingCard
          mailingOptions={orderState.mailingOptions}
          deliverableRecords={orderState.accuzipValidation?.deliverableRecords}
          pricingEstimate={pricingEstimate}
          isCalculatingPricing={isCalculatingPricing}
        />
      )}

      {/* Shipping Address - Only show for ship_processed and full_service */}
      {(orderState.mailingOptions?.serviceLevel === 'ship_processed' ||
        orderState.mailingOptions?.serviceLevel === 'full_service') && (
        <MailingShippingCard
          mailingOptions={orderState.mailingOptions}
          shippingAddress={shippingAddress}
          onShippingAddressChange={handleShippingAddressChange}
          onUseContactCardAddress={useContactCardAddress}
        />
      )}

      {/* Information Alerts */}
      {orderState.mailingOptions?.serviceLevel === 'full_service' && (
        <Alert>
          <Info className="h-4 w-4" />
          <AlertDescription>
            Full service includes CASS-certified addressing, printing, postage, and USPS drop-off.
            Your mail will be processed and mailed within 3-5 business days.
          </AlertDescription>
        </Alert>
      )}

      {orderState.mailingOptions?.serviceLevel === 'ship_processed' && (
        <Alert>
          <Clock className="h-4 w-4" />
          <AlertDescription>
            Printed mail pieces will be shipped to your address within 2-3 business days.
            You&apos;ll need to apply postage and mail locally.
          </AlertDescription>
        </Alert>
      )}

      {orderState.mailingOptions?.serviceLevel === 'print_only' && (
        <Alert>
          <Package className="h-4 w-4" />
          <AlertDescription>
            You&apos;ll receive print-ready PDF files optimized for commercial printing.
            Files will be available for download immediately after order completion.
          </AlertDescription>
        </Alert>
      )}

      {/* Validation Errors */}
      {!canProceed() && orderState.mailingOptions?.serviceLevel && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>
            Please complete all required fields for your selected service level.
          </AlertDescription>
        </Alert>
      )}

      {/* Navigation */}
      <div className="flex justify-between pt-6 border-t">
        <Button variant="outline" onClick={previousStep}>
          Back
        </Button>
        <Button
          onClick={nextStep}
          disabled={!canProceed()}
        >
          {orderState.mailingOptions?.serviceLevel === 'full_service'
            ? 'Continue to Campaign Setup'
            : 'Continue to Review'
          }
        </Button>
      </div>
    </div>
  )
}
