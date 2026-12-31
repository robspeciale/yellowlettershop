"use client"

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import type { MailingOptionsConfig } from '@/types/orders'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Checkbox } from '@/components/ui/checkbox'
import { Mail } from 'lucide-react'

interface MailingPostageCardProps {
  mailingOptions?: MailingOptionsConfig
  onIncludePostageChange: (includePostage: boolean) => void
  onPostageTypeChange: (postageType: NonNullable<MailingOptionsConfig['postageType']>) => void
}

const getPostageDescription = (type: string) => {
  switch (type) {
    case 'first_class_forever':
      return 'Standard First-Class Forever stamps ($0.73 each)'
    case 'first_class_discounted':
      return 'Discounted First-Class postage (requires 200+ pieces, ~$0.60 each)'
    case 'standard':
      return 'Standard/Marketing Mail (bulk rates, 3-10 day delivery, ~$0.25 each)'
    default:
      return ''
  }
}

export function MailingPostageCard({
  mailingOptions, onIncludePostageChange, onPostageTypeChange,
}: MailingPostageCardProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center space-x-2">
          <Mail className="h-5 w-5" />
          <span>Postage Options</span>
        </CardTitle>
        <CardDescription>
          Select the postage type for your mail pieces
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-4">
        <div className="flex items-center space-x-2">
          <Checkbox
            id="include-postage"
            checked={mailingOptions?.includePostage || false}
            onCheckedChange={onIncludePostageChange}
          />
          <Label htmlFor="include-postage" className="font-medium">
            Include postage (required for full service)
          </Label>
        </div>

        {mailingOptions?.includePostage && (
          <RadioGroup
            value={mailingOptions?.postageType || ''}
            onValueChange={onPostageTypeChange}
          >
            <div className="space-y-3 ml-6">
              <div className="flex items-center space-x-2">
                <RadioGroupItem value="first_class_forever" id="forever" />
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
                <RadioGroupItem value="first_class_discounted" id="discounted" />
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
                <RadioGroupItem value="standard" id="standard" />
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
        )}
      </CardContent>
    </Card>
  )
}
