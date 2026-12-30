// Isolated page fixture follows the proof dashboard preview. No app login or Supabase in preview mode.
import { mkdir, writeFile } from 'node:fs/promises'
import { dirname,join } from 'node:path'
import { createServer } from 'node:http'
import next from 'next'

const root=process.cwd()
const preview=process.argv[2]==='--preview'
if(process.env.NODE_ENV!=='development'||!process.env.YLS_PAF_LOCAL_STAFF)throw Error('Start the local PAF runner')
const dir=preview?join(root,'.cache','yls-paf-preview'):root
if(preview){
  const files={
    'next.config.mjs':`export default {
      devIndicators:false,experimental:{externalDir:true},
      webpack(config) { config.resolve.alias['@']=${JSON.stringify(root)}; return config }
    }`,
    'postcss.config.mjs':`export default {plugins:{tailwindcss:{config:${JSON.stringify(join(dir,'tailwind.config.cjs'))}}}}`,
    'tailwind.config.cjs':`const load=require('tailwindcss/loadConfig')
      module.exports={...load(${JSON.stringify(join(root,'tailwind.config.ts'))}),
        content:[${JSON.stringify(join(root,'components').replaceAll('\\','/')+'/**/*.{ts,tsx}')} ]}`,
    'app/layout.jsx':`import '@/app/globals.css'
      export default function Layout({children}){return <html lang="en"><body><main className="mx-auto max-w-7xl p-4 md:p-8">{children}</main></body></html>}`,
    'app/dashboard/admin/paf/page.jsx':`export {PafDashboard as default} from '@/components/admin/paf/dashboard'`,
    'app/api/admin/paf/route.js':`import {localStaffResponse} from '@/lib/paf/local'
      export function GET(request){return localStaffResponse(request,'staff-demo')}
      export const POST=GET`,
  }
  for(const [name,body] of Object.entries(files)){
    const path=join(dir,name)
    await mkdir(dirname(path),{recursive:true})
    await writeFile(path,body)
  }
  process.chdir(dir)
}
const hostname='127.0.0.1',port=3010
const app=next({dev:true,dir,hostname,port})
await app.prepare()
const server=createServer(app.getRequestHandler())
server.listen(port,hostname,()=>console.log('Fictional PAF dashboard on http://127.0.0.1:3010/dashboard/admin/paf'))
async function shutdown(){
  server.close()
  server.closeAllConnections()
  await app.close()
  process.exit(0)
}
process.stdin.once('end',shutdown)
process.stdin.resume()
process.once('SIGTERM',shutdown)
process.once('SIGINT',shutdown)
