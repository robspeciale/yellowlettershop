"use client"

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import type { MailingOptionsConfig } from '@/types/orders'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Calculator, Clock } from 'lucide-react'
import type { PricingResult } from '@/lib/orders/pricing'

interface MailingPricingCardProps {
  mailingOptions?: MailingOptionsConfig
  deliverableRecords?: number
  pricingEstimate: PricingResult
  isCalculatingPricing: boolean
}

export function MailingPricingCard({
  mailingOptions, deliverableRecords, pricingEstimate, isCalculatingPricing,
}: MailingPricingCardProps) {
  const getEstimatedDelivery = () => {
    if (!mailingOptions?.serviceLevel) return null

    const businessDays = {
      'full_service': { min: 5, max: 7 },
      'ship_processed': { min: 2, max: 3 },
      'print_only': { min: 0, max: 1 }
    }[mailingOptions.serviceLevel]

    if (!businessDays) return null

    const startDate = new Date()
    const endDate = new Date()
    endDate.setDate(startDate.getDate() + businessDays.max)

    return {
      text: businessDays.min === businessDays.max
        ? `${businessDays.min} business day${businessDays.min === 1 ? '' : 's'}`
        : `${businessDays.min}-${businessDays.max} business days`,
      date: endDate.toLocaleDateString()
    }
  }

  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center space-x-2">
          <Calculator className="h-5 w-5" />
          <span>Pricing Estimate</span>
        </CardTitle>
        <CardDescription>
          Estimated costs for {deliverableRecords || 0} deliverable pieces
        </CardDescription>
      </CardHeader>
      <CardContent>
        {isCalculatingPricing ? (
          <div className="flex items-center space-x-2 text-gray-600">
            <div className="animate-spin rounded-full h-4 w-4 border-b-2 border-blue-600"></div>
            <span>Calculating pricing...</span>
          </div>
        ) : (
          <div className="space-y-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <div className="space-y-2">
                <div className="flex justify-between">
                  <span className="text-gray-600">Printing:</span>
                  <span className="font-medium">${pricingEstimate.printing?.toFixed(2)}</span>
                </div>
                {pricingEstimate.postage && (
                  <div className="flex justify-between">
                    <span className="text-gray-600">Postage:</span>
                    <span className="font-medium">${pricingEstimate.postage?.toFixed(2)}</span>
                  </div>
                )}
                {pricingEstimate.shipping && (
                  <div className="flex justify-between">
                    <span className="text-gray-600">Shipping:</span>
                    <span className="font-medium">${pricingEstimate.shipping?.toFixed(2)}</span>
                  </div>
                )}
              </div>

              <div className="space-y-2">
                {pricingEstimate.discount && (
                  <div className="flex justify-between text-green-600">
                    <span>Volume Discount:</span>
                    <span className="font-medium">-${pricingEstimate.discount?.toFixed(2)}</span>
                  </div>
                )}
                <div className="flex justify-between text-lg font-bold border-t pt-2">
                  <span>Total:</span>
                  <span>${pricingEstimate.total?.toFixed(2)}</span>
                </div>
                <div className="text-sm text-gray-600">
                  ${(pricingEstimate.total / (deliverableRecords || 1)).toFixed(3)} per piece
                </div>
              </div>
            </div>

            {getEstimatedDelivery() && (
              <Alert>
                <Clock className="h-4 w-4" />
                <AlertDescription>
                  Estimated delivery: {getEstimatedDelivery()?.text} (by {getEstimatedDelivery()?.date})
                </AlertDescription>
              </Alert>
            )}
          </div>
        )}
      </CardContent>
    </Card>
  )
}
