"use client"

import React, { useEffect } from 'react'
import { OrderStepProps, MailingOptionsConfig } from '@/types/orders'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Alert, AlertDescription } from '@/components/ui/alert'
import {
  Truck,
  Mail,
  MapPin,
  Info,
  AlertCircle,
  Ruler,
  Calculator
} from 'lucide-react'
import { useOrderWorkflow } from '../OrderProvider'
import { MAIL_FORMATS, isMailFormatId } from '@/components/designer/mail-spec'
import { bulkPostageMinimum, eligiblePostage } from '@/lib/orders/pricing'

export function MailingOptionsStep({ orderState, onNext }: OrderStepProps) {
  const { updateOrderState, previousStep, estimate } = useOrderWorkflow()
  const format = (orderState.designAndContent?.design ?? orderState.design)?.designJson?.formatId
  const designFormat = isMailFormatId(format) ? format : undefined
  const validation = orderState.accuzipValidation ?? orderState.addressValidation
  const count = validation?.deliverableRecords ?? 0
  const minimum = bulkPostageMinimum(designFormat)
  const validPostage = eligiblePostage(orderState.mailingOptions?.postageType, count, designFormat)
  const { price: pricingEstimate, error: priceError, pending: isCalculatingPricing } = estimate
  const contact = (orderState.designAndContent?.contactCard ?? orderState.contactCard)?.contactCardData
  const shippingAddress = orderState.mailingOptions?.shippingAddress ?? {
    address_line_1: '', address_line_2: '', city: '', state: '', zip_code: '',
  }

  const baseOptions: MailingOptionsConfig =
    orderState.mailingOptions ?? { serviceLevel: 'full_service', includePostage: false }

  // Load user's default shipping address if available
  useEffect(() => {
    if (contact && !orderState.mailingOptions && designFormat) {
      updateOrderState({
        mailingOptions: {
          serviceLevel: 'full_service',
          includePostage: true,
          postageType: 'first_class_forever',
          mailPieceFormat: designFormat,
          paperStock: 'standard_14pt',
          finish: 'matte',
          shippingAddress: contact.address
        }
      })
    }
  }, [contact, orderState.mailingOptions, designFormat, updateOrderState])

  const chooseFullService = () => {
    updateOrderState({
      mailingOptions: {
        ...baseOptions,
        serviceLevel: 'full_service',
        includePostage: true,
        mailPieceFormat: designFormat,
        paperStock: baseOptions.paperStock ?? 'standard_14pt',
        finish: baseOptions.finish ?? 'matte',
        shippingAddress,
      }
    })
  }

  const handlePostageTypeChange = (postageType: 'first_class_forever' | 'first_class_discounted' | 'standard') => {
    updateOrderState({
      mailingOptions: {
        ...baseOptions,
        includePostage: true,
        postageType
      }
    })
  }

  const handleFormatChange = (field: string, value: string) => {
    updateOrderState({
      mailingOptions: {
        ...baseOptions,
        [field]: value
      }
    })
  }

  const handleShippingAddressChange = (field: string, value: string) => {
    updateOrderState({
      mailingOptions: { ...baseOptions, shippingAddress: { ...shippingAddress, [field]: value } }
    })
  }

  const useContactCardAddress = () => {
    if (contact?.address) {
      updateOrderState({ mailingOptions: { ...baseOptions, shippingAddress: contact.address } })
    }
  }

  const fullService = orderState.mailingOptions?.serviceLevel === 'full_service'
  const getPostageDescription = (type: string) => {
    switch (type) {
      case 'first_class_forever':
        return 'No minimum quantity for this option. Availability depends on your design.'
      case 'first_class_discounted':
      case 'standard':
        return minimum ? `Requires at least ${minimum} deliverable pieces and an available rate` : 'Choose a design size first'
      default:
        return ''
    }
  }

  return (
    <div className="mx-auto max-w-4xl space-y-6 break-words">
      <div className="text-center">
        <h2 className="text-3xl font-bold text-gray-900 mb-2">Mailing Options</h2>
        <p className="text-gray-600">
          Review the paper, finish and postage for your mailing.
        </p>
      </div>

      <Card>
        <CardHeader className="p-4 sm:p-6">
          <CardTitle className="flex items-center gap-2">
            <Truck className="h-5 w-5" />
            <span>Full Service Mailing</span>
          </CardTitle>
          <CardDescription>
            We check availability and prices for each full-service mailing. Other services are paused.
          </CardDescription>
        </CardHeader>
        {!fullService && (
          <CardContent className="px-4 sm:px-6">
            {orderState.mailingOptions && (
              <p role="status" className="mb-3 text-sm">Your saved service is unavailable. You can keep this draft or change the service.</p>
            )}
            <Button className="h-auto whitespace-normal" disabled={!designFormat} onClick={chooseFullService}>Choose full service</Button>
          </CardContent>
        )}
      </Card>

      {/* Mail Piece Format & Options */}
      {fullService && (
        <Card>
          <CardHeader className="p-4 sm:p-6">
            <CardTitle className="flex items-center space-x-2">
              <Ruler className="h-5 w-5" />
              <span>Mail Piece Format</span>
            </CardTitle>
            <CardDescription>
              To change the size, edit your design.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-6 px-4 sm:px-6">
            <div>
              <Label>Format & Size</Label>
              <p>{designFormat ? MAIL_FORMATS[designFormat].label : 'Save a design with a valid size.'}</p>
              {designFormat && baseOptions.mailPieceFormat !== designFormat && (
                <Button variant="outline" className="mt-2 h-auto whitespace-normal"
                  onClick={() => handleFormatChange('mailPieceFormat', designFormat)}>
                  Use saved design size
                </Button>
              )}
            </div>

            {/* Paper Stock */}
            <div>
              <Label className="text-base font-medium mb-3 block">Paper Stock</Label>
              <RadioGroup
                aria-label="Paper stock"
                value={orderState.mailingOptions?.paperStock ?? ''}
                onValueChange={(value) => handleFormatChange('paperStock', value)}
              >
                <div className="space-y-2">
                  <div className="flex items-center space-x-2">
                    <RadioGroupItem value="standard_14pt" id="standard_14pt" />
                    <Label htmlFor="standard_14pt" className="cursor-pointer">
                      <span className="font-medium">14pt Cardstock</span>
                      <span className="text-sm text-gray-600 ml-2">Standard thickness</span>
                    </Label>
                  </div>

                  <div className="flex items-center space-x-2">
                    <RadioGroupItem value="premium_16pt" id="premium_16pt" />
                    <Label htmlFor="premium_16pt" className="cursor-pointer">
                      <span className="font-medium">16pt Cardstock</span>
                      <span className="text-sm text-gray-600 ml-2">Premium thickness</span>
                    </Label>
                  </div>

                  <div className="flex items-center space-x-2">
                    <RadioGroupItem value="luxury_18pt" id="luxury_18pt" />
                    <Label htmlFor="luxury_18pt" className="cursor-pointer">
                      <span className="font-medium">18pt Cardstock</span>
                      <span className="text-sm text-gray-600 ml-2">Luxury thickness</span>
                    </Label>
                  </div>
                </div>
              </RadioGroup>
            </div>

            {/* Finish Options */}
            <div>
              <Label className="text-base font-medium mb-3 block">Finish</Label>
              <RadioGroup
                aria-label="Finish"
                value={orderState.mailingOptions?.finish ?? ''}
                onValueChange={(value) => handleFormatChange('finish', value)}
              >
                <div className="grid gap-2 sm:grid-cols-3">
                  <div className="flex items-center space-x-2">
                    <RadioGroupItem value="matte" id="matte" />
                    <Label htmlFor="matte" className="cursor-pointer">Non-gloss (matte)</Label>
                  </div>

                  <div className="flex items-center space-x-2">
                    <RadioGroupItem value="gloss" id="gloss" />
                    <Label htmlFor="gloss" className="cursor-pointer">Gloss</Label>
                  </div>

                  <div className="flex items-center space-x-2">
                    <RadioGroupItem value="uv_coating" id="uv_coating" />
                    <Label htmlFor="uv_coating" className="cursor-pointer">UV Coating</Label>
                  </div>
                </div>
              </RadioGroup>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Postage Options - Only show for full_service */}
      {orderState.mailingOptions?.serviceLevel === 'full_service' && (
        <Card>
          <CardHeader className="p-4 sm:p-6">
            <CardTitle className="flex items-center space-x-2">
              <Mail className="h-5 w-5" />
              <span>Postage Options</span>
            </CardTitle>
            <CardDescription>
              Select the postage type for your mail pieces
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 px-4 sm:px-6">
            <RadioGroup
              aria-label="Postage type"
              value={validPostage && orderState.mailingOptions?.includePostage ? orderState.mailingOptions?.postageType : ''}
              onValueChange={handlePostageTypeChange}
            >
              <div className="space-y-3 sm:ml-6">
                <div className="flex items-center space-x-2">
                  <RadioGroupItem value="first_class_forever" id="forever" disabled={!eligiblePostage('first_class_forever', count, designFormat)} />
                  <Label htmlFor="forever" className="cursor-pointer">
                    <div>
                      <div className="font-medium">First-Class Forever Stamps</div>
                      <div className="text-sm text-gray-600">
                        {getPostageDescription('first_class_forever')}
                      </div>
                    </div>
                  </Label>
                </div>

                <div className="flex items-center space-x-2">
                  <RadioGroupItem value="first_class_discounted" id="discounted" disabled={!eligiblePostage('first_class_discounted', count, designFormat)} />
                  <Label htmlFor="discounted" className="cursor-pointer">
                    <div>
                      <div className="font-medium">First-Class Discounted</div>
                      <div className="text-sm text-gray-600">
                        {getPostageDescription('first_class_discounted')}
                      </div>
                    </div>
                  </Label>
                </div>

                <div className="flex items-center space-x-2">
                  <RadioGroupItem value="standard" id="standard" disabled={!eligiblePostage('standard', count, designFormat)} />
                  <Label htmlFor="standard" className="cursor-pointer">
                    <div>
                      <div className="font-medium">Standard Mail</div>
                      <div className="text-sm text-gray-600">
                        {getPostageDescription('standard')}
                      </div>
                    </div>
                  </Label>
                </div>
              </div>
            </RadioGroup>
          </CardContent>
        </Card>
      )}

      {/* Pricing Estimate */}
      {priceError && (
        <Alert variant="destructive">
          <AlertDescription>{priceError}</AlertDescription>
          {estimate.retry && (
            <Button type="button" variant="outline" className="mt-3 text-foreground" onClick={estimate.retry}>
              Retry estimate
            </Button>
          )}
        </Alert>
      )}
      {isCalculatingPricing && <p role="status">Checking the price for this mailing…</p>}
      {pricingEstimate && (
        <Card>
          <CardHeader className="p-4 sm:p-6">
            <CardTitle className="flex items-center space-x-2">
              <Calculator className="h-5 w-5" />
              <span>Pricing Estimate</span>
            </CardTitle>
            <CardDescription>
              Estimated cost for {pricingEstimate.recordCount === 1 ? 'one piece' : `${pricingEstimate.recordCount} pieces`}
            </CardDescription>
          </CardHeader>
          <CardContent className="px-4 sm:px-6">
            <div className="space-y-4">
              <div className="grid gap-4 sm:grid-cols-2">
                <div className="space-y-2">
                  <div className="flex flex-wrap justify-between gap-1">
                    <span className="text-gray-600">Printing:</span>
                    <span className="font-medium">${pricingEstimate.printing.toFixed(2)}</span>
                  </div>
                  <div className="flex flex-wrap justify-between gap-1">
                    <span className="text-gray-600">Postage:</span>
                    <span className="font-medium">${pricingEstimate.postage.toFixed(2)}</span>
                  </div>
                </div>

                <div className="space-y-2">
                  {!!pricingEstimate.discount && (
                    <div className="flex flex-wrap justify-between gap-1 text-green-600">
                      <span>Volume Discount:</span>
                      <span className="font-medium">-${pricingEstimate.discount.toFixed(2)}</span>
                    </div>
                  )}
                  <div role="status" className="flex flex-wrap justify-between gap-1 text-lg font-bold border-t pt-2">
                    <span>Total:</span>
                    <span>${pricingEstimate.total.toFixed(2)}</span>
                  </div>
                  <div className="text-sm text-gray-600">
                    ${pricingEstimate.pricePerPiece.toFixed(3)} per piece
                  </div>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {fullService && (
        <Card>
          <CardHeader className="p-4 sm:p-6">
            <CardTitle className="flex items-center space-x-2">
              <MapPin className="h-5 w-5" />
              <span>Shipping Address</span>
            </CardTitle>
            <CardDescription>
              Confirm the address for this mailing. It does not replace your return address.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4 px-4 sm:px-6">
            <div className="flex flex-wrap justify-between items-center gap-2 mb-4">
              <div className="text-sm text-gray-600">
                Use the same address as your contact card?
              </div>
              <Button variant="outline" size="sm" className="h-auto whitespace-normal" disabled={!contact?.address} onClick={useContactCardAddress}>
                Use Contact Card Address
              </Button>
            </div>

            <div className="grid gap-4">
              <div>
                <Label htmlFor="address1">Address Line 1 *</Label>
                <Input
                  id="address1"
                  value={shippingAddress.address_line_1}
                  onChange={(e) => handleShippingAddressChange('address_line_1', e.target.value)}
                  placeholder="123 Main Street"
                />
              </div>

              <div>
                <Label htmlFor="address2">Address Line 2</Label>
                <Input
                  id="address2"
                  value={shippingAddress.address_line_2 ?? ''}
                  onChange={(e) => handleShippingAddressChange('address_line_2', e.target.value)}
                  placeholder="Suite 100"
                />
              </div>

              <div className="grid gap-4 md:grid-cols-3">
                <div>
                  <Label htmlFor="city">City *</Label>
                  <Input
                    id="city"
                    value={shippingAddress.city}
                    onChange={(e) => handleShippingAddressChange('city', e.target.value)}
                    placeholder="Anytown"
                  />
                </div>

                <div>
                  <Label htmlFor="state">State *</Label>
                  <Input
                    id="state"
                    value={shippingAddress.state}
                    onChange={(e) => handleShippingAddressChange('state', e.target.value)}
                    placeholder="CA"
                    maxLength={2}
                  />
                </div>

                <div>
                  <Label htmlFor="zip">ZIP Code *</Label>
                  <Input
                    id="zip"
                    value={shippingAddress.zip_code}
                    onChange={(e) => handleShippingAddressChange('zip_code', e.target.value)}
                    placeholder="12345"
                  />
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Information Alerts */}
      {orderState.mailingOptions?.serviceLevel === 'full_service' && (
        <Alert role="note">
          <Info className="h-4 w-4" />
          <AlertDescription>
            {validation?.validationMode === 'skipped_dev'
              ? 'Test order only. Addresses were not verified. We will not send this mailing.'
              : 'Full service includes printing, postage and USPS drop-off.'}
          </AlertDescription>
        </Alert>
      )}

      {/* Validation Errors */}
      {!estimate.ready && !priceError && !isCalculatingPricing && fullService && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>
            Complete the required address fields to continue.
          </AlertDescription>
        </Alert>
      )}

      {/* Navigation */}
      <div className="flex flex-wrap justify-between gap-2 pt-6 border-t">
        <Button variant="outline" onClick={previousStep}>
          Back
        </Button>
        <Button
          onClick={onNext}
          className="h-auto whitespace-normal"
          disabled={!estimate.ready}
        >
          Continue to Campaign Setup
        </Button>
      </div>
    </div>
  )
}
