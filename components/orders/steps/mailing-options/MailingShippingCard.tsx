"use client"

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import type { MailingOptionsConfig } from '@/types/orders'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { MapPin } from 'lucide-react'

interface MailingShippingCardProps {
  mailingOptions?: MailingOptionsConfig
  shippingAddress: Required<NonNullable<MailingOptionsConfig['shippingAddress']>>
  onShippingAddressChange: (field: string, value: string) => void
  onUseContactCardAddress: () => void
}

export function MailingShippingCard({
  mailingOptions, shippingAddress, onShippingAddressChange, onUseContactCardAddress,
}: MailingShippingCardProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center space-x-2">
          <MapPin className="h-5 w-5" />
          <span>Shipping Address</span>
        </CardTitle>
        <CardDescription>
          {mailingOptions?.serviceLevel === 'ship_processed'
            ? 'Where should we ship your printed mail pieces?'
            : 'Billing address for postage and shipping charges'
          }
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex justify-between items-center mb-4">
          <div className="text-sm text-gray-600">
            Use the same address as your contact card?
          </div>
          <Button variant="outline" size="sm" onClick={onUseContactCardAddress}>
            Use Contact Card Address
          </Button>
        </div>

        <div className="grid gap-4">
          <div>
            <Label htmlFor="address1">Address Line 1 *</Label>
            <Input
              id="address1"
              value={shippingAddress.address_line_1}
              onChange={(e) => onShippingAddressChange('address_line_1', e.target.value)}
              placeholder="123 Main Street"
            />
          </div>

          <div>
            <Label htmlFor="address2">Address Line 2</Label>
            <Input
              id="address2"
              value={shippingAddress.address_line_2}
              onChange={(e) => onShippingAddressChange('address_line_2', e.target.value)}
              placeholder="Suite 100"
            />
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            <div>
              <Label htmlFor="city">City *</Label>
              <Input
                id="city"
                value={shippingAddress.city}
                onChange={(e) => onShippingAddressChange('city', e.target.value)}
                placeholder="Anytown"
              />
            </div>

            <div>
              <Label htmlFor="state">State *</Label>
              <Input
                id="state"
                value={shippingAddress.state}
                onChange={(e) => onShippingAddressChange('state', e.target.value)}
                placeholder="CA"
                maxLength={2}
              />
            </div>

            <div>
              <Label htmlFor="zip">ZIP Code *</Label>
              <Input
                id="zip"
                value={shippingAddress.zip_code}
                onChange={(e) => onShippingAddressChange('zip_code', e.target.value)}
                placeholder="12345"
              />
            </div>
          </div>
        </div>
      </CardContent>
    </Card>
  )
}
