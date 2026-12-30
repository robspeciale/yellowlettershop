// Compile the selected development-only view from installed packages and
// reuse the application's built CSS. The browser never gets service credentials.
import { createRequire } from 'node:module'
import { mkdtemp, readFile, readdir, writeFile, rm } from 'node:fs/promises'
import { tmpdir } from 'node:os'
import { join, dirname, resolve, basename } from 'node:path'

const root = process.cwd()
const require = createRequire(import.meta.url)

export async function bundle(exercise = 'upload') {
  if (!['upload', 'mailing-review', 'standalone-list', 'private-lists', 'catalog'].includes(exercise)) throw Error('Unknown local UI check')
  const review = exercise !== 'upload'
  const entry = review ? exercise + '-client.tsx' : 'upload-session-client.tsx'
  const dir = await mkdtemp(join(tmpdir(), 'yls-order-ui-'))
  const loader = join(dir,'loader.cjs')
  try {
    await writeFile(loader,`
      const ts = require(${JSON.stringify(require.resolve('typescript'))})
      module.exports = function(source) {
        return ts.transpileModule(source,{fileName:this.resourcePath,compilerOptions:{
          target:ts.ScriptTarget.ES2020,module:ts.ModuleKind.ESNext,jsx:ts.JsxEmit.ReactJSX
        }}).outputText
      }`)
    const alias = review ? { '@/utils/supabase/client$':join(dir,'session.cjs') } : {
      '../OrderProvider$':join(root,'tests/orders/upload-session-workflow.tsx'),
      '../private-draft-session$':join(root,'tests/orders/upload-session-workflow.tsx'),
    }
    if (exercise === 'private-lists' || exercise === 'catalog') {
      const source = join(root, 'tests/orders/private-lists-service.ts')
      alias['@/utils/supabase/client$'] = source
      alias['next/navigation$'] = source
    } else if (exercise === 'mailing-review') await writeFile(alias['@/utils/supabase/client$'], `
      const session = { user:{ id:'1a111111-0000-4000-8000-000000000002' }, access_token:'fictional' }
      exports.createClient = () => ({auth:{
        getSession:async () => ({data:{session},error:null}),
        onAuthStateChange:() => ({data:{subscription:{unsubscribe(){}}}})
      }})
    `)
    else if (review) await writeFile(alias['@/utils/supabase/client$'],
      "exports.createClient = () => ({auth:{getSession:async () => ({data:{session:null}})}})")
    const compiler = require('next/dist/compiled/webpack/webpack')
    compiler.init()
    await new Promise((ok,fail) => {
      compiler.webpack({
        mode:'production',target:'web',entry:join(root,'tests/orders',entry),devtool:false,
        output:{path:dir,filename:'component.js',chunkFilename:'[id].js',publicPath:'/'},
        resolve:{alias:{ ...alias,'@':root },extensions:['.tsx','.ts','.jsx','.js','.mjs']},
        module:{rules:[{test:/\.[jt]sx?$/,exclude:/node_modules/,loader}]},
        // Next Link reads these flags at compile time. The isolated page uses
        // the same root path, without loading application environment values.
        plugins:['standalone-list','private-lists','catalog'].includes(exercise) ? [new compiler.webpack.DefinePlugin({
          'process.env.NEXT_PUBLIC_SUPABASE_URL':JSON.stringify('https://lists.invalid'),
          'process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY':JSON.stringify('fictional-local-browser'),
          'process.env.__NEXT_ROUTER_BASEPATH':JSON.stringify(''),
          ...Object.fromEntries(['I18N_SUPPORT','LINK_NO_TOUCH_START','MANUAL_CLIENT_BASE_PATH',
            'MANUAL_TRAILING_SLASH','TRAILING_SLASH'].map(key=>['process.env.__NEXT_'+key,false])),
        })] : [],
        optimization:{minimize:false},
      },(error,stats)=>{
        if (error || stats.hasErrors()) {
          const issue = stats?.toJson({all:false,errors:true})?.errors[0]?.message ?? error?.message ?? 'compiler failed'
          console.error('Local UI compilation',String(issue).split('\n').slice(0,4).join(' ').slice(0,600))
          fail(Error('Could not compile local UI'))
        } else ok()
      })
    })
    const styles = join(root,'.next/static/css')
    const css = (await Promise.all((await readdir(styles)).filter(n=>/^[a-f0-9]+\.css$/.test(n))
      .map(name=>readFile(join(styles,name),'utf8')))).join('\n')
    if (!css) throw Error('Build the application before the UI check')
    const scripts = new Map()
    for (const file of await readdir(dir)) {
      if (/^(?:component|\d+)\.js$/.test(file)) scripts.set('/'+file,await readFile(join(dir,file)))
    }
    return {scripts, css}
  } finally {
    if (dirname(resolve(dir)) !== resolve(tmpdir()) || !/^yls-order-ui-[a-zA-Z0-9]{6}$/.test(basename(dir))) {
      throw Error('Unexpected temporary build location')
    }
    await rm(dir,{recursive:true})
  }
}
