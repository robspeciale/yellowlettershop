'use client';

import { useRef, useState } from 'react';
import { displayCost, type StaffPayment } from '@/lib/admin/history-contract';
import { refundableBalance } from '@/lib/admin/refund-review';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import {
  AlertDialog, AlertDialogAction, AlertDialogCancel,
  AlertDialogContent, AlertDialogDescription, AlertDialogFooter,
  AlertDialogHeader, AlertDialogTitle, AlertDialogTrigger,
} from '@/components/ui/alert-dialog';
import { DollarSign, RotateCcw } from 'lucide-react';

/**
 * Derived from the order's inline payment columns (lib/admin/order-service
 * inlinePayments). All amounts are DOLLARS — orders store dollars, not cents.
 */
interface OrderPaymentActionsProps {
  payments: StaffPayment[];
  review: boolean;
  reviewMessage?: string;
  onRefund: (paymentIntentId: string, operationId: string, amount: number, reason?: string) => Promise<void>;
}

const paymentStatusConfig: Record<string, { label: string; className: string }> = {
  canceled: { label: 'Canceled', className: 'bg-gray-500/10 text-gray-600' },
  cancelled: { label: 'Canceled', className: 'bg-gray-500/10 text-gray-600' },
  partially_refunded: { label: 'Partially refunded', className: 'bg-purple-500/10 text-purple-600' },
  disputed: { label: 'Disputed', className: 'bg-red-500/10 text-red-600' },
  review: { label: 'Needs review', className: 'bg-amber-500/10 text-amber-800' },
  pending: { label: 'Pending', className: 'bg-gray-500/10 text-gray-500' },
  authorized: { label: 'Authorized', className: 'bg-amber-500/10 text-amber-600 animate-pulse' },
  captured: { label: 'Captured', className: 'bg-emerald-500/10 text-emerald-600' },
  failed: { label: 'Failed', className: 'bg-red-500/10 text-red-500' },
  refunded: { label: 'Refunded', className: 'bg-purple-500/10 text-purple-500' },
};

export function OrderPaymentActions({ payments, review, reviewMessage, onRefund }: OrderPaymentActionsProps) {
  const [refundAmount, setRefundAmount] = useState('');
  const [refundReason, setRefundReason] = useState('');
  const [isProcessing, setIsProcessing] = useState(false);

  const [issue, setIssue] = useState('')
  const request = useRef<string | null>(null)

  const handleRefund = async (piId: string, remainingCents:number) => {
    if (review || request.current) return
    if (!/^\d+(\.\d{1,2})?$/.test(refundAmount) || Number(refundAmount) <= 0) {
      setIssue('Enter a refund amount in dollars and cents.')
      return
    }
    const cents = Math.round(Number(refundAmount) * 100)
    if (!Number.isSafeInteger(cents) || cents > remainingCents) {
      setIssue('Enter an amount within the remaining balance.')
      return
    }
    setIsProcessing(true)
    request.current = crypto.randomUUID()
    try {
      await onRefund(piId, request.current, cents, refundReason || undefined)
      request.current = null
      setIssue('')
      setRefundAmount('')
      setRefundReason('')
    } catch {
      setIssue('Check this refund with support before retrying. The result is unconfirmed.')
    } finally {
      setIsProcessing(false);
    }
  };

  if (payments.length === 0) {
    return (
      <Card>
        <CardContent className="py-8 text-center text-muted-foreground text-sm">
          No linked payment record. Check the original payment before taking action.
        </CardContent>
      </Card>
    );
  }

  return (
    <div className="space-y-4">
      {payments.map((payment) => {
        const config = paymentStatusConfig[payment.status ?? 'review'] ?? paymentStatusConfig.review;
        const captured = payment.amount_captured;
        const balance=refundableBalance(payment);
        const piId=payment.stripe_payment_intent_id;

        return (
          <Card key={piId ?? 'unlinked'} className="overflow-hidden">
            <CardHeader className="pb-3">
              <div className="flex items-center justify-between">
                <CardTitle className="text-sm flex items-center gap-2">
                  <DollarSign className="h-4 w-4" />
                  <span className="font-mono">Order total {displayCost(payment.amount)}</span>
                </CardTitle>
                <Badge className={`text-xs ${config.className}`}>{config.label}</Badge>
              </div>
            </CardHeader>
            <CardContent className="space-y-3">
              <div className="text-xs space-y-1 text-muted-foreground">
                <p>Recorded capture {displayCost(captured)}</p>
                {piId ? <p className="break-all">Stripe reference <code className="font-mono">{piId}</code></p> :
                  <p>Unlinked payment. Check the original record.</p>}
                {payment.captured_at && <p>Captured: {new Date(payment.captured_at).toLocaleString()}</p>}
                {payment.amount_refunded != null && payment.amount_refunded > 0 && (
                  <p className="text-purple-500">
                    Refunded ${payment.amount_refunded.toFixed(2)}
                    {payment.refunded_at && ` on ${new Date(payment.refunded_at).toLocaleDateString()}`}
                  </p>
                )}
              </div>

              <div className="flex gap-2 pt-1">
                {issue && <p role="alert">{issue}</p>}
                {review && !issue && !isProcessing && (
                  <p role="alert">{reviewMessage || 'Refund needs review. Check the original request and balance before another refund.'}</p>
                )}
                {balance && piId && !review && (
                  <AlertDialog>
                    <AlertDialogTrigger asChild>
                      <Button size="sm" variant="destructive" disabled={isProcessing || !!request.current}>
                        <RotateCcw className="h-3.5 w-3.5 mr-1.5" />
                        Refund
                      </Button>
                    </AlertDialogTrigger>
                    <AlertDialogContent>
                      <AlertDialogHeader>
                        <AlertDialogTitle>Refund this payment?</AlertDialogTitle>
                        <AlertDialogDescription>
                          Remaining balance {displayCost(balance.remainingCents/100)}. A refund does not cancel printing.
                        </AlertDialogDescription>
                      </AlertDialogHeader>
                      <div className="space-y-3 py-2">
                        <div className="space-y-1">
                          <Label htmlFor="refund-amount" className="text-xs">Refund amount</Label>
                          <Input
                            id="refund-amount" type="number" step="0.01" placeholder="0.00"
                            value={refundAmount} onChange={(e) => setRefundAmount(e.target.value)}
                          />
                        </div>
                        <div className="space-y-1">
                          <Label htmlFor="refund-note" className="text-xs">Internal note</Label>
                          <Input
                            id="refund-note" placeholder="e.g. Customer request"
                            value={refundReason} onChange={(e) => setRefundReason(e.target.value)}
                          />
                        </div>
                      </div>
                      <AlertDialogFooter>
                        <AlertDialogCancel>Cancel</AlertDialogCancel>
                        <AlertDialogAction
                          className="bg-destructive text-destructive-foreground hover:bg-destructive/90"
                          onClick={() => handleRefund(piId,balance.remainingCents)}
                        >
                          Confirm Refund
                        </AlertDialogAction>
                      </AlertDialogFooter>
                    </AlertDialogContent>
                  </AlertDialog>
                )}
              </div>
            </CardContent>
          </Card>
        );
      })}
    </div>
  );
}
