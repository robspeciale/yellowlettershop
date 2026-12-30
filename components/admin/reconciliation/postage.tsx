'use client'

import { useEffect, useMemo, useRef, useState } from 'react'
import { ChevronDown, FolderOpen } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import { money } from '@/lib/reconciliation/contract'
import { postageBatch, readFictionalFiles, type PostageBatch } from '@/lib/reconciliation/postage-contract'
import { reconcilePostage, type PostageMatch } from '@/lib/reconciliation/postage-match'
import type { PdfIssue } from '@/lib/reconciliation/postage-pdf'
import { usePrivateReview } from './use-private-review'

const parse = (raw:unknown)=>postageBatch.parse(raw)
const signed = (value:number|null)=> value===null ? '—' : (value<0?'−':value>0?'+':'')+money(Math.abs(value))
const precise = (value:number)=>'$'+(value/10000).toFixed(4)
const label = {matched:'Matched',review:'Needs review',waiting:'Missing evidence'}

function Amounts({lines}:{lines:[string,string][]}) {
  return <dl className="space-y-2">{lines.map(([name,value])=>
    <div key={name} className="flex flex-wrap justify-between gap-x-3 gap-y-1">
      <dt className="text-muted-foreground">{name}</dt>
      <dd className="text-right font-medium tabular-nums">{value}</dd>
    </div>)}</dl>
}

function Mailing({row}:{row:PostageMatch}) {
  const {order,invoice,receipt,statement,budget,net,totals,difference,status} = row
  const product = order.format==='letter_8_5x11'?'Letter':order.format.replace('x',' × ')+' postcard'
  const service = order.mailClass==='standard'?'Marketing Mail':'First-Class'
  return <details className="group border-t first:border-0">
    <summary className="grid cursor-pointer list-none grid-cols-[1fr_auto] items-center gap-3 p-4 hover:bg-muted/50 focus-visible:outline focus-visible:-outline-offset-2 md:grid-cols-[2fr_1fr_1fr_1fr_auto]">
      <span><strong className="block font-semibold">{product} · {service}</strong>
        <span className="text-xs text-muted-foreground">{order.job} · {order.quantity.toLocaleString('en-US')} pieces</span></span>
      <span className="flex items-center justify-end gap-2 md:order-last">
        <span className={cn('rounded-full px-2.5 py-1 text-xs font-semibold',
          status==='matched'?'bg-emerald-100 text-emerald-950':'bg-amber-100 text-amber-950')}>{label[status]}</span>
        <ChevronDown className="size-4 group-open:rotate-180" aria-hidden/>
      </span>
      <span className="col-span-2 grid grid-cols-3 gap-2 tabular-nums md:contents">
        {([['Statement',money(statement?.postageCents??null)],['Net invoice',money(net)],['Difference',signed(difference)]]).map(([title,value])=>
          <span key={title}><span className="block text-xs text-muted-foreground">{title}</span>
            <strong className="font-semibold">{value}</strong></span>)}
      </span>
    </summary>
    <div className="space-y-4 bg-muted/30 p-4">
      {row.issues.length>0 && <ul className="list-disc space-y-1 rounded-md bg-amber-50 py-3 pl-8 pr-3 text-amber-950">
        {row.issues.map(issue=><li key={issue}>{issue}</li>)}
      </ul>}
      <p>{order.order} · Revision {order.revision} · Mail date {order.mailDate} · Rate period {order.ratePeriod}</p>
      <div className="grid gap-5 md:grid-cols-3">
        <div className="space-y-2">
          <h3 className="font-semibold">Statement {statement?.id}</h3>
          {statement && totals ? <>
            <p>{statement.preparation==='automation'?'Automation presort':statement.preparation==='full_rate'?'Full rate':'Unverified'} · {statement.quantity} pieces</p>
            <p className="text-xs text-muted-foreground">{statement.bands.map(b=>b.pieces+' × '+precise(b.unitTenThousandths)).join(' + ')}</p>
            <Amounts lines={[
              ['Gross postage',precise(totals.gross)],['Full-Service discount',precise(totals.discount)],
              ['Calculated postage',money(totals.calculatedCents)],
            ]}/>
          </> : <p>No unique current statement</p>}
        </div>
        <div className="space-y-2">
          <h3 className="font-semibold">Invoice {invoice && invoice.id+' v'+invoice.version}</h3>
          {invoice ? <>
            <p>{invoice.final?'Final':'Provisional'} · {invoice.quantity} pieces · {invoice.format==='letter_8_5x11'?'Letter':invoice.format}</p>
            <Amounts lines={[
              ['Postage',money(invoice.postageCents)],['Postage credit',money(invoice.postageCreditCents)],
              ['Net postage',money(net)],
            ]}/>
            <p className="text-xs text-muted-foreground">Excluded costs include {money(invoice.printCents)} printing, {money(invoice.handlingCents)} handling and {money(invoice.otherCents)} other fees.</p>
            {row.superseded>0 && <p className="text-xs">Earlier invoice versions excluded · {row.superseded}</p>}
          </> : <p>No unique current invoice</p>}
        </div>
        <div className="space-y-2">
          <h3 className="font-semibold">USPS receipt {receipt?.id}</h3>
          {receipt ? <>
            <p>{receipt.accepted?'Accepted':'Unconfirmed'} · {receipt.quantity} pieces · {receipt.statementId}</p>
            <Amounts lines={[
              ['Already affixed',money(receipt.affixedCents)],['Total adjusted',money(receipt.totalAdjustedCents)],
            ]}/>
          </> : <p>Acceptance unverified</p>}
          <p className="border-t pt-2">Prebilling estimate · {order.estimatedOn}</p>
          <p className="font-semibold tabular-nums">{budget ?
            (budget.minCents!==null?money(budget.minCents)+' – ':'Up to ')+money(budget.maxCents) : 'Verify eligibility'}</p>
        </div>
      </div>
    </div>
  </details>
}

function Review({sample}:{sample:PostageBatch}) {
  const [batch,setBatch] = useState<PostageBatch|null>(sample)
  const [loading,load] = useState(false)
  const [issues,setIssues] = useState<PdfIssue[]>([])
  const [extracted,setExtracted] = useState(0)
  const active = useRef<AbortController|null>(null)
  useEffect(()=>()=>{active.current?.abort();active.current=null},[])
  const [openOnly,filter] = useState(false)
  const result = useMemo(()=>batch && reconcilePostage(batch),[batch])
  const visible = result?.rows.filter(row=>!openOnly || row.status!=='matched')??[]
  async function replace(files:File[]) {
    if (!files.length || active.current) return
    const controller=new AbortController()
    active.current=controller
    load(true)
    setBatch(null)
    setIssues([])
    setExtracted(0)
    filter(false)
    try {
      if (files.some(file=>/\.pdf$/i.test(file.name) || file.type==='application/pdf')) {
        const {extractSelectedPdfs}=await import('./postage-reader')
        controller.signal.throwIfAborted()
        const response=await extractSelectedPdfs(files,controller.signal)
        if (active.current!==controller) return
        setIssues(response.issues)
        setExtracted(response.parsed)
        if (!response.issues.length) setBatch({orders:sample.orders,documents:response.documents})
        return
      }
      const documents = await readFictionalFiles(files)
      if (active.current===controller) setBatch({orders:sample.orders,documents})
    } catch {
      // Never show parser details or leave an earlier total visible after failure.
      if (active.current===controller) setIssues([{position:0,reason:'Cannot read this batch. Select a complete set of fictional PDFs or JSON files.'}])
    } finally {
      if (active.current===controller) {active.current=null;load(false)}
    }
  }
  return <section className="space-y-4" aria-labelledby="postage-heading">
    <div className="flex flex-wrap items-start justify-between gap-4">
      <div className="max-w-xl space-y-1">
        <h2 id="postage-heading" className="text-lg font-semibold">Postage reconciliation</h2>
        <p className="text-muted-foreground">Select fictional invoices, statements and receipts together. Use training PDFs or JSON files. Files stay in this tab. Hiding it clears the import.</p>
      </div>
      <div className="flex flex-wrap gap-2">
        <label className={cn('inline-flex cursor-pointer items-center gap-2 rounded-md bg-primary px-4 py-2 font-medium text-primary-foreground focus-within:ring-2 focus-within:ring-ring focus-within:ring-offset-2',loading && 'opacity-60')}>
          <FolderOpen className="size-4" aria-hidden/>Import files
          <input aria-label="Import fictional postage files" className="sr-only" type="file" multiple accept=".pdf,application/pdf,.json,application/json"
            disabled={loading} onChange={event=>{
              const files=Array.from(event.currentTarget.files??[])
              event.currentTarget.value=''
              void replace(files)
            }}/>
        </label>
        <Button variant="outline" disabled={loading || sample===batch} onClick={()=>{setBatch(sample);setIssues([]);setExtracted(0);filter(false)}}>Restore sample</Button>
      </div>
    </div>
    {loading ? <p role="status">Checking files…</p> : !result ?
      <div role="alert" className="space-y-2 rounded-lg border border-amber-300 bg-amber-50 p-4 text-amber-950">
        <h3 className="font-semibold">Manual review required</h3>
        <p>No totals were counted. Check the files below and select the full set again.</p>
        <ul className="list-disc space-y-1 pl-5">{issues.map(issue=>
          <li key={issue.position}>{issue.position>0 && <strong>File {issue.position} · </strong>}{issue.reason}</li>)}</ul>
      </div> :
      <>
        <div role="status" className="grid grid-cols-2 gap-4 rounded-xl border bg-muted/40 p-4 md:grid-cols-4">
          {[['Matched postage',money(result.cents)],['Matched pieces',result.pieces.toLocaleString('en-US')],
            ['Matched jobs',result.matched],['Open jobs',result.rows.length-result.matched]].map(([title,value])=>
            <div key={title}><p className="text-xs text-muted-foreground">{title}</p>
              <p className="mt-1 text-xl font-semibold tabular-nums">{value}</p></div>)}
        </div>
        {result.unassigned.length>0 && <div role="alert" className="rounded-md bg-amber-50 p-3 text-amber-950">
          No approved mailing for {result.unassigned.map(d=>d.id+' ('+d.job+')').join(', ')}. Review separately.
        </div>}
        <div className="flex flex-wrap items-center justify-between gap-2">
          <p className="text-xs text-muted-foreground">{sample===batch?'Sample':extracted?extracted+(extracted===1?' PDF read':' PDFs read'):'Local import'} · {result.replays} exact {result.replays===1?'repeat':'repeats'} ignored · Difference is net invoice minus statement.</p>
          <label className="flex items-center gap-2"><input type="checkbox" checked={openOnly} onChange={e=>filter(e.target.checked)}/>Open jobs only</label>
        </div>
        <div className="overflow-hidden rounded-xl border bg-card shadow-sm">
          {visible.map(row=><Mailing key={row.order.job} row={row}/>)}
          {!visible.length && <p className="p-5">{openOnly?'No open jobs.':'No approved mailings available.'}</p>}
        </div>
      </>}
  </section>
}

export function PostageReview() {
  const state=usePrivateReview('/api/admin/reconciliation/postage',parse,true)
  if (state.kind==='ready' && state.data) return <Review sample={state.data}/>
  if (state.kind==='loading') return <p role="status">Checking postage access…</p>
  return <p role="alert">{state.kind==='denied'?'This account cannot view postage.':'Postage could not be verified. Reload to try again.'}</p>
}
