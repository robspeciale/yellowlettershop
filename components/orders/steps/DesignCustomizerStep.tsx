"use client"

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { OrderStepProps } from '@/types/orders'
import { hasSavedArtwork } from '@/lib/orders/wizard-state'
import { MAIL_FORMATS, isMailFormatId } from '@/components/designer/mail-spec'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { Palette, ExternalLink, Type, CheckCircle, AlertCircle } from 'lucide-react'
import { useOrderWorkflow } from '../OrderProvider'

export function DesignCustomizerStep({ orderState, onBack, onNext }: OrderStepProps) {
  const { leaveDraft } = useOrderWorkflow()
  const router = useRouter()
  const [opening, setOpening] = useState(false)
  const design = orderState.designAndContent?.design ?? orderState.design
  const variables = design?.variablesUsed ?? []
  const format: unknown = design?.designJson?.formatId
  const formatName = isMailFormatId(format) ? MAIL_FORMATS[format].label : undefined
  const hasDesign = hasSavedArtwork(orderState)

  const openFullDesigner = async () => {
    setOpening(true)
    await leaveDraft(id => {
      if (id) router.push('/design/customize?draftId=' + encodeURIComponent(id))
    }, true)
    setOpening(false)
  }

  return (
    <div className="mx-auto max-w-3xl space-y-6">
      <div className="text-center">
        <h2 className="mb-2 text-3xl font-bold text-gray-900">Design Your Mail Piece</h2>
        <p className="text-gray-600">
          Choose the mail piece size in the designer.
        </p>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="flex items-center space-x-2">
            <Palette className="h-5 w-5" />
            <span>Design</span>
          </CardTitle>
          <CardDescription>
            Select Next in the designer to save your artwork and return to this order.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {hasDesign ? (
            <Alert>
              <CheckCircle className="h-4 w-4" />
              <AlertDescription>
                {formatName} saved. {variables.length} personalization variable
                {variables.length === 1 ? '' : 's'} detected.
              </AlertDescription>
            </Alert>
          ) : (
            <Alert variant="destructive">
              <AlertCircle className="h-4 w-4" />
              <AlertDescription>
                {design ? 'Check the saved design, size and orientation before continuing.' :
                  'A saved design is required. New print designs are currently paused.'}
              </AlertDescription>
            </Alert>
          )}
          <Button disabled={opening} onClick={openFullDesigner} className="w-full sm:w-auto">
            <ExternalLink className="mr-2 h-4 w-4" />
            {opening ? "Opening designer…" : "Open Designer"}
          </Button>
        </CardContent>
      </Card>

      {variables.length > 0 && (
        <Card>
          <CardHeader>
            <CardTitle className="flex items-center space-x-2">
              <Type className="h-5 w-5" />
              <span>Personalization Variables</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="flex flex-wrap gap-2">
              {variables.map((variable) => (
                <Badge key={variable} variant="outline" className="font-mono text-xs">
                  {`{{${variable}}}`}
                </Badge>
              ))}
            </div>
          </CardContent>
        </Card>
      )}

      <div className="flex justify-between border-t pt-6">
        <Button variant="outline" onClick={onBack}>
          Back
        </Button>
        <Button onClick={onNext} disabled={!hasDesign}>
          Continue to Mailing Options
        </Button>
      </div>
    </div>
  )
}
