'use client';

import { useState, useEffect, useCallback, useId, useRef } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import { toast } from 'sonner';
import { dispatchControls, dispatchTransition, type DispatchState } from '@/lib/orders/dispatch-controls'
import { DispatchHold } from './dispatch-hold'
import type { MailingReview } from '@/lib/orders/order-summary'
import { Truck } from 'lucide-react';
import { createClient } from '@/utils/supabase/client';
import { staffActionHeaders } from '@/hooks/use-staff-history';
import { id } from '@/lib/admin/history-contract';
import { onReviewEnd } from '@/lib/reconciliation/access-signal';

// Deliberately plain: this surface exists to make fulfillment operable. The
// Masthead redesign re-skins it later.

interface Dispatch extends DispatchState {
  vendor_id: string;
  tracking_number: string | null;
  tracking_carrier: string | null;
  dispatched_at: string;
  accepted_at: string | null;
  shipped_at: string | null;
  delivered_at: string | null;
}

interface VendorOption {
  id: string;
  name: string;
  vendorType: string[];
  isActive: boolean;
}

const statusConfig: Record<string, { label: string; className: string }> = {
  pending: { label: 'Update pending', className: 'bg-amber-500/10 text-amber-600' },
  accepted: { label: 'Accepted', className: 'bg-indigo-500/10 text-indigo-600' },
  in_production: { label: 'In production', className: 'bg-amber-500/10 text-amber-600' },
  shipped: { label: 'Mailed', className: 'bg-emerald-500/10 text-emerald-600' },
  delivered: { label: 'Delivered', className: 'bg-emerald-600/10 text-emerald-700' },
  failed: { label: 'Failed', className: 'bg-red-500/10 text-red-500' },
};

/** What the admin can move the dispatch to next, given where it is. */
const NEXT_ACTIONS: Record<string, { status: string; label: string }[]> = {
  accepted: [{ status: 'in_production', label: 'Mark in production' }],
  in_production: [{ status: 'shipped', label: 'Mark mailed' }],
  shipped: [{ status: 'delivered', label: 'Mark delivered' }],
  delivered: [],
  failed: [],
};

type PanelProps = { orderId: string; viewer: string; onReview?: () => void };

// The parent conceals this component while hidden. Keep just the order ID
// in this tab until a matching receipt returns. Never replay a lost update.
const unconfirmed = new Set<string>();

export function OrderDispatchPanel(props: PanelProps) {
  return <DispatchDetails key={props.orderId + '/' + props.viewer} {...props} />;
}

function DispatchDetails({ orderId, viewer, onReview }: PanelProps) {
  const [dispatch, setDispatch] = useState<Dispatch | null>(null);
  const [orderStatus, setOrderStatus] = useState<string | null>(null);
  const [submissionEnabled, setSubmissionEnabled] = useState(false);
  const [mailingReview, setMailingReview] = useState<MailingReview>();
  const [loadError, setLoadError] = useState(false);
  const [vendors, setVendors] = useState<VendorOption[]>([]);
  const [selectedVendor, setSelectedVendor] = useState<string>('');
  const [trackingNumber, setTrackingNumber] = useState('');
  const [trackingCarrier, setTrackingCarrier] = useState('');
  const [isLoading, setIsLoading] = useState(true);
  const [isBusy, setIsBusy] = useState(false);
  const trackingId = useId();
  const carrierId = useId();
  const latestLoad = useRef<symbol | null>(null);
  const [concealed, setConcealed] = useState(false);
  const [uncertain, setUncertain] = useState(() => unconfirmed.has(orderId));
  const scope = useRef<AbortController | null>(null);
  const changing = useRef(false);
  const review = useRef(onReview);
  useEffect(() => { review.current = onReview }, [onReview]);
  const controls = mailingReview ? 'review' : dispatchControls(dispatch, orderStatus, submissionEnabled);
  const path = '/api/admin/orders/' + orderId + '/dispatch';

  const load = useCallback(async () => {
    const signal = scope.current?.signal;
    if (!signal || signal.aborted || document.hidden || unconfirmed.has(orderId)) return;
    const request = Symbol();
    latestLoad.current = request;
    const active = () => !signal.aborted && !document.hidden && request === latestLoad.current;
    setIsLoading(true);
    setTrackingNumber('');
    setTrackingCarrier('');
    setSelectedVendor('');
    try {
      const headers = await staffActionHeaders(viewer);
      if (signal.aborted || document.hidden) return;
      const options = { headers, signal, cache:'no-store', mode:'same-origin', redirect:'error' } as const;
      const dispatchRes = await fetch(path, options);
      if (!dispatchRes.ok) throw new Error('Lookup failed');
      const current = await dispatchRes.json();
      if (!active()) return;
      if (!current?.orderStatus || current.dispatch === undefined) throw new Error('Incomplete dispatch');
      const hold = current.mailingReview;
      if (hold !== undefined && !['excluded', 'production', 'unverified', 'sender'].includes(hold)) {
        throw new Error('Check the current mailing');
      }
      let available: VendorOption[] = [];
      const next = dispatchControls(current.dispatch, current.orderStatus, current.submissionEnabled === true);
      const unavailable = next === 'unavailable' && !['submitted','draft','failed','cancelled'].includes(current.orderStatus);
      if (hold || next === 'review' || unavailable) review.current?.();
      else if (['new', 'retry', 'normal', 'resume-shipped', 'resume-delivered'].includes(next)) {
        const vendorRes = await fetch('/api/vendors?type=print&status=active', options);
        if (!vendorRes.ok) throw new Error('Lookup failed');
        available = await vendorRes.json();
        if (!Array.isArray(available)) throw new Error('Incomplete vendor list');
      }
      if (!active()) return;
      setMailingReview(hold ?? (unavailable ? 'production' : undefined));
      setDispatch(current.dispatch);
      setOrderStatus(current.orderStatus);
      setSubmissionEnabled(current.submissionEnabled === true);
      setVendors(available);
      setLoadError(false);
    } catch {
      if (active()) {
        setLoadError(true);
        review.current?.();
      }
    } finally {
      if (active()) setIsLoading(false);
    }
  }, [orderId, path, viewer]);

  useEffect(() => {
    const controller = new AbortController();
    scope.current = controller;
    const conceal = () => {
      controller.abort();
      setConcealed(true);
    };
    const visibility = () => { if (document.hidden) conceal() };
    const { data: { subscription } } = createClient().auth.onAuthStateChange((event, session) => {
      if (event === 'SIGNED_OUT' || session?.user.id !== viewer) conceal();
    });
    const unsubscribe = onReviewEnd(conceal);
    window.addEventListener('pagehide', conceal);
    document.addEventListener('visibilitychange', visibility);
    if (unconfirmed.has(orderId)) review.current?.();
    else void load();
    return () => {
      controller.abort();
      subscription.unsubscribe();
      unsubscribe();
      window.removeEventListener('pagehide', conceal);
      document.removeEventListener('visibilitychange', visibility);
    };
  }, [load, orderId, viewer]);

  const change = async (transition?: NonNullable<ReturnType<typeof dispatchTransition>>) => {
    const signal = scope.current?.signal;
    if (!signal || signal.aborted || document.hidden || changing.current || isBusy || isLoading || loadError ||
        unconfirmed.has(orderId)) return;
    changing.current = true;
    setIsBusy(true);
    try {
      const headers = await staffActionHeaders(viewer);
      if (signal.aborted || document.hidden || unconfirmed.has(orderId)) return;
      unconfirmed.add(orderId);
      const res = await fetch(path, {
        method: transition ? 'PATCH' : 'POST',
        headers, signal, cache:'no-store', mode:'same-origin', redirect:'error',
        body: JSON.stringify(transition ?? (selectedVendor ? { vendorId: selectedVendor } : {})),
      });
      if (res.status !== 200) throw Error('Unconfirmed update');
      const body = await res.json();
      if (signal.aborted || document.hidden) return;
      if (transition) {
        const expected = transition.status === 'delivered' ? 'completed' : transition.status === 'shipped' ? 'shipped' : null;
        if (body?.orderStatus !== expected) throw Error('Unconfirmed status');
      } else if (!id.safeParse(body?.dispatchId).success || !id.safeParse(body.vendorId).success ||
          (selectedVendor && selectedVendor !== body.vendorId) || !Number.isSafeInteger(body.recordCount) || body.recordCount < 1) {
        throw Error('Unconfirmed dispatch');
      }
      unconfirmed.delete(orderId);
      toast.success(transition ? 'Dispatch update recorded.' : 'Proof request recorded. Printing remains on hold.');
      await load();
    } catch {
      if (!signal.aborted && !document.hidden) {
        if (unconfirmed.has(orderId)) setUncertain(true);
        else setLoadError(true);
        review.current?.();
      }
    } finally {
      changing.current = false;
      if (!signal.aborted) setIsBusy(false);
    }
  };

  const handleDispatch = () => {
    if (['new', 'retry'].includes(controls) && vendors.length > 0) void change();
  };
  const handleTransition = (status: string) => {
    if (!dispatch || !['normal', 'resume-shipped', 'resume-delivered'].includes(controls)) return;
    const payload = dispatchTransition(dispatch, status, trackingNumber, trackingCarrier);
    if (payload) void change(payload);
  };

  if (concealed) return null;
  if (uncertain) return (
    <p role="alert">The dispatch update is unconfirmed. Check the original printer receipt before taking any further action.</p>
  );

  if (isLoading) {
    return (
      <Card>
        <CardContent className="py-8 text-center text-sm text-muted-foreground">
          Loading fulfillment…
        </CardContent>
      </Card>
    );
  }

  if (loadError) {
    return (
      <Card>
        <CardContent className="py-8 text-center text-sm text-muted-foreground">
          <p role="alert">Could not verify fulfillment. Refresh before continuing.</p>
          <Button variant="outline" onClick={load}>Refresh</Button>
        </CardContent>
      </Card>
    );
  }
  if (controls === 'review') return <DispatchHold reason={mailingReview ?? 'production'} onRefresh={load} />;
  if (controls === 'unavailable') return <p role="status">Dispatch is unavailable for this order.</p>;
  if (controls === 'disabled' || controls === 'proof-only') {
    return <DispatchHold reason={controls} onRefresh={load} />;
  }
  if (!dispatch || controls === 'retry') {
    return (
      <Card>
        <CardHeader className="pb-3">
          <CardTitle className="text-sm flex items-center gap-2">
            <Truck className="h-4 w-4" /> Fulfillment
          </CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          {dispatch?.status === 'failed' && (
            <p className="text-xs text-red-500">
              File staging failed before submission. You can retry below.
            </p>
          )}
          {vendors.length === 0 ? (
            <p className="text-sm text-muted-foreground">
              No active print vendor configured. Add one under Vendors before dispatching.
            </p>
          ) : (
            <div className="space-y-2">
              <Label className="text-xs">Print vendor</Label>
              <Select value={selectedVendor} onValueChange={setSelectedVendor}>
                <SelectTrigger>
                  <SelectValue placeholder="Use the default active print vendor" />
                </SelectTrigger>
                <SelectContent>
                  {vendors.map((v) => (
                    <SelectItem key={v.id} value={v.id}>{v.name}</SelectItem>
                  ))}
                </SelectContent>
              </Select>
            </div>
          )}
          <Button
            size="sm"
            onClick={handleDispatch}
            disabled={isBusy || vendors.length === 0}
          >
            <Truck className="h-3.5 w-3.5 mr-1.5" />
            Dispatch to vendor
          </Button>
        </CardContent>
      </Card>
    );
  }

  const config = controls === 'resume-shipped' ? { ...statusConfig.pending, label: 'Shipment update pending' } :
    controls === 'resume-delivered' ? { ...statusConfig.pending, label: 'Delivery update pending' } :
    statusConfig[dispatch.status];
  const mailed = controls === 'normal' && (dispatch.status === 'shipped' || dispatch.status === 'delivered');
  const actions = controls === 'resume-shipped' ? [{ status: 'shipped', label: 'Resume shipment update' }] :
    controls === 'resume-delivered' ? [{ status: 'delivered', label: 'Finish delivery update' }] :
    NEXT_ACTIONS[dispatch.status] ?? [];
  const vendorName = vendors.find((v) => v.id === dispatch.vendor_id)?.name ?? 'Vendor';

  return (
    <Card>
      <CardHeader className="pb-3">
        <div className="flex items-center justify-between">
          <CardTitle className="text-sm flex items-center gap-2">
            <Truck className="h-4 w-4" /> Fulfillment
          </CardTitle>
          <Badge className={`text-xs ${config.className}`}>{config.label}</Badge>
        </div>
      </CardHeader>
      <CardContent className="space-y-3">
        <div className="text-xs space-y-1 text-muted-foreground">
          <p>Vendor: <span className="font-medium text-foreground">{vendorName}</span></p>
          {dispatch.package?.recordCount != null && (
            <p>Pieces: {dispatch.package.recordCount.toLocaleString()}</p>
          )}
          <p>Dispatched: {new Date(dispatch.dispatched_at).toLocaleString()}</p>
          {mailed && dispatch.shipped_at && <p>Mailed: {new Date(dispatch.shipped_at).toLocaleString()}</p>}
          {mailed && dispatch.status === 'delivered' && dispatch.delivered_at && <p>Delivered: {new Date(dispatch.delivered_at).toLocaleString()}</p>}
          {mailed && dispatch.tracking_number && (
            <p>
              Tracking: <code className="font-mono">{dispatch.tracking_number}</code>
              {dispatch.tracking_carrier ? ` (${dispatch.tracking_carrier})` : ''}
            </p>
          )}
        </div>

        {dispatch.status === 'in_production' && (
          <div className="grid grid-cols-2 gap-2 pt-1">
            <div className="space-y-1">
              <Label htmlFor={trackingId} className="text-xs">Tracking number (optional)</Label>
              <Input
                id={trackingId}
                value={trackingNumber}
                onChange={(e) => setTrackingNumber(e.target.value)}
                placeholder="9400 1118 99…"
              />
            </div>
            <div className="space-y-1">
              <Label htmlFor={carrierId} className="text-xs">Carrier (optional)</Label>
              <Input
                id={carrierId}
                value={trackingCarrier}
                onChange={(e) => setTrackingCarrier(e.target.value)}
                placeholder="USPS"
              />
            </div>
          </div>
        )}

        {actions.length > 0 && (
          <div className="flex flex-wrap gap-2 pt-1">
            {actions.map((action) => (
              <Button
                key={action.status}
                size="sm"
                disabled={isBusy}
                onClick={() => handleTransition(action.status)}
              >
                {action.label}
              </Button>
            ))}
          </div>
        )}
      </CardContent>
    </Card>
  );
}
