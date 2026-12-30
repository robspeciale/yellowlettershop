// Isolated browser fixture. No application account, environment files or order services.
import { mkdir, writeFile } from 'node:fs/promises'
import { resolve, dirname, join } from 'node:path'
import { fileURLToPath } from 'node:url'
import { spawn } from 'node:child_process'

const root=resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const withCheckLetter=process.argv.includes('--check-letter')
const sandbox=join(root,'.cache',withCheckLetter?'yls-check-letter-preview':'yls-shadow-preview')
const files={
  'next.config.mjs':`export default {
    devIndicators:false,experimental:{externalDir:true},
    webpack(config) { config.resolve.alias['@']=${JSON.stringify(root)}; return config }
  }`,
  'postcss.config.mjs':`export default {plugins:{tailwindcss:{config:${JSON.stringify(join(sandbox,'tailwind.config.cjs'))}}}}`,
  'tailwind.config.cjs':`const load=require('tailwindcss/loadConfig')
    module.exports={...load(${JSON.stringify(join(root,'tailwind.config.ts'))}),
      content:['../../components/admin/**/*.{ts,tsx}','../../components/ui/**/*.{ts,tsx}','../../tests/orders/*-preview.tsx']}`,
  'app/layout.jsx':`import '@/app/globals.css'
    export default function Layout({children}) {
      return <html lang="en"><body>{children}</body></html>
    }`,
  'app/page.jsx':`export {default} from '@/tests/orders/yellow-letter-preview'`,
  'app/orders/new/page.jsx':`export {default} from '@/tests/orders/yellow-letter-preview'`,
  'app/dashboard/admin/layout.jsx':`export {AdminLayout as default} from '@/components/admin/admin-layout'`,
  'app/dashboard/pilot-incidents/page.jsx':`export {BackupIncidents as default} from '@/components/admin/proofs/backup-incidents'`,
  'app/dashboard/admin/proofs/page.jsx':`export {default} from '@/app/dashboard/admin/proofs/page'`,
  'app/holds/page.jsx':`import {DispatchHold} from '@/components/admin/orders/dispatch-hold'
    export default function Page(){return <><DispatchHold reason="disabled"/><DispatchHold reason="proof-only"/></>}`,
  'app/api/pilot/incidents/route.js':`export {GET,POST} from '../../admin/proofs/shadow/route'`,
  'app/api/admin/proofs/shadow/route.js':`import {resolve} from 'node:path'
    import {commandSchema} from '@/lib/fulfillment/shadow-contract'
    import {loadEvidence} from '@/lib/fulfillment/shadow-evidence'
    import {imagesFor, startShadow, updateShadow} from '@/lib/fulfillment/shadow-review'
    import {backupView} from '@/lib/fulfillment/pilot-coverage'
    import {budgetView} from '@/lib/fulfillment/shadow-validation'
    async function respond(req){
      if (process.env.NODE_ENV!=='development'||req.headers.get('host')!=='127.0.0.1:3010'||
        (req.method==='POST'&&req.headers.get('origin')!=='http://127.0.0.1:3010')) return new Response('',{status:403})
      const input=await loadEvidence(resolve('..'))
      const limited=new URL(req.url).pathname==='/api/pilot/incidents'
      const reviewer=limited?{role:'backup',actor:'staff-000000000001'}:{role:'super_admin',actor:'staff-000000000000'}
      let state=globalThis.ylsPreviewState??=startShadow(input.data,input.fingerprint,new Date().toISOString())
      if(req.method==='POST'){
        const parsed=commandSchema.safeParse(await req.json())
        if(!parsed.success)return new Response('',{status:400})
        try { globalThis.ylsPreviewState=state=updateShadow(state,input.data,parsed.data,reviewer,new Date().toISOString()) }
        catch { return new Response('',{status:409}) }
      }
      const output=limited?backupView(state):{...state,budget:budgetView(state),images:imagesFor(input.data),role:reviewer.role}
      return Response.json(output,{headers:{'cache-control':'no-store'}})
    }
    export const GET=respond
    export const POST=respond`,
}
if (withCheckLetter) {
  const {buildCheckLetterExamples}=await import('../orders/check-letter-proof.mjs')
  const examples=await buildCheckLetterExamples()
  files['app/orders/check-letter/examples.json']=JSON.stringify(examples)
  files['app/orders/check-letter/page.jsx']=`import CheckLetterPreview from '@/tests/orders/check-letter-preview'
    import examples from './examples.json'
    export default function Page(){return <CheckLetterPreview examples={examples}/>}
  `
  files['check-letter-sample.png']=Buffer.from(examples[0].image.split(',')[1],'base64')
}
for (const [file,source] of Object.entries(files)) {
  const dest=join(sandbox,file)
  await mkdir(dirname(dest),{recursive:true})
  await writeFile(dest,source)
}
const child=spawn(process.execPath,[join(root,'node_modules/next/dist/bin/next'),'dev','-H','127.0.0.1','-p','3010'],
  {cwd:sandbox,windowsHide:true,stdio:'inherit',env:{...process.env,NEXT_TELEMETRY_DISABLED:'1'}})
child.on('exit',code=>{process.exitCode=code??1})
