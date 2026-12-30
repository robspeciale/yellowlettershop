// Manual test runner. Launch the normal app in an isolated child environment.
// Only the public fictional configuration is repeated in the browser bundle.
import * as fs from 'node:fs'
import * as path from 'node:path'
import os from 'node:os'
import { createRequire } from 'node:module'
import { spawnSync } from 'node:child_process'
import { origin } from './preview-loopback-services.mjs'

const require = createRequire(import.meta.url)
const operation = process.argv[2]
if (process.argv.length !== 3 || !['--build','--serve','--check-fonts'].includes(operation) ||
    process.env.NODE_ENV === 'production' || !fs.existsSync('tests/orders/preview-loopback.mjs')) {
  throw Error('Run only in the YLS development directory with an explicit test option.')
}
const system=new Set(['PATH','SYSTEMROOT','COMSPEC','TEMP','TMP','TMPDIR','WINDIR','USERPROFILE','LOCALAPPDATA','APPDATA','HOME','PATHEXT','SYSTEMDRIVE','PROCESSOR_ARCHITECTURE','NUMBER_OF_PROCESSORS','PROGRAMFILES','PROGRAMFILES(X86)','ALLUSERSPROFILE'])
const env=Object.fromEntries(Object.entries(process.env).filter(([key])=>system.has(key.toUpperCase())))
const local = origin
Object.assign(env,{NEXT_TELEMETRY_DISABLED:'1',NPM_CONFIG_OFFLINE:'true',NEXT_PUBLIC_APP_URL:local,NEXT_PUBLIC_BASE_URL:local,NEXT_PUBLIC_SUPABASE_URL:local,NEXT_PUBLIC_SUPABASE_ANON_KEY:'fictional-anon',SUPABASE_SERVICE_ROLE_KEY:'fictional-service',NEXT_PUBLIC_STRIPE_PUBLISHABLE_KEY:'pk_test_offline',STRIPE_SECRET_KEY:'sk_test_offline',STRIPE_WEBHOOK_SECRET:'whsec_offline',REDSTONE_API_TEST:'true',REDSTONE_API_URL:'http://127.0.0.1:1',REDSTONE_API_KEY:'',REDSTONE_WEBHOOK_TOKEN:'',ACCUZIP_API_KEY:'',RESEND_API_KEY:'',MAILGUN_API_KEY:'',WEBHOOK_SECRET:'',NEXT_PUBLIC_ENABLE_SENSITIVE_CRITERIA:'false'})

// Set empty values for all other project settings before Next loads dotenv.
for (const file of ['.env','.env.local','.env.production','.env.production.local']) {
  try {
    const fields = fs.readFileSync(file,'utf8').matchAll(/^\s*(?:export\s+)?([a-zA-Z_][a-zA-Z_0-9]*)\s*=/gm)
    for (const [,name] of fields) env[name] ??= ''
  } catch (error) {
    if (error.code !== 'ENOENT') throw error
  }
}

function run(args) {
  const outcome = spawnSync(process.execPath,args,{ env, windowsHide:true, stdio:'inherit' })
  if (outcome.error) throw outcome.error
  process.exitCode = outcome.status ?? 1
}

// Use the seven Inter subsets already in a verified build. Never fetch fonts.
function cacheFonts(cache,css,created) {
  const cssRoot='.next/static/css', fonts=fs.readdirSync(cssRoot).filter(f=>f.endsWith('.css')).flatMap(f=>fs.readFileSync(path.join(cssRoot,f),'utf8').match(/@font-face\{font-family:Inter;[^}]+\}/g)||[])
  if(fonts.length!==7)throw Error('Expected the seven cached Inter subsets')
  const body=[]
  for(const face of fonts) {
    const f=face.match(/src:url\(\/_next\/static\/media\/([a-f0-9]+-s(?:\.p)?\.woff2)\)/)[1]
    const tmp=path.join(cache,f)
    const copy=fs.readFileSync(path.join('.next','static','media',f))
    if(copy.subarray(0,4).toString()!=='wOF2')throw Error('Inter bytes unavailable')
    fs.writeFileSync(tmp,copy,{flag:'wx'})
    created.push(tmp)
    const local=tmp.replaceAll('\\','/').replace(/^[a-zA-Z]:/,'')
    if(!path.isAbsolute(local)||path.resolve(local)!==tmp) throw Error('Expected an absolute font path on project drive')
    body.push('/* '+(f.endsWith('.p.woff2')?'latin':'other')+' */\n'+face.replace('font-family:Inter',"font-family: 'Inter'").replace('src:url(/_next/static/media/'+f+')','src: url('+local+')'))
  }
  fs.writeFileSync(css,"module.exports=new Proxy({}, {get:(_,key)=>String(key).startsWith('https://fonts.googleapis.com/css2?family=Inter')?"+JSON.stringify(body.join('\n'))+":undefined})",{flag:'wx'})
  created.push(css)
  const styles = require(css)['https://fonts.googleapis.com/css2?family=Inter']
  const { findFontFilesInCss } = require('next/dist/compiled/@next/font/dist/google/find-font-files-in-css')
  const files = findFontFilesInCss(styles,['latin'])
  if (files.length !== 7 || files.filter(f => f.preloadFontFile).length !== 1 ||
      !files.every(f => fs.existsSync(f.googleFontFileUrl))) throw Error('Check the cached fonts.')
}

if (operation === '--serve') {
  run(['tests/orders/preview-loopback.mjs','--fictional'])
} else {
  const cache = fs.mkdtempSync(path.join(os.tmpdir(),'yls-browser-fonts-'))
  const css = path.join(cache,'offline.cjs')
  const created = []
  try {
    cacheFonts(cache,css,created)
    console.log('Verified the seven offline Inter subsets')
    env.NEXT_FONT_GOOGLE_MOCKED_RESPONSES = css
    if (operation === '--build') run([require.resolve('next/dist/bin/next'),'build'])
  } finally {
    // Only files successfully created by this invocation. Never remove a tree.
    for (const item of created) {
      if (path.dirname(item) !== cache) throw Error('Unexpected cache path')
      fs.unlinkSync(item)
    }
    fs.rmdirSync(cache)
  }
}
