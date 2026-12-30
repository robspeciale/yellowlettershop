"use client"

import React, { useState, useEffect, useRef } from 'react'
import { OrderStepProps, ContactCard } from '@/types/orders'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Button } from '@/components/ui/button'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { Badge } from '@/components/ui/badge'
import { 
  User, 
  Plus, 
  Check, 
  MapPin, 
  Mail, 
  Phone,
  Building,
  Star
} from 'lucide-react'
import { useOrderWorkflow } from '../OrderProvider'
import { ContactCardForm } from '../contact-card-form'
import { hasSavedSender } from '@/lib/orders/wizard-state'

export function ContactCardsStep({ orderState, onNext }: OrderStepProps) {
  const { updateOrderState, previousStep, senders } = useOrderWorkflow()
  const [showCreateForm, setShowCreateForm] = useState(false)
  const selected = orderState.designAndContent?.contactCard ?? orderState.contactCard
  const { cards: contactCards, pending, error, message, refresh } = senders
  const selectedCardId = senders.ready ? selected?.contactCardId : undefined
  const summary = senders.ready ? selected?.contactCardData : undefined
  const firstLoad = useRef(true)
  useEffect(() => {
    // A changed or removed selection must never become another brand's default.
    if (!firstLoad.current || pending) return
    firstLoad.current = false
    if (error || selected || orderState.contactCard || orderState.designAndContent?.contactCard) return
    const defaults = contactCards.filter(card => card.isDefault)
    if (defaults.length === 1) {
      const card = defaults[0]
      updateOrderState({ contactCard: { contactCardId: card.id, contactCardData: card } })
    }
  }, [contactCards, error, pending, selected, orderState.contactCard, orderState.designAndContent, updateOrderState])

  function handleCardSelect(card: ContactCard) {
    if (pending || error || selectedCardId === card.id) return
    updateOrderState({ contactCard: { contactCardId: card.id, contactCardData: card } })
  }
  const handleCreateNew = () => setShowCreateForm(true)
  const canProceed = () => senders.ready && hasSavedSender(orderState)
  if (!showCreateForm && (pending || error)) {
    return (
      <div className="mx-auto max-w-4xl space-y-3 py-6">
        <p role={error ? 'alert' : 'status'}>{message}</p>
        {error && <Button variant="outline" onClick={refresh}>Try again</Button>}
      </div>
    )
  }

  return (
    <div className="max-w-4xl mx-auto space-y-6">
      <div className="text-center">
        <h2 className="text-3xl font-bold text-gray-900 mb-2">Contact Cards</h2>
        <p className="text-gray-600">
          Choose the name and return address for this mailing.
        </p>
      </div>

      {message && selected && <Alert role="alert"><AlertDescription>{message}</AlertDescription></Alert>}
      {senders.incomplete > 0 && (
        <p role="status">Some senders need more information. Complete their details in Contact Cards before using them here.</p>
      )}

      {/* Contact Cards Grid */}
      {contactCards.length > 0 && (
        <div className="grid gap-4 md:grid-cols-2">
          {contactCards.map((card) => (
            <Card
              key={card.id}
              role="button"
              tabIndex={0}
              aria-pressed={selectedCardId === card.id}
              onKeyDown={event => {
                if (event.key === 'Enter' || event.key === ' ') {
                  event.preventDefault()
                  handleCardSelect(card)
                }
              }}
              className={`min-w-0 cursor-pointer break-words border-2 focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-blue-700 ${
                selectedCardId === card.id 
                  ? 'border-blue-500 bg-blue-50' 
                  : 'border-gray-200 hover:border-gray-300'
              }`}
              onClick={() => handleCardSelect(card)}
            >
              <CardHeader className="pb-3">
                <CardTitle className="flex flex-wrap items-center justify-between gap-2 text-lg">
                  <div className="flex items-center space-x-2">
                    <User className="h-5 w-5" />
                    <span>{card.firstName} {card.lastName}</span>
                  </div>
                  <div className="flex items-center space-x-2">
                    {card.isDefault && (
                      <Badge variant="secondary" className="text-xs">
                        <Star className="h-3 w-3 mr-1" />
                        Default
                      </Badge>
                    )}
                    {selectedCardId === card.id && (
                      <Check className="h-5 w-5 text-blue-600" />
                    )}
                  </div>
                </CardTitle>
              </CardHeader>
              <CardContent className="space-y-3">
                {card.company && (
                  <div className="flex items-center space-x-2 text-sm">
                    <Building className="h-4 w-4 text-gray-400" />
                    <span>{card.company}</span>
                  </div>
                )}
                
                <div className="flex items-start space-x-2 text-sm">
                  <MapPin className="h-4 w-4 text-gray-400 mt-0.5" />
                  <div>
                    <div>{card.address.address_line_1}</div>
                    {card.address.address_line_2 && (
                      <div>{card.address.address_line_2}</div>
                    )}
                    <div>
                      {card.address.city}, {card.address.state} {card.address.zip_code}
                    </div>
                  </div>
                </div>
                
                <div className="flex items-center space-x-2 text-sm">
                  <Mail className="h-4 w-4 text-gray-400" />
                  <span className="min-w-0 break-all">{card.email}</span>
                </div>
                
                <div className="flex items-center space-x-2 text-sm">
                  <Phone className="h-4 w-4 text-gray-400" />
                  <span>{card.phone}</span>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      {/* Create New Contact Card Button */}
      <Card className="border-2 border-dashed border-gray-300 hover:border-gray-400 transition-colors">
        <CardContent className="p-6">
          <Button 
            variant="ghost" 
            className="w-full h-auto p-6 flex flex-col items-center space-y-3"
            onClick={handleCreateNew}
          >
            <Plus className="h-8 w-8 text-gray-400" />
            <div className="text-center">
              <div className="font-medium text-gray-900">Create New Contact Card</div>
              <div className="text-sm text-gray-500">Add a new sender address</div>
            </div>
          </Button>
        </CardContent>
      </Card>

      {/* No Contact Cards State */}
      {contactCards.length === 0 && !showCreateForm && (
        <Card>
          <CardContent className="text-center py-12">
            <User className="h-16 w-16 text-gray-300 mx-auto mb-4" />
            <h3 className="text-lg font-medium text-gray-900 mb-2">No Contact Cards Found</h3>
            <p className="text-gray-600 mb-6">
              You need to create a contact card before proceeding with your order.
            </p>
            <Button onClick={handleCreateNew}>
              <Plus className="h-4 w-4 mr-2" />
              Create Your First Contact Card
            </Button>
          </CardContent>
        </Card>
      )}

      {/* Selected Card Summary */}
      {canProceed() && summary?.address && (
        <Card className="bg-green-50 border-green-200">
          <CardHeader>
            <CardTitle className="flex items-center space-x-2 text-green-800">
              <Check className="h-5 w-5" />
              <span>Selected Contact Card</span>
            </CardTitle>
          </CardHeader>
          <CardContent>
            <div className="grid gap-4 md:grid-cols-2">
              <div>
                <h4 className="font-medium text-green-800 mb-2">Sender information</h4>
                <div className="text-sm text-green-700 space-y-1">
                  <div>{summary.firstName} {summary.lastName}</div>
                  {summary.company && (
                    <div>{summary.company}</div>
                  )}
                  <div>{summary.address.address_line_1}</div>
                  {summary.address.address_line_2 && (
                    <div>{summary.address.address_line_2}</div>
                  )}
                  <div>
                    {summary.address.city}, {summary.address.state} {summary.address.zip_code}
                  </div>
                </div>
              </div>
              
              <div>
                <h4 className="font-medium text-green-800 mb-2">Available variables</h4>
                <div className="text-sm text-green-700 space-y-1">
                  <div><code>{"{{sender_first}}"}</code> - {summary.firstName}</div>
                  <div><code>{"{{sender_last}}"}</code> - {summary.lastName}</div>
                  <div><code>{"{{sender_company}}"}</code> - {summary.company || 'N/A'}</div>
                  <div><code>{"{{sender_phone}}"}</code> - {summary.phone}</div>
                  <div><code>{"{{sender_email}}"}</code> - {summary.email}</div>
                </div>
              </div>
            </div>
          </CardContent>
        </Card>
      )}

      {/* Contact Card Creation Form */}
      {showCreateForm && (
        <ContactCardForm open onOpenChange={setShowCreateForm} onSuccess={refresh} />
      )}

      {/* Navigation */}
      <div className="flex justify-between pt-6 border-t">
        <Button variant="outline" onClick={previousStep}>
          Back
        </Button>
        <Button 
          onClick={onNext}
          disabled={!canProceed()}
        >
          Continue to Design
        </Button>
      </div>
    </div>
  )
}