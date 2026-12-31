"use client"

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import type { MailingOptionsConfig } from '@/types/orders'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Badge } from '@/components/ui/badge'
import { Truck } from 'lucide-react'

interface MailingServiceCardProps {
  mailingOptions?: MailingOptionsConfig
  onServiceLevelChange: (serviceLevel: MailingOptionsConfig['serviceLevel']) => void
}

const getServiceDescription = (service: string) => {
  switch (service) {
    case 'full_service':
      return 'We handle everything: printing, postage, and mailing'
    case 'ship_processed':
      return 'We print and ship to you for local mailing'
    case 'print_only':
      return 'Digital files only - you handle printing and mailing'
    default:
      return ''
  }
}

export function MailingServiceCard({ mailingOptions, onServiceLevelChange }: MailingServiceCardProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center space-x-2">
          <Truck className="h-5 w-5" />
          <span>Service Level</span>
        </CardTitle>
        <CardDescription>
          Select the level of service you need for your mailing campaign
        </CardDescription>
      </CardHeader>
      <CardContent>
        <RadioGroup
          value={mailingOptions?.serviceLevel || ''}
          onValueChange={onServiceLevelChange}
        >
          <div className="space-y-4">
            {/* Full Service */}
            <div className="flex items-start space-x-3 p-4 border rounded-lg hover:bg-gray-50">
              <RadioGroupItem value="full_service" id="full_service" className="mt-1" />
              <div className="flex-1">
                <Label htmlFor="full_service" className="text-base font-medium cursor-pointer">
                  Full Service Mailing
                </Label>
                <p className="text-sm text-gray-600 mt-1">
                  {getServiceDescription('full_service')}
                </p>
                <div className="flex items-center space-x-4 mt-2">
                  <Badge variant="secondary">Printing Included</Badge>
                  <Badge variant="secondary">Postage Included</Badge>
                  <Badge variant="secondary">USPS Drop-off</Badge>
                </div>
              </div>
            </div>

            {/* Ship Processed */}
            <div className="flex items-start space-x-3 p-4 border rounded-lg hover:bg-gray-50">
              <RadioGroupItem value="ship_processed" id="ship_processed" className="mt-1" />
              <div className="flex-1">
                <Label htmlFor="ship_processed" className="text-base font-medium cursor-pointer">
                  Ship Processed
                </Label>
                <p className="text-sm text-gray-600 mt-1">
                  {getServiceDescription('ship_processed')}
                </p>
                <div className="flex items-center space-x-4 mt-2">
                  <Badge variant="secondary">Printing Included</Badge>
                  <Badge variant="outline">Shipping to You</Badge>
                  <Badge variant="outline">You Mail Locally</Badge>
                </div>
              </div>
            </div>

            {/* Print Only */}
            <div className="flex items-start space-x-3 p-4 border rounded-lg hover:bg-gray-50">
              <RadioGroupItem value="print_only" id="print_only" className="mt-1" />
              <div className="flex-1">
                <Label htmlFor="print_only" className="text-base font-medium cursor-pointer">
                  Print-Ready Files Only
                </Label>
                <p className="text-sm text-gray-600 mt-1">
                  {getServiceDescription('print_only')}
                </p>
                <div className="flex items-center space-x-4 mt-2">
                  <Badge variant="outline">Digital Download</Badge>
                  <Badge variant="outline">DIY Printing</Badge>
                  <Badge variant="outline">DIY Mailing</Badge>
                </div>
              </div>
            </div>
          </div>
        </RadioGroup>
      </CardContent>
    </Card>
  )
}
