'use client'

import { useState } from 'react'
import Image from 'next/image'
import { CheckCircle2, XCircle } from 'lucide-react'
import { Card } from '@/components/ui/card'
import { checkLetterOrder, mockWindow, type WindowExample } from './check-letter'

const labels = { aligned:'Aligned', shifted:'Shifted', obscured:'Obscured' }
const order = checkLetterOrder()
const { x, y, width, height } = mockWindow
const aperture = [x, 792 - y - height, width, height].join(' ')

// The sheet and enlarged window both display the pixels reviewed by the offline checker.
export default function CheckLetterPreview({ examples }: { examples:WindowExample[] }) {
  const [index, select] = useState(0)
  const { variant, image, review } = examples[index]
  return <main className="mx-auto max-w-5xl space-y-5 px-4 py-6 sm:px-8">
    <header className="flex flex-wrap items-end justify-between gap-4">
      <div className="space-y-1">
        <p className="text-xs font-semibold uppercase tracking-widest text-teal-800">Fictional proof · Local review</p>
        <h1 className="text-2xl font-semibold tracking-tight">{order.label}</h1>
        <p className="text-sm text-slate-600">8.5 × 11 inches · Perforated bottom · Windowed #10</p>
      </div>
      <div role="group" aria-label="Proof example" className="flex rounded-lg border bg-muted p-1">
        {examples.map((item, i) => <button type="button" key={item.variant} aria-pressed={i === index}
          onClick={() => select(i)}
          className={'min-h-10 rounded-md px-3 text-sm font-medium focus-visible:outline-offset-2 ' +
            (i === index ? 'bg-slate-900 text-white' : 'text-slate-700 hover:bg-white')}>
          {labels[item.variant]}
        </button>)}
      </div>
    </header>
    <div className="grid gap-5 md:grid-cols-2">
      <section className="space-y-4 md:col-start-2 md:row-start-1" aria-label="Window inspection">
        <Card className="overflow-hidden border-slate-300 bg-slate-100 p-4 sm:p-5">
          <div className="mb-3 flex flex-wrap items-baseline justify-between gap-1">
            <h2 className="font-semibold">Window detail</h2>
            <span className="text-xs font-semibold text-teal-800">VOID · NON-NEGOTIABLE</span>
          </div>
          <svg viewBox={aperture} role="img" aria-label={labels[variant] + ' fictional payee and address window'}
            className="block w-full overflow-hidden rounded-lg border border-slate-400 bg-white">
            <image href={image} width="612" height="792" />
          </svg>
          <p className="mt-3 text-sm text-slate-600">Illustrative opening only. Redstone’s window and fold remain unverified.</p>
        </Card>
        <Card className="p-4 sm:p-5" aria-live="polite" aria-atomic="true">
          <h2 className={'font-semibold ' + (review.passed ? 'text-teal-800' : 'text-red-800')}>
            {review.passed ? 'Local alignment passed' : 'Window review failed'}
          </h2>
          <ul className="mt-2 divide-y">
            {review.lines.map(({ label, issue }) => <li key={label} className="flex items-center justify-between gap-3 py-2 text-sm">
              {label}
              <span className={'flex items-center gap-1.5 text-right font-medium ' + (issue ? 'text-red-800' : 'text-teal-800')}>
                {issue ? <XCircle aria-hidden="true" className="size-4 shrink-0" /> : <CheckCircle2 aria-hidden="true" className="size-4 shrink-0" />}
                {issue || 'Visible and aligned'}
              </span>
            </li>)}
          </ul>
          <p className="mt-2 text-sm font-medium">Production on hold. Manual approval required.</p>
        </Card>
        <p className="text-sm text-slate-600">Same retail price as the {order.retailBasis}. No quote or payment. {order.fold.owner} determines the fold.</p>
      </section>
      <figure className="self-start md:col-start-1 md:row-start-1">
        <Image unoptimized src={image} alt="Full fictional letter with a perforated, void sample check at the bottom"
          width={1224} height={1584} className="h-auto w-full rounded border shadow-sm" />
        <figcaption className="mt-2 text-xs text-slate-600">Sample only · No value · No printing or mailing</figcaption>
      </figure>
    </div>
  </main>
}
