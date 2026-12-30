'use client'

import { useState } from 'react'
import { Mail } from 'lucide-react'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { invitation, sizes, type Size } from './ivory-invitation'

// Local checkout preview only. A preference cannot confirm stock or release an order.
export default function YellowLetterPreview() {
  const [preferred, setPreferred] = useState<Size>()
  const envelope = invitation({}, { preferred })
  return <main className="mx-auto max-w-xl space-y-5 px-4 py-8 sm:py-12">
    <header className="space-y-1">
      <p className="text-sm font-medium text-muted-foreground">Mailing options · Local preview</p>
      <h1 className="text-2xl font-semibold tracking-tight">Yellow Letter</h1>
      <p className="text-sm">1 recipient · Quarter-fold</p>
    </header>
    <Card>
      <CardHeader className="pb-4">
        <CardTitle className="flex items-center gap-2 text-lg">
          <Mail className="size-5 shrink-0" aria-hidden="true" />{envelope.label}
        </CardTitle>
        <CardDescription>Windowless · Choose your preferred size</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <fieldset aria-describedby="stock-note" className="grid grid-cols-2 gap-2">
          <legend className="sr-only">Preferred envelope size</legend>
          {sizes.map(size => <label key={size} className={'flex min-h-11 cursor-pointer items-center gap-2 rounded-md border px-3 text-sm font-medium ' +
            (envelope.preferred === size ? 'border-amber-600 bg-amber-50 text-slate-950' : 'hover:bg-muted')}>
            <input type="radio" name="ivory-size" value={size} checked={envelope.preferred === size}
              onChange={() => setPreferred(size)} className="size-4 accent-slate-900 focus-visible:outline-offset-2" />{size}
          </label>)}
        </fieldset>
        <p id="stock-note" aria-live="polite" className="text-sm leading-5 text-slate-700">{envelope.note}</p>
      </CardContent>
    </Card>
    <p className="text-sm text-muted-foreground">Fictional order on hold. Stock is unverified. No payment or printing.</p>
  </main>
}
