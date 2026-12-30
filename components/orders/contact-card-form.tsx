"use client"

import React, { useEffect, useRef, useState } from 'react'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { useDraftSession } from './private-draft-session'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
  DialogFooter,
} from '@/components/ui/dialog'
import { useToast } from '@/components/ui/use-toast'

interface ContactCardFormProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  onSuccess: () => void
}

const emptyForm = {
  name: '', company: '', first_name: '', last_name: '', street_address: '', suite_unit_apt: '',
  city: '', state: '', zip_code: '', email: '', phone: '',
}

export function ContactCardForm({ open, onOpenChange, onSuccess }: ContactCardFormProps) {
  const { toast } = useToast()
  const session = useDraftSession()
  const [isSubmitting, setIsSubmitting] = useState(false)
  const [formData, setFormData] = useState(emptyForm)
  const [error, setError] = useState('')
  const [uncertain, setUncertain] = useState(false)
  const attempt = useRef<string | undefined>(undefined)
  const active = useRef<AbortController | undefined>(undefined)
  useEffect(() => () => active.current?.abort(), [])

  async function handleSubmit(event: React.FormEvent) {
    event.preventDefault()
    if (active.current || session.signal.aborted) return
    const controller = new AbortController()
    active.current = controller
    const { signal } = controller
    const closed = () => signal.aborted || session.signal.aborted
    setIsSubmitting(true)
    setError('')
    try {
      const id = attempt.current ??= crypto.randomUUID()
      const details = Object.fromEntries(Object.entries(formData).map(([key, value]) => [key, value.trim()]))
      const sender = { ...details, id, is_default: false }
      const matches = (row: Record<string, unknown>) => row?.user_id === session.owner &&
        row.is_soft_deleted === false && Object.entries(sender).every(([key, value]) => row[key] === value)

      const response = await session.request('/api/contact-cards', {
        method: 'POST', signal, headers: { 'Content-Type': 'application/json' }, body: JSON.stringify(sender),
      }).catch(() => null)
      if (closed()) return
      if (response?.status === 400 || response?.status === 409) {
        setUncertain(false)
        setError(response.status === 409
          ? 'Check your saved cards before using this display name again.'
          : 'Check the required fields, ZIP code and phone number.')
        return
      }
      const receipt = response?.ok ? await response.json().catch(() => null) : null
      if (closed()) return
      if (!matches(receipt)) {
        // A lost reply can follow a successful insert. Look for this exact attempt before offering a retry.
        const check = await session.request('/api/contact-cards', { signal })
        const cards = check.ok ? await check.json() : null
        if (!Array.isArray(cards) || !cards.some(matches)) throw Error('Unconfirmed save')
      }
    } catch {
      if (!closed()) {
        setUncertain(true)
        setError('We could not confirm the save. Retry with these same details or close and check your saved cards.')
      }
      return
    } finally {
      active.current = undefined
      if (!closed()) setIsSubmitting(false)
    }
    if (closed()) return
    attempt.current = undefined
    setUncertain(false)
    setFormData(emptyForm)
    toast({ title: 'Contact card saved', description: 'Select the sender you want to use for this order.' })
    onOpenChange(false)
    onSuccess()
  }

  function handleInputChange(field: keyof typeof emptyForm, value: string) {
    if (active.current || uncertain) return
    attempt.current = undefined
    setError('')
    setFormData(prev => ({ ...prev, [field]: value }))
  }

  return (
    <Dialog open={open} onOpenChange={next => { if (!active.current) onOpenChange(next) }}>
      <DialogContent className="max-w-2xl max-h-[90vh] overflow-y-auto">
        <DialogHeader>
          <DialogTitle>Create Contact Card</DialogTitle>
          <DialogDescription>
            Add a new contact card for sender information on your mail pieces.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <fieldset disabled={isSubmitting || uncertain} className="grid min-w-0 grid-cols-1 gap-4 md:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="name">Display Name *</Label>
              <Input
                id="name"
                value={formData.name}
                onChange={(e) => handleInputChange('name', e.target.value)}
                placeholder="e.g., Main Office"
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="company">Company</Label>
              <Input
                id="company"
                value={formData.company}
                onChange={(e) => handleInputChange('company', e.target.value)}
                placeholder="Your Company Name"
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="first_name">First Name *</Label>
              <Input
                id="first_name"
                value={formData.first_name}
                onChange={(e) => handleInputChange('first_name', e.target.value)}
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="last_name">Last Name *</Label>
              <Input
                id="last_name"
                value={formData.last_name}
                onChange={(e) => handleInputChange('last_name', e.target.value)}
                required
              />
            </div>

            <div className="space-y-2 md:col-span-2">
              <Label htmlFor="street_address">Street Address *</Label>
              <Input
                id="street_address"
                value={formData.street_address}
                onChange={(e) => handleInputChange('street_address', e.target.value)}
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="suite_unit_apt">Suite/Unit/Apt</Label>
              <Input
                id="suite_unit_apt"
                value={formData.suite_unit_apt}
                onChange={(e) => handleInputChange('suite_unit_apt', e.target.value)}
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="city">City *</Label>
              <Input
                id="city"
                value={formData.city}
                onChange={(e) => handleInputChange('city', e.target.value)}
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="state">State *</Label>
              <Input
                id="state"
                pattern="[A-Z]{2}"
                title="Enter the two-letter state abbreviation."
                value={formData.state}
                onChange={(e) => handleInputChange('state', e.target.value.toUpperCase())}
                maxLength={2}
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="zip_code">ZIP Code *</Label>
              <Input
                id="zip_code"
                pattern="[0-9]{5}(-[0-9]{4})?"
                title="Enter a five-digit ZIP code or ZIP+4."
                value={formData.zip_code}
                onChange={(e) => handleInputChange('zip_code', e.target.value)}
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="email">Email *</Label>
              <Input
                id="email"
                type="email"
                value={formData.email}
                onChange={(e) => handleInputChange('email', e.target.value)}
                required
              />
            </div>

            <div className="space-y-2">
              <Label htmlFor="phone">Phone *</Label>
              <Input
                id="phone"
                type="tel"
                minLength={10}
                value={formData.phone}
                onChange={(e) => handleInputChange('phone', e.target.value)}
                required
              />
            </div>
          </fieldset>
          <p className="text-sm text-muted-foreground">
            Select this sender after saving. You can change your default in Contact Cards.
          </p>
          {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
          <DialogFooter className="gap-2">
            <Button type="button" variant="outline" onClick={() => onOpenChange(false)} disabled={isSubmitting}>
              {uncertain ? 'Close' : 'Cancel'}
            </Button>
            <Button type="submit" disabled={isSubmitting}>
              {isSubmitting ? 'Saving…' : uncertain ? 'Retry save' : 'Create Contact Card'}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
