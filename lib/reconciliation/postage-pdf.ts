import type { PDFDocumentLoadingTask, PDFPageProxy } from 'pdfjs-dist'
import type { PostageDocument } from './postage-contract'
import { ManualReview, parsePostageFields } from './postage-pdf-fields'

export interface TrainingReader {
  open(bytes:ArrayBuffer):PDFDocumentLoadingTask
  ops:typeof import('pdfjs-dist')['OPS']
}
export type PdfIssue = {position:number; reason:string}
export type Extraction = {documents:PostageDocument[]; issues:PdfIssue[]; parsed:number}

function checkBytes(bytes:ArrayBuffer) {
  const raw = new Uint8Array(bytes)
  const decode=(at:number,length:number)=>new TextDecoder('latin1').decode(raw.subarray(at,at+length))
  const trailer=/startxref\s+(\d+)\s+%%EOF\s*$/.exec(decode(Math.max(raw.length-1024,0),1024))
  const offset=Number(trailer?.[1])
  if (!/^%PDF-\d\.\d/.test(decode(0,8)) || !Number.isSafeInteger(offset) ||
      offset<8 || offset>=raw.length || !/^(xref\b|\d+\s+\d+\s+obj\b)/.test(decode(offset,64))) {
    throw new ManualReview('Incomplete PDF. Select the complete original training file.')
  }
}

async function readPage(page:PDFPageProxy, ops:TrainingReader['ops'], pageCount:number) {
  const layout=()=>new ManualReview('Unclear layout, overlapping text or unsupported graphics. Check the original page.')
  const view=page.getViewport({scale:1})
  if (view.width!==612 || view.height!==792 || page.rotate!==0 ||
      (await page.getAnnotations()).length || await page.getJSActions()) throw layout()
  const {items}=await page.getTextContent()
  const text=items.filter(t=>'str' in t && t.str.trim())
  if (!text.length) throw new ManualReview('No readable text. Supply a text PDF instead of a scan.')
  if (text.length>100) throw layout()
  // These training pages contain only dark, horizontal text on white.
  // A mask, drawing, alternate layer or hidden text can change what staff see.
  const allowed=new Set<number>([ops.save,ops.restore,ops.beginText,ops.endText,ops.setFillRGBColor,
    ops.dependency,ops.setFont,ops.setLeading,ops.setTextMatrix,ops.showText,ops.nextLine])
  const {fnArray,argsArray}=await page.getOperatorList()
  for (let i=0;i<fnArray.length;i++) {
    if (!allowed.has(fnArray[i])) throw layout()
    if (fnArray[i]===ops.setFillRGBColor && !/^#[0-7][a-f\d][0-7][a-f\d][0-7][a-f\d]$/i.test(argsArray[i][0])) {
      throw layout()
    }
  }
  const lines=new Map<number,{x:number;end:number;str:string}[]>()
  for (const item of text) {
    if (!('str' in item)) throw layout()
    const [a,b,c,d,x,y]=item.transform
    if (b!==0 || c!==0 || a!==d || a<9 || a>25 || item.width<=0 ||
        x<36 || x+item.width>576 || y<30 || y>756 || !Number.isInteger(y) ||
        !/^[\x20-\x7e]+$/.test(item.str)) throw layout()
    const row=lines.get(y)??[]
    row.push({x,end:x+item.width,str:item.str.trim()})
    lines.set(y,row)
  }
  const rows:[string,string][]=[]
  let title='',id='',banner=false,footer=false,last=800
  for (const [y,runs] of [...lines].sort(([a],[b])=>b-a)) {
    runs.sort((a,b)=>a.x-b.x)
    if (last-y<20 || runs[0].x!==48 || runs.some((r,i)=>i>0 && r.x<runs[i-1].end-0.2)) throw layout()
    last=y
    if (y===738) banner=runs.map(r=>r.str).join(' ')==='YLS / FICTIONAL TRAINING DOCUMENT'
    else if (y===693 && runs.length===1) title=runs[0].str
    else if (y===665 && runs.length===1) id=runs[0].str
    else if (y===40 && runs.length===2) {
      footer=runs[0].str==='No payment or mailing authority' &&
        runs[1].str==='Page '+page.pageNumber+' of '+pageCount
    } else if (y>60 && y<640 && runs.length===2 && runs[1].x===338) {
      rows.push([runs[0].str,runs[1].str])
    } else throw layout()
  }
  if (!banner || !title || !id) throw new ManualReview('Missing training header or document reference.')
  if (!footer || !rows.length) throw new ManualReview('Page count or sequence is unclear. Check all pages.')
  return {title,id,rows}
}

async function extract(file:File,reader:TrainingReader,signal:AbortSignal) {
  const bytes=await file.arrayBuffer()
  signal.throwIfAborted()
  checkBytes(bytes)
  const task=reader.open(bytes)
  let cleanup:Promise<void>|undefined
  let timedOut=false
  function stop() {
    cleanup??=task.destroy()
    return cleanup
  }
  const timer=setTimeout(()=>{timedOut=true;void stop()},15000)
  signal.addEventListener('abort',stop,{once:true})
  try {
    const pdf=await task.promise
    if (pdf.numPages<1 || pdf.numPages>3 || pdf.isPureXfa || await pdf.hasJSActions() ||
        await pdf.getAttachments() || await pdf.getJSActions()) {
      throw new ManualReview('Unsupported pages, attachments or active content.')
    }
    const pages=[]
    for (let n=1;n<=pdf.numPages;n++) {
      signal.throwIfAborted()
      pages.push(await readPage(await pdf.getPage(n),reader.ops,pdf.numPages))
    }
    const {title,id}=pages[0]
    if (pages.some(p=>p.title!==title || p.id!==id)) throw new ManualReview('Document references differ across pages.')
    if (timedOut) throw new ManualReview('Reading timed out. Verify the original PDF.')
    return parsePostageFields(title,id,pages.flatMap(p=>p.rows))
  } finally {
    clearTimeout(timer)
    signal.removeEventListener('abort',stop)
    await stop()
  }
}

// An unreadable file could supersede a readable one. Never reconcile a partial selection.
export async function readPostagePdfs(files:File[],reader:TrainingReader,signal:AbortSignal):Promise<Extraction> {
  const issues:PdfIssue[]=[]
  const documents:PostageDocument[]=[]
  if (!files.length || files.length>24 || files.reduce((n,f)=>n+f.size,0)>8*1024*1024) {
    return {parsed:0,documents,issues:[{position:0,reason:'Select 1–24 fictional PDFs totaling at most 8 MiB.'}]}
  }
  for (const [index,file] of files.entries()) {
    signal.throwIfAborted()
    try {
      if (!/\.pdf$/i.test(file.name) || file.size>1024*1024) {
        throw new ManualReview('Use only fictional PDFs up to 1 MiB each. Select JSON files separately.')
      }
      documents.push(await extract(file,reader,signal))
    } catch (error) {
      signal.throwIfAborted()
      const reason=error instanceof ManualReview ? error.message :
        'Unreadable or protected PDF. Verify the file and obtain a clear copy.'
      issues.push({position:index+1,reason})
    }
  }
  signal.throwIfAborted()
  return {documents:issues.length?[]:documents,issues,parsed:documents.length}
}
