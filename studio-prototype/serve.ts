// Run from this worktree with Node 24. No app server, database or package install.
import { createServer } from 'node:http'
import { readFileSync } from 'node:fs'
import { stripTypeScriptTypes } from 'node:module'
import { pathToFileURL } from 'node:url'

export const port = 3186
export const host = '127.0.0.1'
const files = new Map([
  ['/', 'index.html'],
  ['/demo.css', 'demo.css'],
  ['/demo.ts', 'demo.ts'],
  ['/model.ts', 'model.ts'],
  ['/local-store.ts', 'local-store.ts'],
  ['/components/designer/mail-spec.ts', '../components/designer/mail-spec.ts'],
  ['/yls-logo.png', '../public/yls-logo.png'],
])

export function previewServer() {
  const assets = new Map<string, { type: string, body: string | Buffer }>()
  for (const [path, filename] of files) {
    const content = readFileSync(new URL(filename, import.meta.url))
    const asset = filename.endsWith('.ts')
      ? { type: 'text/javascript; charset=utf-8', body: stripTypeScriptTypes(content.toString()) }
      : { type: path === '/' ? 'text/html; charset=utf-8' : path.endsWith('.png') ? 'image/png' : 'text/css', body: content }
    assets.set(path, asset)
  }
  return createServer((req, res) => {
    const asset = assets.get(req.url ?? '')
    res.setHeader('Cache-Control', 'no-store')
    res.setHeader('Content-Security-Policy', "default-src 'none'; script-src 'self'; style-src 'self'; img-src 'self'; base-uri 'none'; form-action 'none'; frame-ancestors 'none'")
    res.setHeader('X-Content-Type-Options', 'nosniff')
    res.setHeader('Cross-Origin-Resource-Policy', 'same-origin')
    res.setHeader('Referrer-Policy', 'no-referrer')
    if (req.headers.host !== host + ':' + req.socket.localPort) return res.writeHead(403).end()
    if (req.method !== 'GET' && req.method !== 'HEAD') return res.writeHead(405).end()
    if (!asset) return res.writeHead(404).end()
    res.writeHead(200, { 'Content-Type': asset.type })
    res.end(req.method === 'HEAD' ? undefined : asset.body)
  })
}

if (process.argv[1] && pathToFileURL(process.argv[1]).href === import.meta.url) {
  previewServer().listen(port, host, () => console.log('Studio preview at http://' + host + ':' + port + '/'))
}
