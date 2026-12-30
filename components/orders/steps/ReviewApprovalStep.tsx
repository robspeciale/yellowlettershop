"use client"

import React from 'react'
import type { OrderStepProps } from '@/types/orders'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { ArchivedProof } from '@/components/orders/order-proof'
import { artworkMessage } from '@/lib/assets/artwork-limits'
import { textWarning } from '@/components/designer/text-review'
import { useCheckoutPreview } from '@/components/orders/checkout-preview'
import { Button } from '@/components/ui/button'
import { Checkbox } from '@/components/ui/checkbox'
import { Label } from '@/components/ui/label'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Separator } from '@/components/ui/separator'
import { 
  Eye, 
  CheckCircle, 
  AlertCircle,
  FileText,
  Users,
  MapPin,
  Palette,
  Mail,
  Calendar,
  DollarSign,
  Shield
} from 'lucide-react'
import { isMailFormatId, MAIL_FORMATS } from '@/components/designer/mail-spec'

export function ReviewApprovalStep({ orderState }: OrderStepProps) {
  const preview = useCheckoutPreview(orderState)
  const { pricing, url: proofUrl, loading: isGeneratingProof } = preview
  const design = orderState.designAndContent?.design ?? orderState.design
  const sender = (orderState.designAndContent?.contactCard ?? orderState.contactCard)?.contactCardData
  const mailing = orderState.campaignSettings?.mailingOptions ?? orderState.mailingOptions
  const campaign = orderState.campaignSettings?.campaignOptions ?? orderState.campaignOptions
  const format = design?.designJson?.formatId
  const validation = orderState.accuzipValidation ?? orderState.addressValidation
  const billablePieces = pricing?.recordCount ?? validation?.deliverableRecords ?? 0

  // pricePerPiece is the ALL-IN rate (total / pieces), so it must not label the
  // base-printing line — that read as "1.180 × 1 = $0.45".
  const printingUnitPrice = billablePieces > 0 ? (pricing?.basePrice ?? 0) / billablePieces : 0

  const getServiceLevelDescription = () => {
    switch (mailing?.serviceLevel) {
      case 'full_service':
        return 'Full Service: Print + Postage + Mail'
      case 'ship_processed':
        return 'Ship Processed: Print + Ship to You'
      case 'print_only':
        return 'Print Only: Digital Files'
      default:
        return 'Unknown Service'
    }
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="text-center">
        <h2 className="text-3xl font-bold text-gray-900 mb-2">Review & Approval</h2>
        <p className="text-gray-600">
          Review your order details and approve for processing
        </p>
      </div>

      {/* Order Summary */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center space-x-2">
            <FileText className="h-5 w-5" />
            <span>Order Summary</span>
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-6">
          {/* Mailing List */}
          <div className="flex items-start justify-between">
            <div className="flex items-center space-x-3">
              <Users className="h-5 w-5 text-gray-400" />
              <div>
                <div className="font-medium">Mailing List</div>
                <div className="text-sm text-gray-600">
                  {billablePieces} {validation?.validationMode === 'skipped_dev' ? 'test' : 'deliverable'}{' '}
                  {billablePieces === 1 ? 'address' : 'addresses'}
                  {validation?.validationMode === 'skipped_dev' && ', verification skipped'}
                </div>
              </div>
            </div>
            <Badge variant="outline">
              {orderState.listData?.dataSource?.replace('_', ' ').toUpperCase()}
            </Badge>
          </div>

          {/* Contact Card */}
          <div className="flex items-start justify-between">
            <div className="flex items-center space-x-3">
              <MapPin className="h-5 w-5 text-gray-400" />
              <div>
                <div className="font-medium">Sender Information</div>
                <div className="text-sm text-gray-600">
                  {[sender?.firstName, sender?.lastName].filter(Boolean).join(' ') || sender?.company || 'Check your sender'}
                </div>
              </div>
            </div>
            <Badge variant="outline">Contact Card</Badge>
          </div>

          {/* Design */}
          <div className="flex items-start justify-between">
            <div className="flex items-center space-x-3">
              <Palette className="h-5 w-5 text-gray-400" />
              <div>
                <div className="font-medium">Design</div>
                <div className="text-sm text-gray-600">
                  {isMailFormatId(format) ? MAIL_FORMATS[format].label : 'Saved design'}
                  {design?.variablesUsed && design.variablesUsed.length > 0 && (
                    <span> • {design.variablesUsed.length} variables</span>
                  )}
                </div>
              </div>
            </div>
            <Badge variant="outline">
              {design?.isCustomDesign ? 'Custom' : 'Template'}
            </Badge>
          </div>

          {/* Mailing Options */}
          <div className="flex items-start justify-between">
            <div className="flex items-center space-x-3">
              <Mail className="h-5 w-5 text-gray-400" />
              <div>
                <div className="font-medium">Service Level</div>
                <div className="text-sm text-gray-600">
                  {getServiceLevelDescription()}
                </div>
              </div>
            </div>
            <Badge variant="outline">
              {mailing?.serviceLevel?.replace('_', ' ').toUpperCase()}
            </Badge>
          </div>

          {/* Campaign Options */}
          {(campaign?.isSplitCampaign || campaign?.isRepeating) && (
            <div className="flex items-start justify-between">
              <div className="flex items-center space-x-3">
                <Calendar className="h-5 w-5 text-gray-400" />
                <div>
                  <div className="font-medium">Campaign Settings</div>
                  <div className="text-sm text-gray-600">
                    {campaign.isSplitCampaign &&
                      `${campaign.splitConfig?.numberOfDrops} drops`}
                    {campaign.isSplitCampaign && campaign.isRepeating && ' • '}
                    {campaign.isRepeating &&
                      `${campaign.repeatConfig?.repetitions} repetitions`}
                  </div>
                </div>
              </div>
              <Badge variant="outline">Advanced</Badge>
            </div>
          )}
        </CardContent>
      </Card>

      {/* Design Proof */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center space-x-2">
            <Eye className="h-5 w-5" />
            <span>Design Proof</span>
          </CardTitle>
          <CardDescription>
            Review your final design before production
          </CardDescription>
        </CardHeader>
        <CardContent className="px-3 sm:px-6">
          {isGeneratingProof ? (
            <div className="text-center py-8">
              <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
              <p className="text-muted-foreground">Generating proof...</p>
            </div>
          ) : proofUrl ? (
            <div className="space-y-4">
              <div className="min-w-0 space-y-3 rounded-lg border bg-muted p-2 text-foreground sm:p-4">
                <div>
                  <h4 className="font-medium">Design Proof Ready</h4>
                  <p role="status" className="text-sm text-muted-foreground">
                    {preview.checking ? 'Checking the saved draft…' : preview.enabled
                      ? 'All pages displayed. Confirm the design and terms below.'
                      : 'Open View and check every page of this sample for the first recipient before approving.'}
                  </p>
                </div>
                <ArchivedProof key={proofUrl} url={proofUrl} review={preview.review}
                  filename={`order-proof-${orderState.orderId || 'draft'}.pdf`} />
              </div>
              
              <Alert>
                <CheckCircle className="h-4 w-4" />
                <AlertDescription>
                  Please review the proof carefully. Once you approve the design below,
                  it will be locked and cannot be changed.
                </AlertDescription>
              </Alert>
            </div>
          ) : (
            <Alert>
              <AlertCircle className="h-4 w-4" />
              <AlertDescription>
                <p>{preview.error}</p>
                {preview.error === artworkMessage
                  ? <p>Go back to the design step, correct the artwork and save your changes.</p>
                  : textWarning(preview.error)
                  ? <p>Check your design, sender and mailing list. Save your changes and review the new proof.</p>
                  : orderState.orderId
                  ? <Button className="mt-3" variant="brand" onClick={() => void preview.retry()}>Retry preview</Button>
                  : <p>Save the draft first to retry.</p>}
              </AlertDescription>
            </Alert>
          )}
        </CardContent>
      </Card>

      {/* Pricing Breakdown */}
      {pricing && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center space-x-2">
              <DollarSign className="h-5 w-5" />
              <span>Pricing Breakdown</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="space-y-3">
              <div className="flex justify-between">
                <span>Base printing (${printingUnitPrice.toFixed(3)} × {billablePieces})</span>
                <span>${pricing.basePrice.toFixed(2)}</span>
              </div>
              
              {pricing.addOnServices.map((service) => (
                <div key={service.id} className="flex justify-between">
                  <span>{service.name} (${service.unitPrice.toFixed(2)} × {service.quantity})</span>
                  <span>${service.totalPrice.toFixed(2)}</span>
                </div>
              ))}
              
              {pricing.postageCharges > 0 && (
                <div className="flex justify-between">
                  <span>Postage charges</span>
                  <span>${pricing.postageCharges.toFixed(2)}</span>
                </div>
              )}
              
              {pricing.shippingCharges > 0 && (
                <div className="flex justify-between">
                  <span>Shipping charges</span>
                  <span>${pricing.shippingCharges.toFixed(2)}</span>
                </div>
              )}
              
              {pricing.taxAmount > 0 && (
                <div className="flex justify-between">
                  <span>Tax</span>
                  <span>${pricing.taxAmount.toFixed(2)}</span>
                </div>
              )}
              
              <Separator />

              <div className="flex justify-between font-bold text-lg">
                <span>Total</span>
                <span>${pricing.totalPrice.toFixed(2)}</span>
              </div>

              {billablePieces > 0 && (
                <div className="flex justify-between text-sm text-gray-500">
                  <span>All-in cost per piece</span>
                  <span>${pricing.pricePerPiece.toFixed(3)}</span>
                </div>
              )}
            </div>
          </CardContent>
        </Card>
      )}

      {isGeneratingProof && (
        <Card>
          <CardContent className="text-center py-8">
            <div className="animate-spin rounded-full h-12 w-12 border-b-2 border-blue-600 mx-auto mb-4"></div>
            <p className="text-gray-600">Calculating pricing...</p>
          </CardContent>
        </Card>
      )}

      {/* Approval Checkboxes */}
      <Card>
        <CardHeader>
          <CardTitle className="flex items-center space-x-2">
            <Shield className="h-5 w-5" />
            <span>Final Approval</span>
          </CardTitle>
          <CardDescription>
            Please confirm both items before proceeding to payment
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="flex items-start space-x-3">
            <Checkbox
              id="design-locked"
              disabled={!preview.enabled}
              checked={orderState.approval?.designLocked || false}
              onCheckedChange={(checked) => preview.approve('designLocked', checked === true)}
            />
            <div className="flex-1">
              <Label htmlFor="design-locked" className="font-medium cursor-pointer">
                I approve this design. Once I continue, it is locked for production and cannot be changed.
              </Label>
              <p className="text-sm text-muted-foreground mt-1">
                Please review the proof above carefully before checking this box.
              </p>
            </div>
          </div>

          <div className="flex items-start space-x-3">
            <Checkbox
              id="terms-accepted"
              disabled={!preview.enabled}
              checked={orderState.approval?.termsAccepted || false}
              onCheckedChange={(checked) => preview.approve('termsAccepted', checked === true)}
            />
            <div className="flex-1">
              <Label htmlFor="terms-accepted" className="font-medium cursor-pointer">
                I accept the Terms of Service and Privacy Policy, and I understand that all orders
                are non-refundable.
              </Label>
              <p className="text-sm text-muted-foreground mt-1">
                Your mailing list data is handled according to our Privacy Policy.
              </p>
            </div>
          </div>
        </CardContent>
      </Card>

      {/* Final Validation */}
      {preview.enabled && !preview.approved && (
        <Alert>
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>
            Please confirm both items above before proceeding to payment.
          </AlertDescription>
        </Alert>
      )}

      {preview.approved && (
        <Alert>
          <CheckCircle className="h-4 w-4" />
          <AlertDescription>
            Your order is ready for payment. Click continue to proceed to secure checkout.
          </AlertDescription>
        </Alert>
      )}

    </div>
  )
}
