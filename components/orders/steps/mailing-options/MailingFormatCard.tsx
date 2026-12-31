"use client"

import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import type { MailingOptionsConfig } from '@/types/orders'
import { Label } from '@/components/ui/label'
import { RadioGroup, RadioGroupItem } from '@/components/ui/radio-group'
import { Ruler } from 'lucide-react'

interface MailingFormatCardProps {
  mailingOptions?: MailingOptionsConfig
  onFormatChange: (field: string, value: string) => void
}

const getFormatDescription = (format: string) => {
  switch (format) {
    case 'postcard_4x6':
      return '4" x 6" postcard - Most economical option'
    case 'postcard_5x7':
      return '5" x 7" postcard - Larger format for more impact'
    case 'letter_8_5x11':
      return '8.5" x 11" letter - Full page format'
    case 'letter_folded':
      return '8.5" x 11" folded - Bi-fold or tri-fold options'
    default:
      return ''
  }
}

export function MailingFormatCard({ mailingOptions, onFormatChange }: MailingFormatCardProps) {
  return (
    <Card>
      <CardHeader>
        <CardTitle className="flex items-center space-x-2">
          <Ruler className="h-5 w-5" />
          <span>Mail Piece Format</span>
        </CardTitle>
        <CardDescription>
          Choose the size and format for your mail pieces
        </CardDescription>
      </CardHeader>
      <CardContent className="space-y-6">
        {/* Format Selection */}
        <div>
          <Label className="text-base font-medium mb-3 block">Format & Size</Label>
          <RadioGroup
            value={mailingOptions?.mailPieceFormat || 'postcard_4x6'}
            onValueChange={(value) => onFormatChange('mailPieceFormat', value)}
          >
            <div className="grid gap-3 sm:grid-cols-2">
              <div className="flex items-center space-x-2 p-3 border rounded hover:bg-gray-50">
                <RadioGroupItem value="postcard_4x6" id="postcard_4x6" />
                <Label htmlFor="postcard_4x6" className="cursor-pointer flex-1">
                  <div className="font-medium">4&quot; x 6&quot; Postcard</div>
                  <div className="text-sm text-gray-600">{getFormatDescription('postcard_4x6')}</div>
                </Label>
              </div>

              <div className="flex items-center space-x-2 p-3 border rounded hover:bg-gray-50">
                <RadioGroupItem value="postcard_5x7" id="postcard_5x7" />
                <Label htmlFor="postcard_5x7" className="cursor-pointer flex-1">
                  <div className="font-medium">5&quot; x 7&quot; Postcard</div>
                  <div className="text-sm text-gray-600">{getFormatDescription('postcard_5x7')}</div>
                </Label>
              </div>

              <div className="flex items-center space-x-2 p-3 border rounded hover:bg-gray-50">
                <RadioGroupItem value="letter_8_5x11" id="letter_8_5x11" />
                <Label htmlFor="letter_8_5x11" className="cursor-pointer flex-1">
                  <div className="font-medium">8.5&quot; x 11&quot; Letter</div>
                  <div className="text-sm text-gray-600">{getFormatDescription('letter_8_5x11')}</div>
                </Label>
              </div>

              <div className="flex items-center space-x-2 p-3 border rounded hover:bg-gray-50">
                <RadioGroupItem value="letter_folded" id="letter_folded" />
                <Label htmlFor="letter_folded" className="cursor-pointer flex-1">
                  <div className="font-medium">Folded Letter</div>
                  <div className="text-sm text-gray-600">{getFormatDescription('letter_folded')}</div>
                </Label>
              </div>
            </div>
          </RadioGroup>
        </div>

        {/* Paper Stock */}
        <div>
          <Label className="text-base font-medium mb-3 block">Paper Stock</Label>
          <RadioGroup
            value={mailingOptions?.paperStock || 'standard_14pt'}
            onValueChange={(value) => onFormatChange('paperStock', value)}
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
                  <span className="text-sm text-gray-600 ml-2">Premium thickness (+$0.05/piece)</span>
                </Label>
              </div>

              <div className="flex items-center space-x-2">
                <RadioGroupItem value="luxury_18pt" id="luxury_18pt" />
                <Label htmlFor="luxury_18pt" className="cursor-pointer">
                  <span className="font-medium">18pt Cardstock</span>
                  <span className="text-sm text-gray-600 ml-2">Luxury thickness (+$0.10/piece)</span>
                </Label>
              </div>
            </div>
          </RadioGroup>
        </div>

        {/* Finish Options */}
        <div>
          <Label className="text-base font-medium mb-3 block">Finish</Label>
          <RadioGroup
            value={mailingOptions?.finish || 'matte'}
            onValueChange={(value) => onFormatChange('finish', value)}
          >
            <div className="grid gap-2 sm:grid-cols-3">
              <div className="flex items-center space-x-2">
                <RadioGroupItem value="matte" id="matte" />
                <Label htmlFor="matte" className="cursor-pointer">Matte</Label>
              </div>

              <div className="flex items-center space-x-2">
                <RadioGroupItem value="gloss" id="gloss" />
                <Label htmlFor="gloss" className="cursor-pointer">Gloss (+$0.02/piece)</Label>
              </div>

              <div className="flex items-center space-x-2">
                <RadioGroupItem value="uv_coating" id="uv_coating" />
                <Label htmlFor="uv_coating" className="cursor-pointer">UV Coating (+$0.05/piece)</Label>
              </div>
            </div>
          </RadioGroup>
        </div>
      </CardContent>
    </Card>
  )
}
