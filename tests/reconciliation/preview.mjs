// Fictional UI fixture. The generated routes live only in the isolated Next project.
import { mkdir, writeFile } from 'node:fs/promises'
import { createServer } from 'node:http'
import { dirname, join, resolve } from 'node:path'
import { createInterface } from 'node:readline'
import { fileURLToPath } from 'node:url'

if (process.argv.length !== 3 || process.argv[2] !== '--preview' || process.env.NODE_ENV === 'production') {
  throw new Error('Use node tests/reconciliation/preview.mjs --preview for local development only.')
}

// Load Next after changing directories so it cannot load the real project environment.
const system = new Set(['PATH', 'SYSTEMROOT', 'COMSPEC', 'TEMP', 'TMP', 'TMPDIR', 'WINDIR', 'USERPROFILE',
  'LOCALAPPDATA', 'APPDATA', 'HOME', 'PATHEXT', 'SYSTEMDRIVE', 'PROCESSOR_ARCHITECTURE', 'NUMBER_OF_PROCESSORS'])
for (const key of Object.keys(process.env)) {
  if (!system.has(key.toUpperCase())) delete process.env[key]
}
process.env.NODE_ENV = 'development'
process.env.NEXT_TELEMETRY_DISABLED = '1'

const root = resolve(dirname(fileURLToPath(import.meta.url)), '../..')
const dir = join(root, '.cache', 'yls-reconciliation-preview')
const dashboard = '/dashboard/admin/reconciliation'
const files = {
  'next.config.mjs': `export default {
    devIndicators: false, experimental: { externalDir: true },
    webpack(config) { config.resolve.alias['@'] = ${JSON.stringify(root)}; return config }
  }`,
  'postcss.config.mjs': `export default { plugins: { tailwindcss: { config: ${JSON.stringify(join(dir, 'tailwind.config.cjs'))} } } }`,
  'tailwind.config.cjs': `const load = require('tailwindcss/loadConfig')
    module.exports = { ...load(${JSON.stringify(join(root, 'tailwind.config.ts'))}),
      content: ['./app/**/*.jsx', ${JSON.stringify(join(root, 'components').replaceAll('\\', '/') + '/**/*.{ts,tsx}')}]
    }`,
  'app/layout.jsx': `import '@/app/globals.css'
    export default function Layout({ children }) {
      return <html lang="en"><body>{children}</body></html>
    }`,
  'app/dashboard/admin/reconciliation/page.jsx': `import { ReconciliationDashboard } from '@/components/admin/reconciliation/dashboard'
    export default function Page() {
      return <main className="mx-auto max-w-7xl p-4 md:p-8"><ReconciliationDashboard /></main>
    }`,
  'app/phone/page.jsx': `export default function Phone() {
    return <iframe title="Fictional staff reconciliation at 390 pixels" src="${dashboard}" width="390" height="844" />
  }`,
  'app/api/admin/reconciliation/route.js': `import { staffResponse } from '@/lib/reconciliation/http'
    export const dynamic = 'force-dynamic'
    export function GET(request) { return staffResponse(request, 'staff-demo') }
    export const POST = GET`,
  // Only the same isolated demo reviewer as the queue. Never proxy to the real application.
  'app/api/admin/reconciliation/postage/route.js': `import { localGuard } from '@/lib/reconciliation/http'
    import { readPostageBatch } from '@/lib/reconciliation/postage-source'
    export const dynamic = 'force-dynamic'
    export function GET(request) {
      const denied = localGuard(request)
      if (denied) return denied
      const headers = {'Cache-Control':'private, no-store'}
      if (request.headers.get('x-yls-access-only')==='1') return new Response(null,{status:204,headers})
      return Response.json(readPostageBatch(),{headers})
    }`,
  'app/api/admin/reconciliation/credit-recovery/route.js': `import { localGuard } from '@/lib/reconciliation/http'
    import { timelineResponse } from '@/lib/reconciliation/credit-timeline'
    import { readCreditTimeline } from '@/lib/reconciliation/credit-timeline-source'
    export const dynamic = 'force-dynamic'
    export function GET(request) {
      const denied = localGuard(request)
      if (denied) return denied
      if (request.headers.get('x-yls-access-only')==='1') {
        return new Response(null,{status:204,headers:{'Cache-Control':'private, no-store'}})
      }
      return Response.json(timelineResponse.parse({timeline:readCreditTimeline()}),
        {headers:{'Cache-Control':'private, no-store'}})
    }`,
}
for (const [name, body] of Object.entries(files)) {
  const file = join(dir, name)
  await mkdir(dirname(file), { recursive: true })
  await writeFile(file, body)
}
process.chdir(dir)

const { default: next } = await import('next')
const hostname = '127.0.0.1'
const port = 3010
const origin = 'http://' + hostname + ':' + port
const app = next({ dev: true, dir, hostname, port })
await app.prepare()
const handle = app.getRequestHandler()
const server = createServer((request, response) => {
  if (request.headers.host !== hostname + ':' + port) {
    response.writeHead(404).end()
    return
  }
  return handle(request, response)
})
server.listen(port, hostname, () => {
  console.log('Fictional staff preview ' + origin + dashboard)
  console.log('Phone viewport ' + origin + '/phone')
  console.log('Type stop and press Enter to close the preview.')
})

let closing = false
async function shutdown() {
  if (closing) return
  closing = true
  server.close()
  server.closeAllConnections()
  await app.close()
  process.exit(0)
}
const input = createInterface({ input: process.stdin })
input.on('line', line => { if (line.trim() === 'stop') void shutdown() })
input.once('close', shutdown)
process.once('SIGINT', shutdown)
process.once('SIGTERM', shutdown)
