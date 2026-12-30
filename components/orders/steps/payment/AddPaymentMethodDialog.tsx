'use client'

import { useEffect, useRef, useState } from 'react'
import { loadStripe } from '@stripe/stripe-js/pure'
import { useDraftSession } from '../../private-draft-session'
import { Elements, PaymentElement, useElements, useStripe } from '@stripe/react-stripe-js'
import {
  Dialog,
  DialogContent,
  DialogDescription,
  DialogHeader,
  DialogTitle,
} from '@/components/ui/dialog'
import { Button } from '@/components/ui/button'
import { Alert, AlertDescription } from '@/components/ui/alert'
import { AlertCircle, Lock } from 'lucide-react'

// A saved-card list, draft restore or failed eligibility check needs no
// Stripe script. Load it only for setup or a matching card challenge.
const publishableKey = process.env.NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY
let client: ReturnType<typeof loadStripe> | undefined
export function paymentClient() {
  if (!publishableKey) return null
  return client ??= loadStripe(publishableKey)
}

interface Props {
  open: boolean
  onOpenChange: (open: boolean) => void
  /** Called with the newly saved payment method id so the caller can select it. */
  onAdded: (paymentMethodId: string) => void
  canSave: () => boolean
}

/** The form itself — must live inside <Elements> to use the Stripe hooks. */
function CardForm({ onAdded, onClose, canSave }: Pick<Props, 'onAdded' | 'canSave'> & { onClose: () => void }) {
  const session = useDraftSession()
  const stripe = useStripe()
  const elements = useElements()
  const [error, setError] = useState<string | null>(null)
  const [isSaving, setIsSaving] = useState(false)

  const active = useRef(false)
  const saving = useRef(false)
  useEffect(() => {
    active.current = true
    return () => { active.current = false }
  }, [])

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault()
    if (!canSave() || !stripe || !elements || saving.current || session.signal.aborted) return
    saving.current = true
    setIsSaving(true)
    setError(null)
    try {
      await session.verifyOwner()
      if (!active.current || session.signal.aborted || !canSave()) return
      const result = await stripe.confirmSetup({ elements, redirect: 'if_required' })
      await session.verifyOwner()
      if (!active.current || session.signal.aborted || !canSave()) return
      if (result.error) {
        setError('Check your card details and try again.')
        return
      }

      const paymentMethod = result.setupIntent?.payment_method
      const paymentMethodId = typeof paymentMethod === 'string' ? paymentMethod : paymentMethod?.id
      if (result.setupIntent?.status !== 'succeeded' || !paymentMethodId || !/^pm_[a-zA-Z0-9]+$/.test(paymentMethodId)) {
        setError('Reload your saved cards to check whether this card was added.')
        return
      }
      onAdded(paymentMethodId)
      onClose()
    } catch {
      if (active.current && !session.signal.aborted) {
        setError('Check your saved cards before trying again.')
      }
    } finally {
      saving.current = false
      if (active.current && !session.signal.aborted) setIsSaving(false)
    }
  }

  return (
    <form onSubmit={handleSubmit} className="space-y-4">
      <PaymentElement options={{ layout: 'tabs' }} />

      {error && (
        <Alert variant="destructive">
          <AlertCircle className="h-4 w-4" />
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      <p className="flex items-center gap-1.5 text-xs text-muted-foreground">
        <Lock className="h-3 w-3" />
        Your card is stored by Stripe. It is authorized at checkout and only charged
        after you approve your proof.
      </p>

      <div className="flex justify-end gap-2 pt-1">
        <Button type="button" variant="outline" onClick={onClose} disabled={isSaving}>
          Cancel
        </Button>
        <Button type="submit" disabled={!canSave() || !stripe || !elements || isSaving}>
          {isSaving ? 'Saving…' : 'Save card'}
        </Button>
      </div>
    </form>
  )
}

/**
 * Collects a card via Stripe's Payment Element against a SetupIntent, so a
 * first-time customer can attach a payment method without being charged.
 */
export function AddPaymentMethodDialog({ open, onOpenChange, onAdded, canSave }: Props) {
  const session = useDraftSession()
  const [clientSecret, setClientSecret] = useState<string | null>(null)
  const [loadError, setLoadError] = useState<string | null>(null)
  const [isDark, setIsDark] = useState(false)

  useEffect(() => {
    if (!open || !publishableKey) {
      // Drop the secret on close so re-opening starts a fresh SetupIntent.
      setClientSecret(null)
      setLoadError(null)
      return
    }

    setIsDark(document.documentElement.classList.contains('dark'))

    let cancelled = false
    const controller = new AbortController()
    void Promise.resolve().then(async () => {
      if (cancelled) return
      try {
        const res = await session.request('/api/payments/setup-intent', { method: 'POST', signal: controller.signal })
        const body = await res.json()
        if (cancelled || session.signal.aborted) return
        await session.verifyOwner()
        if (cancelled || session.signal.aborted) return
        if (!res.ok || typeof body?.clientSecret !== 'string' || !body.clientSecret) throw Error('Could not start card setup')
        setClientSecret(body.clientSecret)
      } catch {
        if (!cancelled && !session.signal.aborted) {
          setLoadError('Could not start card setup. Check your saved payment methods before trying again.')
        }
      }
    })

    return () => {
      cancelled = true
      controller.abort()
    }
  }, [open, session])

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Add a payment method</DialogTitle>
          <DialogDescription>
            Your card is authorized when you place the order and charged only after you
            approve the proof.
          </DialogDescription>
        </DialogHeader>

        {!publishableKey ? (
          <Alert variant="destructive">
            <AlertCircle className="h-4 w-4" />
            <AlertDescription>
              Card payments are not configured. Please contact support.
            </AlertDescription>
          </Alert>
        ) : loadError ? (
          <Alert variant="destructive">
            <AlertCircle className="h-4 w-4" />
            <AlertDescription>{loadError}</AlertDescription>
          </Alert>
        ) : clientSecret ? (
          <Elements
            stripe={paymentClient()}
            options={{
              clientSecret,
              appearance: { theme: isDark ? 'night' : 'stripe' },
            }}
          >
            <CardForm canSave={canSave} onAdded={onAdded} onClose={() => onOpenChange(false)} />
          </Elements>
        ) : (
          <div className="py-8 text-center text-sm text-muted-foreground">
            Preparing secure card form…
          </div>
        )}
      </DialogContent>
    </Dialog>
  )
}
