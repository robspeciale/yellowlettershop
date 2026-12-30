'use client';

import { useState } from 'react';
import { Button } from '@/components/ui/button';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Badge } from '@/components/ui/badge';
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card';
import {
  Select, SelectContent, SelectItem, SelectTrigger, SelectValue,
} from '@/components/ui/select';
import {
  Table, TableBody, TableCell, TableHead, TableHeader, TableRow,
} from '@/components/ui/table';
import { DollarSign } from 'lucide-react';
import { displayCost, displayDate } from '@/lib/admin/history-contract';
import { cents, creditMoney, type CreditHistory } from '@/lib/admin/credit-contract';

interface UserCreditsTabProps extends CreditHistory {
  disabled: boolean;
  onAddCredit: (amount: number, type: string, description: string) => void;
}

const typeBadge: Record<string, { label: string; className: string }> = {
  credit: { label: 'Credit', className: 'bg-green-500/10 text-green-600' },
  debit: { label: 'Debit', className: 'bg-red-500/10 text-red-600' },
  refund_credit: { label: 'Refund', className: 'bg-blue-500/10 text-blue-600' },
  promotional: { label: 'Promo', className: 'bg-purple-500/10 text-purple-600' },
  adjustment: { label: 'Adjustment', className: 'bg-yellow-500/10 text-yellow-600' },
};

export function UserCreditsTab({ balance, history, total, hold, disabled: blocked, onAddCredit }: UserCreditsTabProps) {
  const disabled = blocked || !!hold;
  const [amount, setAmount] = useState('');
  const [type, setType] = useState('credit');
  const [description, setDescription] = useState('');
  // The existing service adds the signed amount exactly as entered.
  const value = Number(amount);
  const invalidAmount = !!amount && (!creditMoney.safeParse(value).success || value === 0 ||
    !creditMoney.safeParse((cents(balance) + cents(value)) / 100).success);
  const invalidSign = type === 'debit' ? value > 0 : type === 'credit' && value < 0;
  const canAdd = !disabled && !!amount && !!description.trim() && !invalidAmount && !invalidSign;
  const handleAdd = () => {
    if (canAdd) onAddCredit(value, type, description.trim());
  };

  return (
    <div className="space-y-6">
      {hold === 'receipt' && (
        <p role="alert" className="text-sm">
          Credit changes are paused. An entry could not be matched to its staff activity record.
          Check the history and activity log before making another change.
        </p>
      )}
      {hold === 'limit' && (
        <p role="alert" className="text-sm">
          This account has reached the review limit. Verify the full history before adding an entry.
        </p>
      )}
      <Card>
        <CardHeader className="flex flex-row items-center justify-between pb-2">
          <CardTitle className="text-sm font-medium">Recorded credit balance</CardTitle>
          <DollarSign className="h-4 w-4 text-muted-foreground" />
        </CardHeader>
        <CardContent>
          <p className={`text-3xl font-bold ${balance >= 0 ? 'text-green-600' : 'text-red-600'}`}>
            ${balance.toFixed(2)}
          </p>
        </CardContent>
      </Card>

      {/* Add Credit Form */}
      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Add Credit/Debit</CardTitle>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="grid gap-3 sm:grid-cols-3">
            <div className="space-y-1">
              <Label htmlFor="entry-amount" className="text-xs">Amount ($)</Label>
              <Input id="entry-amount" type="number" step="0.01" value={amount} disabled={disabled}
                aria-describedby="amount-help" aria-invalid={invalidSign || invalidAmount}
                onChange={(e) => setAmount(e.target.value)} placeholder="0.00" />
              <p id="amount-help" className="text-xs text-muted-foreground">
                {invalidAmount ? 'Enter a nonzero dollar amount with up to two decimal places.'
                  : type === 'debit' ? 'Use a negative amount for a debit.'
                  : type === 'credit' ? 'Use a positive amount for a credit.' : 'The signed amount changes the balance.'}
              </p>
            </div>
            <div className="space-y-1">
              <Label htmlFor="entry-type" className="text-xs">Type</Label>
              <Select value={type} onValueChange={setType} disabled={disabled}>
                <SelectTrigger id="entry-type"><SelectValue /></SelectTrigger>
                <SelectContent>
                  <SelectItem value="credit">Credit (+)</SelectItem>
                  <SelectItem value="debit">Debit (-)</SelectItem>
                  <SelectItem value="refund_credit">Refund Credit</SelectItem>
                  <SelectItem value="promotional">Promotional</SelectItem>
                  <SelectItem value="adjustment">Adjustment</SelectItem>
                </SelectContent>
              </Select>
            </div>
            <div className="space-y-1">
              <Label htmlFor="entry-description" className="text-xs">Description</Label>
              <Input id="entry-description" maxLength={500} value={description} disabled={disabled}
                onChange={(e) => setDescription(e.target.value)} placeholder="Reason..." />
            </div>
          </div>
          <Button onClick={handleAdd} disabled={!canAdd} size="sm">
            Add Entry
          </Button>
        </CardContent>
      </Card>

      {/* History Table */}
      <p className="text-sm text-muted-foreground">Showing {history.length} of {total} credit entries, newest first.</p>
      <Table>
        <TableHeader>
          <TableRow>
            <TableHead>Date</TableHead>
            <TableHead>Type</TableHead>
            <TableHead>Description</TableHead>
            <TableHead className="text-right">Amount</TableHead>
            <TableHead className="text-right">Balance after entry</TableHead>
          </TableRow>
        </TableHeader>
        <TableBody>
          {history.length === 0 ? (
            <TableRow>
              <TableCell colSpan={5} className="text-center text-muted-foreground py-4">No credit history.</TableCell>
            </TableRow>
          ) : history.map((entry) => {
            const badge = typeBadge[entry.type] ?? typeBadge.adjustment;
            return (
              <TableRow key={entry.id}>
                <TableCell className="text-sm">{displayDate(entry.created_at)}</TableCell>
                <TableCell><Badge className={`text-xs ${badge.className}`}>{badge.label}</Badge></TableCell>
                <TableCell className="max-w-xs break-words text-sm">{entry.description}</TableCell>
                <TableCell className={`text-right font-mono text-sm ${entry.amount >= 0 ? 'text-green-600' : 'text-red-600'}`}>
                  {entry.amount >= 0 ? '+' : '−'}{displayCost(Math.abs(entry.amount))}
                </TableCell>
                <TableCell className="text-right font-mono text-sm">{displayCost(entry.balance_after)}</TableCell>
              </TableRow>
            );
          })}
        </TableBody>
      </Table>
    </div>
  );
}
