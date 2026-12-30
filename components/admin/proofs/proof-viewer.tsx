'use client'

import { useEffect, useRef, useState, type RefObject } from 'react'
import { Columns2, Eye, EyeOff, Layers, Loader2, Maximize2, Minus, Plus, ScanLine } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { cn } from '@/lib/utils'
import type { ProofComparison } from '@/lib/fulfillment/proof-comparison'
import { differencePixels, issueBounds, panTo, raster, validProofImage } from './proof-viewer-geometry'

type Mode = 'Side by side' | 'Overlay' | 'Difference'
const modes = [['Side by side', Columns2], ['Overlay', Layers], ['Difference', ScanLine]] as const
const zoomSteps = [100, 150, 200, 300, 400]
const controls = 'flex min-w-0 flex-wrap items-center gap-0.5 rounded-lg bg-muted p-1'
const choice = 'h-8 gap-1.5 px-2 text-xs aria-pressed:bg-background aria-pressed:text-foreground aria-pressed:shadow-sm'

type ViewerProps = {
  original: string[]
  expected: string[]
  received: string[]
  issues: ProofComparison['issues']
  focusIndex: number | null
  onFocusIssue: (index:number | null) => void
  onAvailabilityChange?: (ready:boolean) => void
  initialPage?: number
}

async function decodePage(src:string) {
  if (!validProofImage(src)) throw new Error('Invalid proof image')
  const image = new Image()
  image.src = src
  await image.decode()
  if (image.naturalWidth !== raster.width || image.naturalHeight !== raster.height) {
    throw new Error('Wrong proof size')
  }
  return image
}

type Page = HTMLImageElement | 'loading' | 'error' | undefined

function usePage(src:string | undefined, attempt:number):Page {
  const [result,setResult] = useState<{src:string; attempt:number; page:HTMLImageElement | 'error'}>()
  useEffect(() => {
    if (!src) return
    let current = true
    void decodePage(src).then(
      page => { if (current) setResult({ src, attempt, page }) },
      () => { if (current) setResult({ src, attempt, page:'error' }) },
    )
    return () => { current = false }
  }, [src,attempt])
  if (!src) return undefined
  return result?.src === src && result.attempt === attempt ? result.page : 'loading'
}

function isDecoded(page:Page):page is HTMLImageElement {
  return !!page && typeof page !== 'string'
}

function drawLayer(canvas:HTMLCanvasElement, source:HTMLImageElement) {
  const context = canvas.getContext('2d')
  if (!context) throw new Error('Cannot draw this page')
  context.drawImage(source, 0, 0)
  return context
}

type MarkersProps = Pick<ViewerProps, 'issues' | 'focusIndex' | 'onFocusIssue'> & { page:number }

function Markers({ issues, focusIndex, onFocusIssue, page }:MarkersProps) {
  const used = new Map<string, number>()
  return issues.map((issue, index) => {
    if (issue.page !== page) return null
    const bounds = issueBounds(issue.location)
    if (!bounds) return null
    const { x, y, w, h } = bounds
    const selected = index === focusIndex
    const box = issue.location.startsWith('Pixels ')
    const color = selected ? 'border-amber-500' : 'border-rose-700'
    const anchor = (box ? x+w : x) * 100
    const key = [Math.round(anchor/10), Math.round(y*10), box].join('-')
    const offset = used.get(key) ?? 0
    used.set(key, offset+1)
    const dx = (box ? 1 : -1) * (16 + offset*26)
    return (
      <div key={index} className={cn('pointer-events-none absolute inset-0', selected && 'z-10')}>
        <span
          aria-hidden="true"
          className={cn('absolute min-h-2 min-w-2 border-2 ring-1 ring-white', color,
            box ? 'rounded-sm' : '-translate-x-1/2 -translate-y-1/2 rounded-full')}
          style={{ left:x*100+'%', top:y*100+'%', width:w*100+'%', height:h*100+'%' }}
        />
        <button type="button" aria-pressed={selected}
          aria-label={'Focus discrepancy '+(index+1)+', '+issue.location}
          title={'Discrepancy '+(index+1)+' · '+issue.location}
          onClick={() => onFocusIssue(selected ? null : index)}
          className={cn('pointer-events-auto absolute flex size-6 -translate-x-1/2 -translate-y-1/2 items-center justify-center',
            'rounded-full border-2 border-white text-xs font-bold shadow-md focus-visible:outline focus-visible:outline-2',
            'focus-visible:outline-offset-2 focus-visible:outline-slate-900',
            selected ? 'bg-amber-400 text-slate-950' : 'bg-rose-700 text-white hover:bg-rose-800')}
          style={{
            left:'clamp(14px, calc('+anchor+'% + '+dx+'px), 100% - 14px)',
            top:'clamp(14px, calc('+y*100+'% - 14px), 100% - 14px)',
          }}>
          {index+1}
        </button>
      </div>
    )
  })
}

type PaneProps = {
  label:string
  caption:string
  src:Page
  compareWith?:Page
  onDrawError:(failed:boolean)=>void
  mode:Mode
  zoom:number
  opacity:number
  paneRef:RefObject<HTMLDivElement | null>
  sync:(source:HTMLDivElement)=>void
  markers?:MarkersProps
}

function ProofPane({ label, caption, src, compareWith, onDrawError, mode, zoom, opacity, paneRef, sync, markers }:PaneProps) {
  const base = useRef<HTMLCanvasElement>(null)
  const layer = useRef<HTMLCanvasElement>(null)
  const [result,setResult] = useState<{
    src:Page; compareWith?:Page; mode:Mode; status:'ready'|'error'
  }>()
  const missing = !src || (mode !== 'Side by side' && !compareWith)
  // During a page or mode change, never show the previous raster under the new label.
  const status = src === 'error' || compareWith === 'error' ? 'error' :
    result && result.src === src && result.compareWith === compareWith && result.mode === mode ? result.status : 'loading'
  useEffect(() => {
    if (!isDecoded(src) || (mode !== 'Side by side' && !isDecoded(compareWith))) return
    if (!base.current || !layer.current) return
    try {
      const under = drawLayer(base.current,src)
      if (isDecoded(compareWith)) {
        const over = drawLayer(layer.current,compareWith)
        if (mode === 'Difference') {
          const original = under.getImageData(0,0,raster.width,raster.height)
          const proof = over.getImageData(0,0,raster.width,raster.height)
          proof.data.set(differencePixels(original.data, proof.data))
          over.putImageData(proof,0,0)
        }
      }
      setResult({ src, compareWith, mode, status:'ready' })
    } catch {
      setResult({ src, compareWith, mode, status:'error' })
      onDrawError(true)
    }
  }, [src,compareWith,mode,onDrawError])
  const ready = !missing && status === 'ready'

  return (
    <figure className="min-w-0">
      <figcaption className="mb-2 text-xs font-medium">{caption}</figcaption>
      <div className="relative overflow-hidden rounded border bg-white shadow-sm focus-within:ring-2 focus-within:ring-ring">
        <div role="region" aria-label={label} tabIndex={ready && zoom > 100 ? 0 : undefined}
          className={cn('aspect-[7/5] overflow-auto',
            zoom > 100 && 'overscroll-contain')}
          onScroll={event => sync(event.currentTarget)} ref={paneRef}>
          <div className={cn('relative aspect-[7/5]', !ready && 'invisible')} style={{ width:zoom+'%' }}>
            <canvas {...raster} className="absolute inset-0 h-full w-full" role="img" aria-label={label} ref={base} />
            <canvas {...raster} className="absolute inset-0 h-full w-full" aria-hidden ref={layer}
              style={{ opacity: mode === 'Overlay' ? opacity/100 : mode === 'Difference' ? 1 : 0 }} />
            {ready && markers && <Markers {...markers} />}
          </div>
        </div>
        {!ready && (
          <div className="absolute inset-0 flex flex-wrap items-center justify-center gap-2 bg-background p-3 text-sm text-muted-foreground">
            {missing ? <span role="status">{src || caption === 'Supplier proof' ? 'No supplier proof for this side.' : 'No reference for this side.'}</span>
            : status === 'error' ? <span role="alert">Could not display this proof.</span>
            : <span role="status" className="flex items-center gap-2"><Loader2 className="size-4 motion-safe:animate-spin" />Loading proof…</span>}
          </div>
        )}
      </div>
    </figure>
  )
}

export function ProofViewer({ original, expected, received, issues, focusIndex, onFocusIssue, onAvailabilityChange, initialPage }:ViewerProps) {
  const [side, setSide] = useState(initialPage === 2 ? 2 : 1)
  const [mode, setMode] = useState<Mode>('Side by side')
  const [merged, setMerged] = useState(false)
  const [opacity, setOpacity] = useState(50)
  const [step, setStep] = useState(0)
  const [showMarkers, setShowMarkers] = useState(true)
  const [attempt, setAttempt] = useState(0)
  const [drawError, setDrawError] = useState(false)
  // Verify even the hidden reference and the side the reviewer has not selected.
  const originals = [usePage(original[0],attempt), usePage(original[1],attempt)]
  const merges = [usePage(expected[0],attempt), usePage(expected[1],attempt)]
  const proofs = [usePage(received[0],attempt), usePage(received[1],attempt)]
  const pages = [...originals,...merges,...proofs]
  const missing = [original,expected,received].some(pair => pair.length !== 2) || pages.includes(undefined)
  const failed = drawError || pages.includes('error')
  const available = !missing && !failed && pages.every(isDecoded)
  const notify = useRef(onAvailabilityChange)
  useEffect(() => {
    notify.current = onAvailabilityChange
    onAvailabilityChange?.(available)
  }, [available,onAvailabilityChange])
  useEffect(() => () => notify.current?.(false), [])
  const left = useRef<HTMLDivElement>(null)
  const right = useRef<HTMLDivElement>(null)
  const prior = useRef(focusIndex)
  const focused = focusIndex !== null ? issues[focusIndex] : undefined
  const focusLocation = focused?.location
  const page = focused?.page === 1 || focused?.page === 2 ? focused.page : side
  const sideName = page === 2 ? 'Back' : 'Front'
  const reference = (merged ? merges : originals)[page-1]
  const proof = proofs[page-1]
  const zoom = zoomSteps[step]
  const referenceName = merged ? 'Expected merge' : 'Customer original'
  const activeMode = !proof || !reference ? 'Side by side' : mode
  const split = activeMode === 'Side by side'
  const title = split ? 'Supplier proof' : activeMode+' · '+referenceName+' and supplier proof'
  const located = issues.some(issue => issue.page === page && issueBounds(issue.location))

  useEffect(() => {
    if (focusIndex !== null) {
      setSide(page)
      setShowMarkers(true)
      if (prior.current !== focusIndex) right.current?.scrollIntoView({ block:'nearest' })
    }
    prior.current = focusIndex
  }, [page,focusIndex])

  useEffect(() => {
    const bounds = focusLocation && issueBounds(focusLocation)
    const x = bounds ? bounds.x + bounds.w/2 : 0.5
    const y = bounds ? bounds.y + bounds.h/2 : 0.5
    for (const pane of [left.current,right.current]) {
      if (!pane) continue
      pane.scrollLeft = panTo(x,pane.scrollWidth,pane.clientWidth)
      pane.scrollTop = panTo(y,pane.scrollHeight,pane.clientHeight)
    }
  }, [page,zoom,activeMode,focusIndex,focusLocation])

  function sync(source:HTMLDivElement) {
    const target = source === right.current ? left.current : right.current
    if (!target || zoom === 100) return
    const x = source.scrollLeft / (source.scrollWidth-source.clientWidth || 1) * (target.scrollWidth-target.clientWidth)
    const y = source.scrollTop / (source.scrollHeight-source.clientHeight || 1) * (target.scrollHeight-target.clientHeight)
    if (Math.abs(x-target.scrollLeft) > 1) target.scrollLeft = x
    if (Math.abs(y-target.scrollTop) > 1) target.scrollTop = y
  }

  const common = { mode:activeMode, zoom, opacity, sync, onDrawError:setDrawError }
  const markers = { issues, page, focusIndex, onFocusIssue }
  return (
    <section aria-label="Proof comparison" className="min-w-0 overflow-hidden rounded-lg border bg-card text-card-foreground shadow-sm">
      <div className="flex flex-wrap items-center justify-between gap-2 border-b p-3">
        <div role="group" aria-label="Postcard side" className={controls}>
          {['Front','Back'].map((name,i) => (
            <Button key={name} type="button" size="sm" className="h-8 px-3 text-xs" variant={page === i+1 ? 'brand' : 'ghost'}
              aria-pressed={page === i+1} onClick={() => { setSide(i+1); onFocusIssue(null) }}>{name}</Button>
          ))}
        </div>
        <div role="group" aria-label="Comparison mode" className={controls}>
          {modes.map(([name,Icon]) => (
            <Button key={name} type="button" variant="ghost" size="sm" className={choice}
              disabled={name !== 'Side by side' && (!proof || !reference)}
              aria-pressed={name === activeMode} onClick={() => setMode(name)}>
              <Icon className="hidden lg:block" aria-hidden />{name}
            </Button>
          ))}
        </div>
        <div role="group" aria-label="Proof zoom" className="flex items-center gap-0.5">
          <Button type="button" size="icon" className="size-8" variant="ghost" aria-label="Zoom out"
            disabled={step === 0} onClick={() => setStep(step-1)}><Minus /></Button>
          <output className="w-11 text-center text-xs font-medium tabular-nums">{zoom}%</output>
          <Button type="button" size="icon" className="size-8" variant="ghost" aria-label="Zoom in"
            disabled={step === zoomSteps.length-1} onClick={() => setStep(step+1)}><Plus /></Button>
          <Button type="button" size="icon" className="size-8" variant="ghost" aria-label="Fit to panel" title="Fit to panel"
            disabled={step === 0} onClick={() => setStep(0)}><Maximize2 /></Button>
        </div>
      </div>
      <div className="space-y-3 bg-muted/50 p-3 sm:p-4">
        {missing ? <p role="alert" className="text-sm text-destructive">
          The original, expected merge and supplier proof must each have exactly two sides.
        </p> : failed ? <div role="alert" className="flex flex-wrap items-center gap-2 text-sm text-destructive">
          One or more proof images could not be displayed.
          <Button type="button" variant="outline" size="sm" onClick={() => {
            setDrawError(false)
            setAttempt(n => n+1)
          }}>Retry</Button>
        </div> : !available && <p role="status" className="text-xs text-muted-foreground">Checking both sides of all three files…</p>}
        <div className={cn('mx-auto grid gap-4', split ? 'grid-cols-[repeat(auto-fit,minmax(min(100%,15rem),1fr))]' : 'max-w-2xl')}>
          {split && <ProofPane {...common} src={reference} label={sideName+' of '+referenceName} caption={referenceName} paneRef={left} />}
          <ProofPane {...common} src={split ? proof : reference} compareWith={split ? undefined : proof}
            label={sideName+' of '+title} caption={title} paneRef={right} markers={showMarkers ? markers : undefined} />
        </div>
        {activeMode === 'Overlay' && (
          <label className="mx-auto flex max-w-md flex-wrap items-center gap-2 text-xs">
            Supplier opacity
            <input type="range" min="0" max="100" step="5" value={opacity} aria-label="Supplier opacity"
              onChange={event => setOpacity(Number(event.target.value))} className="min-w-16 flex-1 accent-primary" />
            <span className="w-9 tabular-nums">{opacity}%</span>
          </label>
        )}
        {activeMode === 'Difference' && <p className="flex items-center gap-2 text-xs text-muted-foreground">
          <span className="size-2.5 shrink-0 rounded-sm bg-rose-700" /> Red pixels differ from the selected reference.
        </p>}
      </div>
      <div className="flex flex-wrap items-center justify-between gap-2 border-t px-3 py-2">
        <div role="group" aria-label="Comparison reference" className={controls}>
          <Button type="button" size="sm" variant="ghost" className={choice} aria-pressed={!merged}
            onClick={() => setMerged(false)}>Original</Button>
          <Button type="button" size="sm" variant="ghost" className={choice} aria-pressed={merged} disabled={!expected[page-1]}
            onClick={() => setMerged(true)}>Expected merge</Button>
        </div>
        {located && <Button type="button" variant="ghost" size="sm" aria-pressed={showMarkers} className="h-8 px-2 text-xs"
          onClick={() => setShowMarkers(!showMarkers)}>
          {showMarkers ? <EyeOff /> : <Eye />}{showMarkers ? 'Hide markers' : 'Show markers'}
        </Button>}
        {!merged && page === 2 && expected[1] && (
          <p className="w-full text-xs text-muted-foreground">Select Expected merge to check the address and postal marks.</p>
        )}
        {focused && !issueBounds(focused.location) &&
          <p role="status" className="w-full text-xs">No exact position is available for this issue.</p>}
      </div>
    </section>
  )
}
