'use client'

import { Card, CardContent, CardHeader } from '@/components/ui/card'
import { AreaChart, Area, XAxis, YAxis, CartesianGrid, Tooltip, ResponsiveContainer } from 'recharts'
import type { RecordedPayments } from '@/lib/admin/dashboard-contract'
import { displayCost } from '@/lib/admin/history-contract'

type Entries=RecordedPayments['timeline']

function formatDate(date:string) {
  return new Date(date+'T00:00:00Z').toLocaleDateString('en-US',{month:'short',day:'numeric',timeZone:'UTC'})
}

function DaySummary({row}:{row:Entries[number]}) {
  return (
    <div className="rounded-lg border bg-card p-3 text-sm shadow-sm">
      <p>{row.date}</p>
      <p className="font-semibold tabular-nums">{displayCost(row.revenue)}</p>
      <p>{row.orders} {row.orders===1?'capture':'captures'}</p>
    </div>
  )
}

export function RevenueChart({data}:{data:Entries}) {
  const cents=data.reduce((sum,d)=>sum+Math.round(d.revenue*100),0)
  const count=data.reduce((sum,d)=>sum+d.orders,0)
  return (
    <Card className="min-w-0">
      <CardHeader className="flex-row flex-wrap items-baseline justify-between gap-2 space-y-0">
        <h3 className="text-sm font-semibold">Net captures · Last {data.length} days</h3>
        <span className="text-sm tabular-nums">
          {count} {count===1?'capture':'captures'} · {displayCost(cents/100)}
        </span>
      </CardHeader>
      <CardContent>
        {!count ? <p className="py-4 text-sm text-muted-foreground">No captures in this period.</p> : (
          <>
            {cents===0 ? (
              <p className="py-4 text-sm">All recorded captures in this period were fully refunded.</p>
            ) : (
              <div aria-hidden="true">
                <ResponsiveContainer width="100%" height={268}>
                  <AreaChart data={data} margin={{top:8,right:8,left:0,bottom:0}}>
                    <CartesianGrid strokeDasharray="3 3" className="stroke-muted" vertical={false} />
                    <XAxis dataKey="date" tickFormatter={formatDate} tick={{fontSize:12}}
                      axisLine={false} tickLine={false} interval="preserveStartEnd" />
                    <YAxis tickFormatter={(v:number)=>'$'+v.toLocaleString('en-US')}
                      tick={{fontSize:12}} axisLine={false} tickLine={false} width={72} />
                    <Tooltip content={({active,payload})=>{
                      const row=payload?.[0]?.payload
                      return active && row ? <DaySummary row={row} /> : null
                    }} />
                    <Area type="linear" dataKey="revenue" stroke="hsl(var(--primary))"
                      strokeWidth={2} fill="hsl(var(--primary))" fillOpacity={0.1} isAnimationActive={false} />
                  </AreaChart>
                </ResponsiveContainer>
              </div>
            )}
            <details className="mt-3 text-sm">
              <summary className="cursor-pointer font-medium">Daily amounts in UTC</summary>
              <div className="max-h-72 overflow-auto">
                <table className="mt-2 w-full text-left tabular-nums">
                  <thead><tr><th scope="col">Date</th><th scope="col">Captures</th>
                    <th scope="col" className="text-right">Net</th></tr></thead>
                  <tbody>{data.map(row=>(
                    <tr key={row.date} className="border-t">
                      <th scope="row" className="py-1 font-normal">{row.date}</th>
                      <td>{row.orders}</td><td className="text-right">{displayCost(row.revenue)}</td>
                    </tr>
                  ))}</tbody>
                </table>
              </div>
            </details>
          </>
        )}
      </CardContent>
    </Card>
  )
}
