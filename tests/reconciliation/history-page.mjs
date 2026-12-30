// Cacheable shell without Next's development socket. Each real history
// component reads only its guarded YLS route. The HTML contains no records.
import { createRequire } from 'node:module'
import { readFile, writeFile } from 'node:fs/promises'
import { join } from 'node:path'

const require = createRequire(import.meta.url)

// Observe actual document restoration independently of the account setup method.
export const observeSource = `'use client'
    import {useEffect,useState} from 'react'
    export default function Observe(){
      const [text,show]=useState('Waiting for recovery history')
      useEffect(()=>{
        const app=document.querySelector('[data-exercise]')
        let start=0,cleared=0,changes=0,hides=0,returns=0,frames=0,frame
        let atReturn=0,atFrame=0,restored=0
        let cached=0,stale=0,first=0,staleFirst=0,firstFrame
        let supplier='',width=0,overflow=0
        const detail=node=>/SIM-BATCH-|SIM-CHECK-|Original reservation confirmed|1,420 pieces|Reviewer [12] used|Original records checked|Fresh evidence checked|SIM-CN-|SIM-EVIDENCE-|SIM-003|SIM-C18|SIM-I701|SIM-R701|6[.]08|Reviewer [12] approved|Original supplier evidence|Confirmation interrupted|Updated evidence received|Existing credit confirmed|Credit postings|Customer adjustment/.test(node.textContent)
        const history=()=>!!app.querySelector('[data-batch-history],#credit-title,#timeline-title,[data-credit-supplier] ol li') || detail(app)
        function report(){
          show('Shown '+start+' / cleared '+cleared+' / changes before clear '+changes+
            ' / hides '+hides+' / returns '+returns+' / frames '+frames+
            ' / stale on return '+atReturn+' / stale on frame '+atFrame+' / reinsertions '+restored+
            ' / document '+performance.timeOrigin+' / persisted '+cached+' / stale restore '+stale+
            ' / restore frames '+first+' / stale restore frame '+staleFirst+
            ' / supplier '+supplier+' / viewport '+width+' / overflow '+overflow)
        }
        function observe(records){
          const heading=app.querySelector('#timeline-title,#batch-timeline-title')
          const panel=heading?.closest('[data-credit-supplier],[data-batch-history]') || app
          const current=panel.hasAttribute('data-batch-history')?'batch':panel.dataset.creditSupplier==='redstone'?'redstone':'original'
          if(heading && panel.querySelectorAll('ol li').length===(current==='batch'?7:6) && current!==supplier){
            supplier=current
            start=Date.now()
            cleared=changes=hides=returns=frames=atReturn=atFrame=restored=cached=stale=first=staleFirst=0
            width=window.innerWidth
            overflow=Math.max(0,document.documentElement.scrollWidth-document.documentElement.clientWidth)
          }
          if(!start)return
          if(cleared && (history() || records.some(entry=>[...entry.addedNodes].some(detail)))) restored++
          if(!cleared && !history())cleared=Date.now()
          report()
        }
        function change(){if(start && !cleared)changes++}
        function resumed(event){
          if(!event.persisted)return
          cached++
          if(history())stale++
          firstFrame=requestAnimationFrame(()=>{
            first++
            if(history())staleFirst++
            report()
          })
          report()
        }
        function visibility(){
          if(!start)return
          change()
          cancelAnimationFrame(frame)
          if(document.hidden)hides++
          else {
            returns++
            if(history())atReturn++
            frame=requestAnimationFrame(()=>{
              frames++
              if(history())atFrame++
              report()
            })
          }
          report()
        }
        const watch=new MutationObserver(observe)
        watch.observe(app,{childList:true,subtree:true,characterData:true})
        observe([])
        window.addEventListener('focus',change)
        window.addEventListener('pageshow',resumed,true)
        document.addEventListener('visibilitychange',visibility)
        return ()=>{
          watch.disconnect()
          cancelAnimationFrame(frame)
          cancelAnimationFrame(firstFrame)
          window.removeEventListener('pageshow',resumed,true)
          window.removeEventListener('focus',change)
          document.removeEventListener('visibilitychange',visibility)
        }
      },[])
      return <output>{text}</output>
    }`

export async function historyBundle(root,dir,source=false) {
  const batch=source==='batch'
  if(!batch && typeof source!=='boolean') throw Error('Unknown history exercise')
  const entry = join(dir,'history-entry.jsx')
  const loader = join(dir,'history-loader.cjs')
  await writeFile(entry,`
    import {createRoot} from 'react-dom/client'
    ${batch
      ? "import {BatchRecovery} from '@/components/admin/reconciliation/batch-timeline'"
      : "import {CreditRecovery} from '@/components/admin/reconciliation/credit-timeline'"}
    import Observe from './app/observe'
    createRoot(document.querySelector('main')).render(<>
      <Observe/>
      <div data-exercise="">${batch?'<BatchRecovery/>':'<CreditRecovery redstone={'+source+'}/>'}</div>
    </>)
  `)
  await writeFile(loader,`
    const ts = require('typescript')
    module.exports = function(source) {
      return ts.transpileModule(source,{fileName:this.resourcePath,compilerOptions:{
        target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX
      }}).outputText
    }
  `)
  const compiler = require('next/dist/compiled/webpack/webpack')
  compiler.init()
  const output = join(dir,'history')
  await new Promise((resolve,reject)=>{
    compiler.webpack({
      // The batch display contract is deliberately unavailable in production.
      mode:batch?'development':'production',target:'web',entry,devtool:false,
      output:{path:output,filename:'component.js'},
      resolve:{alias:{'@':root},extensions:['.tsx','.ts','.jsx','.js','.mjs']},
      module:{rules:[{test:/\.[jt]sx?$/,exclude:/node_modules/,loader}]},
      optimization:{minimize:false},
    },(error,stats)=>{
      if (error || stats.hasErrors()) reject(error ?? Error(stats.toString({all:false,errors:true})))
      else resolve()
    })
  })
  return readFile(join(output,'component.js'))
}

export function page(res,body,{cache=false}={}) {
  res.writeHead(200,{
    'Content-Type':'text/html; charset=utf-8',
    'Cache-Control':cache?'private, no-cache':'private, no-store',
    'Content-Security-Policy':"default-src 'none'; frame-ancestors 'none'; script-src 'self'; connect-src 'self'; form-action 'self'",
  })
  res.end('<!doctype html><title>Local YLS history exercise</title>'+body)
}
