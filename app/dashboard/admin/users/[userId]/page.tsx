'use client';

import { useEffect, useRef, useState } from 'react';
import { useParams } from 'next/navigation';
import Link from 'next/link';
import { z } from 'zod';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Avatar, AvatarFallback } from '@/components/ui/avatar';
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table';
import { ArrowLeft, KeyRound, Ban, CheckCircle2 } from 'lucide-react';
import { UserNotesTab } from '@/components/admin/users/user-notes-tab';
import { UserCreditsTab } from '@/components/admin/users/user-credits-tab';
import { OrderStatusBadge } from '@/components/orders/order-status-badge';
import { staffActionHeaders, useStaffHistory } from '@/hooks/use-staff-history';
import { accountResult, displayCost, displayDate, id } from '@/lib/admin/history-contract';
import { cents, creditReceipt } from '@/lib/admin/credit-contract';
import { viewerHeader } from '@/lib/orders/history-page';

type Account = z.infer<typeof accountResult>['data'];

export default function AdminUserDetailPage() {
  const key = id.safeParse(useParams()?.userId);
  if (!key.success) return <p role="alert">Invalid user ID.</p>;
  const userId = key.data.toLowerCase();
  return <AccountHistory key={userId} userId={userId} />;
}

type Confirmation = boolean
  | { kind: 'status'; viewer: string; status: 'active' | 'suspended' }
  | { kind: 'note'; viewer: string; id: string; content: string }
  | { kind: 'credit'; viewer: string; total: number; receipt: z.infer<typeof creditReceipt>; type: string; description: string };

function matchesAccount(current: Account, pending: Exclude<Confirmation, boolean>) {
  if (pending.kind === 'status') return current.profile.account_status === pending.status;
  if (pending.kind === 'note') {
    return current.notes?.some(note => note.id === pending.id && note.content === pending.content);
  }
  const { receipt, total, type, description } = pending;
  const entries = current.credits;
  const latest = entries?.history[0];
  return entries?.userId === current.profile.user_id && entries.hold !== 'receipt' &&
    entries.revision === receipt.revision && entries.total === total && latest?.id === receipt.id &&
    latest.amount === receipt.amount && latest.balance_after === receipt.balance_after &&
    latest.type === type && latest.description === description;
}

function AccountHistory({ userId }: { userId: string }) {
  const history = useStaffHistory('/api/admin/users/' + userId, accountResult);
  const [tab, setTab] = useState('overview');
  // The private view unmounts on hide or sign-out. An unresolved change
  // must still block a repeat after a fresh account read.
  const [unconfirmed, setUnconfirmed] = useState<Confirmation>(false);
  const current = history.data?.data;
  useEffect(() => {
    if (typeof unconfirmed === 'boolean' || history.kind === 'loading') return;
    if (!current || history.viewer !== unconfirmed.viewer) {
      setUnconfirmed(true);
      return;
    }
    if (current.accountVerified && current.profile.user_id === userId && matchesAccount(current, unconfirmed)) {
      setUnconfirmed(false);
    }
  }, [current, history.kind, history.viewer, unconfirmed, userId]);

  if (history.kind === 'loading') return <p role="status">Loading user details…</p>;
  if (history.kind === 'ready' && history.data.data.profile.user_id === userId) {
    return <AccountView key={history.viewer} account={history.data.data} viewer={history.viewer}
      refresh={history.retry} tab={tab} setTab={setTab} unconfirmed={!!unconfirmed} setUnconfirmed={setUnconfirmed} />;
  }
  return (
    <div className="space-y-3">
      <p role="alert">{history.kind === 'missing' ? 'User not found.'
        : history.kind === 'denied' ? 'Staff access required.'
        : 'Could not verify this account. User details are hidden.'}</p>
      <Button variant="outline" onClick={history.retry}>Check again</Button>
    </div>
  );
}

type Change =
  | { path: ''; body: { status: 'active' | 'suspended'; previousStatus: 'active' | 'suspended' } }
  | { path: '/password-reset'; body?: never }
  | { path: '/notes'; body: { content: string } }
  | { path: '/credits'; body: { amount: number; type: string; description: string; revision: string } };

function OrderLink({ orderId }: { orderId: string }) {
  return (
    <Link href={'/dashboard/admin/orders/' + orderId} prefetch={false} aria-label={'View order ' + orderId}
      className="font-mono text-xs text-primary underline underline-offset-4">
      {orderId.slice(0, 8)}…
    </Link>
  );
}

function AccountView({ account, viewer, refresh, tab, setTab, unconfirmed, setUnconfirmed }: {
  account: Account; viewer: string; refresh: () => void; tab: string; setTab: (tab: string) => void;
  unconfirmed: boolean; setUnconfirmed: (value: Confirmation) => void;
}) {
  const { profile, orders, payments, orderCount, notes, credits, accountVerified } = account;
  const userId = profile.user_id;
  const status = profile.account_status;
  const name = profile.full_name?.trim() || 'Unknown user';
  const [result, setResult] = useState<'idle' | 'pending' | 'uncertain' | 'reset'>('idle');
  const request = useRef<AbortController | null>(null);
  useEffect(() => () => request.current?.abort(), []);
  const disabled = !accountVerified || unconfirmed || result !== 'idle';

  // A dropped reply can follow a committed change. Allow a fresh read only.
  async function change(action: Change) {
    if (disabled || request.current || document.hidden) return;
    if (action.path === '/credits' && (!credits || credits.hold || action.body.revision !== credits.revision)) return;
    const controller = new AbortController();
    request.current = controller;
    setResult('pending');
    const timeout = setTimeout(() => {
      if (!controller.signal.aborted) {
        controller.abort();
        setResult('uncertain');
      }
    }, 15000);
    try {
      const headers = await staffActionHeaders(viewer).catch(() => null);
      if (controller.signal.aborted || document.hidden) throw Error('Account view expired');
      if (!headers) return refresh();
      setUnconfirmed(true);
      const response = await fetch('/api/admin/users/' + userId + action.path, {
        method: action.path ? 'POST' : 'PATCH', headers: { ...headers, [viewerHeader]: viewer }, cache: 'no-store',
        mode: 'same-origin', redirect: 'error', signal: controller.signal,
        body: JSON.stringify(action.body),
      });
      if (controller.signal.aborted || document.hidden) throw Error('Account view expired');
      if (response.status === 401 || response.status === 403) {
        setUnconfirmed(false);
        return refresh();
      }
      const insert = action.path === '/credits' || action.path === '/notes';
      if (response.status !== (insert ? 201 : 200)) throw Error('Unconfirmed update');
      const receipt: unknown = await response.json();
      if (response.headers.get(viewerHeader) !== 'matched') throw Error('Account changed');
      let check: Confirmation = false;
      if (action.path === '/credits') {
        const { data } = z.object({ data: creditReceipt }).strict().parse(receipt);
        if (!credits || data.user_id !== userId || data.amount !== action.body.amount ||
            data.revision === credits.revision || credits.history.some(entry => entry.id === data.id) ||
            cents(credits.balance) + cents(data.amount) !== cents(data.balance_after)) {
          throw Error('Adjustment needs review');
        }
        // A plausible response still needs a fresh, independently read ledger.
        check = { kind: 'credit', viewer, total: credits.total + 1, receipt: data,
          type: action.body.type, description: action.body.description };
      } else if (action.path === '/notes') {
        const { data } = z.object({ data: z.object({ id, user_id: z.literal(userId) }).strict() }).strict().parse(receipt);
        if (notes?.some(note => note.id === data.id)) throw Error('Note already exists');
        check = { kind: 'note', viewer, id: data.id, content: action.body.content.trim() };
      } else if (action.path === '/password-reset') {
        z.object({ success: z.literal(true), userId: z.literal(userId), delivery: z.literal('unconfirmed') })
          .strict().parse(receipt);
      } else {
        z.object({ success: z.literal(true), userId: z.literal(userId), status: z.literal(action.body.status) })
          .strict().parse(receipt);
        check = { kind: 'status', viewer, status: action.body.status };
      }
      if (controller.signal.aborted || document.hidden) throw Error('Account view expired');
      setUnconfirmed(check);
      if (action.path === '/password-reset') setResult('reset');
      else refresh();
    } catch {
      setResult('uncertain');
    } finally {
      clearTimeout(timeout);
    }
  }

  return (
    <div className="min-w-0 space-y-6">
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex min-w-0 flex-wrap items-center gap-3">
          <Button variant="ghost" size="icon" asChild>
            <Link href="/dashboard/admin/users" aria-label="Back to users"><ArrowLeft className="h-4 w-4" /></Link>
          </Button>
          <Avatar className="h-12 w-12">
            <AvatarFallback>{name[0].toUpperCase()}</AvatarFallback>
          </Avatar>
          <div className="min-w-0 break-words">
            <h1 className="text-2xl font-bold">{name}</h1>
            <p className="text-sm text-muted-foreground">{accountVerified && account.email ? account.email : 'Email unavailable'}</p>
          </div>
          <Badge variant="outline">{status || 'Status unavailable'}</Badge>
        </div>
        <div className="flex flex-wrap gap-2">
          <Button variant="outline" size="sm" disabled={disabled || !account.email}
            onClick={() => void change({ path: '/password-reset' })}>
            <KeyRound className="h-4 w-4 mr-1.5" /> Reset Password
          </Button>
          {status === 'active' && (
            <Button variant="outline" size="sm" disabled={disabled}
              onClick={() => void change({ path: '', body: { status: 'suspended', previousStatus: status } })}>
              <Ban className="h-4 w-4 mr-1.5" /> Suspend
            </Button>
          )}
          {status === 'suspended' && (
            <Button variant="outline" size="sm" disabled={disabled}
              onClick={() => void change({ path: '', body: { status: 'active', previousStatus: status } })}>
              <CheckCircle2 className="h-4 w-4 mr-1.5" /> Activate
            </Button>
          )}
        </div>
      </div>

      {result === 'pending' && <p role="status">Waiting for confirmation…</p>}
      {!accountVerified && <p role="alert">Account verification unavailable. Changes are paused.</p>}
      {(unconfirmed || result === 'uncertain') && result !== 'pending' && (
        <p role="alert">The change is unconfirmed. Check the account and activity log. Do not repeat this action.</p>
      )}
      {result === 'reset' && (
        <p role="status">Password reset request accepted. Email delivery is unconfirmed.</p>
      )}
      {(disabled || !notes || !credits || credits.hold) && result !== 'pending' && (
        <Button variant="outline" onClick={refresh}>Refresh account</Button>
      )}

      <Tabs value={tab} onValueChange={setTab}>
        <TabsList className="h-auto flex-wrap justify-start">
          <TabsTrigger value="overview">Overview</TabsTrigger>
          <TabsTrigger value="orders">Orders ({orderCount})</TabsTrigger>
          <TabsTrigger value="payments">Payments ({payments.length} recent)</TabsTrigger>
          <TabsTrigger value="notes">Notes</TabsTrigger>
          <TabsTrigger value="credits">Credits</TabsTrigger>
        </TabsList>

        <TabsContent value="overview">
          <div className="grid gap-4 md:grid-cols-2">
            <Card className="min-w-0">
              <CardHeader><CardTitle className="text-sm">Profile</CardTitle></CardHeader>
              <CardContent className="space-y-2 text-sm">
                <div><span className="text-muted-foreground">User ID </span><code className="break-all text-xs">{userId}</code></div>
                <div><span className="text-muted-foreground">Role </span>{profile.role || 'Unavailable'}</div>
                <div><span className="text-muted-foreground">Joined </span>{displayDate(profile.created_at)}</div>
                <div><span className="text-muted-foreground">Last sign-in </span>
                  {accountVerified && account.lastSignIn ? new Date(account.lastSignIn).toLocaleString() : 'Unavailable'}
                </div>
              </CardContent>
            </Card>
            <Card>
              <CardHeader><CardTitle className="text-sm">Account activity</CardTitle></CardHeader>
              <CardContent className="space-y-2 text-sm">
                <div><span className="text-muted-foreground">Total orders </span>{orderCount}</div>
                <div><span className="text-muted-foreground">Payment records in recent orders </span>{payments.length}</div>
                <div><span className="text-muted-foreground">Recorded credit balance </span>{displayCost(credits?.balance ?? null)}</div>
                {credits?.hold && <p role="alert">Credit changes paused. Review the Credits tab.</p>}
                <div><span className="text-muted-foreground">Recent notes </span>{notes?.length ?? 'Unavailable'}</div>
              </CardContent>
            </Card>
          </div>
        </TabsContent>

        <TabsContent value="orders">
          <Card className="min-w-0">
            <CardHeader>
              <CardTitle className="text-sm">Recent orders</CardTitle>
              <p className="text-sm text-muted-foreground">Showing {orders.length} of {orderCount} orders.</p>
              {orderCount > orders.length && (
                <Link href={'/dashboard/admin/orders?userId=' + userId} prefetch={false}
                  className="w-fit text-sm font-medium text-primary underline underline-offset-4">
                  View all orders
                </Link>
              )}
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Order</TableHead>
                    <TableHead>Status</TableHead>
                    <TableHead>Created</TableHead>
                    <TableHead>Order total</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {orders.length === 0 ? (
                    <TableRow><TableCell colSpan={4}>No orders.</TableCell></TableRow>
                  ) : orders.map((order) => (
                    <TableRow key={order.id}>
                      <TableCell><OrderLink orderId={order.id} /></TableCell>
                      <TableCell><OrderStatusBadge status={order.displayStatus} /></TableCell>
                      <TableCell>{displayDate(order.created_at)}</TableCell>
                      <TableCell>{displayCost(order.total_cost)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="payments">
          <Card className="min-w-0">
            <CardHeader>
              <CardTitle className="text-sm">Recorded payments</CardTitle>
              <p className="text-sm text-muted-foreground">Payment records for the 20 most recent orders.</p>
            </CardHeader>
            <CardContent className="p-0">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Order</TableHead>
                    <TableHead>Recorded status</TableHead>
                    <TableHead>Order total</TableHead>
                    <TableHead>Captured</TableHead>
                    <TableHead>Capture date</TableHead>
                    <TableHead>Refunded</TableHead>
                    <TableHead>Refund date</TableHead>
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {payments.length === 0 ? (
                    <TableRow><TableCell colSpan={7}>No payment records available for these orders.</TableCell></TableRow>
                  ) : payments.map((p) => (
                    <TableRow key={p.orderId}>
                      <TableCell><OrderLink orderId={p.orderId} /></TableCell>
                      <TableCell>
                        <Badge variant="outline">
                          {p.linked ? p.status?.replace(/_/g, ' ') ?? 'Unavailable' : 'Unlinked · Needs review'}
                        </Badge>
                      </TableCell>
                      <TableCell>{displayCost(p.amount)}</TableCell>
                      <TableCell>{displayCost(p.amount_captured)}</TableCell>
                      <TableCell>{displayDate(p.captured_at)}</TableCell>
                      <TableCell>{displayCost(p.amount_refunded)}</TableCell>
                      <TableCell>{displayDate(p.refunded_at)}</TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </CardContent>
          </Card>
        </TabsContent>

        <TabsContent value="notes">
          {notes ? (
            <UserNotesTab notes={notes} disabled={disabled}
              onAddNote={(content) => void change({ path: '/notes', body: { content } })} />
          ) : <p role="alert">Notes unavailable.</p>}
        </TabsContent>

        <TabsContent value="credits">
          {credits ? (
            <UserCreditsTab {...credits} disabled={disabled}
              onAddCredit={(amount, type, description) => void change({
                path: '/credits', body: { amount, type, description, revision: credits.revision },
              })} />
          ) : <p role="alert">Credit history unavailable.</p>}
        </TabsContent>
      </Tabs>
    </div>
  );
}
