import { readFileSync, realpathSync } from 'node:fs'
import { dirname, isAbsolute, relative, resolve, sep } from 'node:path'
import { createContext, Script } from 'node:vm'
import ts from 'typescript'

type TestConsole = Pick<Console, 'debug' | 'error' | 'info' | 'log' | 'warn'>

export interface IsolatedRouteOptions {
  env?: Readonly<Record<string, string | undefined>>
  console?: TestConsole
  timeoutMs?: number
  now?: number
}

const projectRoot = realpathSync(resolve(__dirname, '../..'))
const silentConsole: TestConsole = Object.freeze({
  debug: () => undefined,
  error: () => undefined,
  info: () => undefined,
  log: () => undefined,
  warn: () => undefined,
})

function assertProjectPath(path: string): void {
  const local = relative(projectRoot, path)
  if (local === '..' || local.startsWith(`..${sep}`) || isAbsolute(local)) {
    throw new Error('Isolated route paths must stay inside the current project')
  }
}

function resolveTarget(file: string): string {
  const target = resolve(projectRoot, file)
  assertProjectPath(target)
  if (!/\.tsx?$/.test(target) || /\.d\.ts$/.test(target)) {
    throw new Error('Isolated route targets must be TypeScript source files')
  }
  const actual = realpathSync(target)
  assertProjectPath(actual)
  return actual
}

function assertLocalImport(name: string, target: string): void {
  if (name.startsWith('@/')) assertProjectPath(resolve(projectRoot, name.slice(2)))
  else if (name.startsWith('.')) assertProjectPath(resolve(dirname(target), name))
  else if (isAbsolute(name)) assertProjectPath(resolve(name))
}

function fixedClock(now: number): DateConstructor {
  if (!Number.isFinite(now) || Number.isNaN(new Date(now).getTime())) {
    throw new Error('Isolated route clock must be a valid timestamp')
  }
  return new Proxy(Date, {
    construct(target, args: unknown[], newTarget) {
      return Reflect.construct(target, args.length ? args : [now], newTarget)
    },
    apply() { return new Date(now).toString() },
    get(target, key, receiver) {
      return key === 'now' ? () => now : Reflect.get(target, key, receiver)
    },
  })
}

/**
 * Compile the real module in memory with no dependency resolver or shared cache.
 * This isolates trusted route tests; node:vm is not a hostile-code sandbox.
 * Syntax is checked here. The project's separate type check checks source types.
 */
export function loadIsolatedRoute<T extends object>(
  file: string,
  modules: Readonly<Record<string, unknown>>,
  options: IsolatedRouteOptions = {},
): T {
  const target = resolveTarget(file)
  const timeout = options.timeoutMs ?? 1000
  if (!Number.isInteger(timeout) || timeout < 1 || timeout > 10_000) {
    throw new Error('Isolated route timeout must be between 1 and 10000 milliseconds')
  }
  const compiled = ts.transpileModule(readFileSync(target, 'utf8'), {
    fileName: target,
    reportDiagnostics: true,
    compilerOptions: {
      module: ts.ModuleKind.CommonJS,
      target: ts.ScriptTarget.ES2022,
      esModuleInterop: true,
      jsx: ts.JsxEmit.ReactJSX,
      sourceMap: false,
    },
  })
  const errors = compiled.diagnostics?.filter((entry) => entry.category === ts.DiagnosticCategory.Error)
  if (errors?.length) {
    throw new Error(errors.map((entry) => ts.flattenDiagnosticMessageText(entry.messageText, '\n')).join('\n'))
  }

  const dependencies = new Map(Object.entries(modules))
  const moduleRecord: { exports: object } = { exports: {} }
  const context = createContext({
    module: moduleRecord,
    exports: moduleRecord.exports,
    require: (name: unknown): unknown => {
      if (typeof name !== 'string') throw new Error('Route import names must be strings')
      assertLocalImport(name, target)
      if (!dependencies.has(name)) {
        throw new Error(`Route dependency must be explicitly stubbed: ${name}`)
      }
      return dependencies.get(name)
    },
    process: Object.freeze({ env: Object.freeze({ ...options.env }) }),
    console: options.console ?? silentConsole,
    fetch: (): never => {
      throw new Error('Network access is disabled in isolated route tests')
    },
    URL,
    URLSearchParams,
    TextEncoder,
    TextDecoder,
    Error,
    ...(options.now === undefined ? {} : { Date: fixedClock(options.now) }),
  }, { codeGeneration: { strings: false, wasm: false } })

  new Script(compiled.outputText, { filename: target }).runInContext(context, { timeout })
  return moduleRecord.exports as T
}
